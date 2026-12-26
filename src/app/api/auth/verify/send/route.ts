import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, gte, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { emailVerifications, teamMembers } from "@/db/schema";
import { getSession, requirePlayer } from "@/lib/auth/session";
import {
  resendDelay,
  OTP_RESEND_COOLDOWN_SECONDS,
  OTP_TTL_SECONDS,
  allowedDomain,
  generateOtp,
  hashOtp,
  normalizeGitamEmail,
} from "@/lib/auth/otp";
import { sendOtpEmail } from "@/lib/email";

const fail = (status: number, message: string, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ success: false, message, ...extra }, { status });

export async function POST(request: NextRequest) {
  try {
    const auth = await requirePlayer(request);
    if (auth instanceof NextResponse) return auth;

    const body = await request.json().catch(() => null);
    const email = normalizeGitamEmail(body?.email);
    if (!email) return fail(400, `Enter your @${allowedDomain()} email address`);

    return await db.transaction(async tx => {
      // Serialize the cooldown, delivery and replacement with confirmation.
      // The provider call has a bounded timeout. A failed resend preserves the old code.
      const [member] = await tx.select({ verified: teamMembers.isVerified }).from(teamMembers)
        .where(eq(teamMembers.id, auth.id)).for("update");
      if (!member || !(await getSession(request, "player", tx))) return fail(401, "Unauthorized");
      if (member.verified) return fail(400, "Your account is already verified");

      const [taken] = await tx.select({ id: teamMembers.id }).from(teamMembers).where(and(
        eq(sql`lower(${teamMembers.gitamEmail})`, email),
        eq(teamMembers.isVerified, true), ne(teamMembers.id, auth.id)
      )).limit(1);
      if (taken) return fail(400, "This email is already linked to another account");

      const now = Date.now();
      const history = await tx.select({
        createdAt: emailVerifications.createdAt,
        failed: sql<boolean>`${emailVerifications.otpHash} = 'delivery-failed'`,
      }).from(emailVerifications).where(and(
        eq(emailVerifications.teamMemberId, auth.id),
        gte(emailVerifications.createdAt, new Date(now - 3600000))
      )).orderBy(desc(emailVerifications.createdAt));
      const retry = resendDelay(history, now);
      if (retry > 0) return fail(429, "Please wait before requesting another code", { retry_after_seconds: retry });

      const otp = generateOtp();
      const otpHash = hashOtp(otp, auth.id, email);
      try {
        await sendOtpEmail(email, otp);
      } catch {
        // An already expired, consumed receipt counts only toward failure throttling.
        // The marker cannot equal a SHA-256 hex digest. Never store the failed code.
        const at = new Date();
        await tx.insert(emailVerifications).values({
          teamMemberId: auth.id, email, otpHash: "delivery-failed",
          createdAt: at, consumedAt: at, expiresAt: at,
        });
        return fail(502, "Email delivery failed. Please try again shortly.", { retry_after_seconds: 10 });
      }
      const at = new Date();
      await tx.update(emailVerifications).set({ consumedAt: at }).where(and(
        eq(emailVerifications.teamMemberId, auth.id), isNull(emailVerifications.consumedAt)
      ));
      await tx.insert(emailVerifications).values({
        teamMemberId: auth.id, email, otpHash, createdAt: at,
        expiresAt: new Date(at.getTime() + OTP_TTL_SECONDS * 1000),
      });
      return NextResponse.json({
        success: true, message: "Verification code sent",
        expires_in_seconds: OTP_TTL_SECONDS, resend_after_seconds: OTP_RESEND_COOLDOWN_SECONDS,
      });
    });
  } catch {
    return fail(500, "Verification is unavailable. Please try again later.");
  }
}
