import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { hostUsers, passwordResetTokens as tokens } from "@/db/schema";
import { digest, throttle } from "@/lib/auth/limits";
import { hashPassword } from "@/lib/auth/password";
import { invalidInput } from "@/lib/requests";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (
    typeof body?.token !== "string" ||
    !/^[A-Za-z0-9_-]{43}$/.test(body.token) ||
    typeof body.password !== "string" ||
    body.password.length < 12 ||
    body.password.length > 128
  )
    return invalidInput();
  const hash = digest(body.token);
  try {
    const limit = await throttle(request, "setup", hash);
    if (limit) return limit;
    const valid = and(
      eq(tokens.tokenHash, hash),
      isNull(tokens.usedAt),
      gt(tokens.expiresAt, sql`clock_timestamp()`),
    );
    const [link] = await db.select().from(tokens).where(valid);
    if (!link) return invalidInput();
    const passwordHash = await hashPassword(body.password);
    return await db.transaction(async (tx) => {
      const [user] = await tx.select().from(hostUsers).where(eq(hostUsers.id, link.userId)).for("update");
      if (
        !user ||
        user.isActive ||
        user.passwordHash !== "setup-pending" ||
        (user.role === "club_admin" && !user.organizationId)
      )
        return invalidInput();
      const [claimed] = await tx.update(tokens).set({ usedAt: new Date() }).where(valid).returning();
      if (!claimed) return invalidInput();
      await tx
        .update(hostUsers)
        .set({ passwordHash, isActive: true, updatedAt: new Date() })
        .where(eq(hostUsers.id, user.id));
      return NextResponse.json({ success: true });
    });
  } catch {
    return NextResponse.json({ success: false }, { status: 503 });
  }
}
