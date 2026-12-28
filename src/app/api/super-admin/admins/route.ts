import { randomBytes } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import { organizations, sessions, passwordResetTokens as tokens } from "@/db/schema";
import { throttle, digest } from "@/lib/auth/limits";
import { duplicate, invalidInput, isId } from "@/lib/requests";
import { runtimeOrigin } from "@/lib/admin/app-origin";
import { sendSetupEmail } from "@/lib/email";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { hostUsers } from "@/db/schema";
import { requireSuperAdmin } from "@/lib/auth/session";

export async function GET(request: NextRequest) {
  const authResult = await requireSuperAdmin(request);
  if (authResult instanceof NextResponse) return authResult;

  try {
    const admins = await db
      .select({
        id: hostUsers.id,
        organizationId: hostUsers.organizationId,
        pending: sql<boolean>`${hostUsers.passwordHash} = 'setup-pending'`,
        username: hostUsers.username,
        email: hostUsers.email,
        fullName: hostUsers.fullName,
        role: hostUsers.role,
        isActive: hostUsers.isActive,
      })
      .from(hostUsers);

    return NextResponse.json({ success: true, data: admins });
  } catch (error) {
    console.error("Super-admin admins error:", error);
    return NextResponse.json({ success: false, message: "Failed to fetch administrators" }, { status: 500 });
  }
}

const fail = (status: number, message: string) => NextResponse.json({ success: false, message }, { status });

async function manage(request: NextRequest) {
  const auth = await requireSuperAdmin(request);
  if (auth instanceof NextResponse) return auth;
  const b = await request.json().catch(() => null);
  const create = request.method === "POST" && !b?.resend;
  const invite = request.method === "POST";
  if (!b || (!create && !isId(b.id))) return invalidInput();
  const origin = runtimeOrigin();
  if (invite) {
    const limited = await throttle(request, "invite", auth.id, 30);
    if (limited) return limited;
    if (!origin) return fail(503, "Configure APP_ORIGIN first");
  }
  try {
    const token = invite ? randomBytes(32).toString("base64url") : "";
    const result = await db.transaction(async (tx) => {
      // Serialize role decisions, then recheck the actor under the same lock.
      await tx.execute(sql`select pg_advisory_xact_lock(734901)`);
      const [actor] = await tx.select().from(hostUsers).where(eq(hostUsers.id, auth.id)).for("update");
      if (!actor?.isActive || actor.role !== "super_admin") return fail(403, "Forbidden");
      const current = create
        ? null
        : (await tx.select().from(hostUsers).where(eq(hostUsers.id, b.id)).for("update"))[0];
      if (!create && !current) return fail(404, "Administrator unavailable");
      if (current && !invite && b.cancel === true && current.passwordHash === "setup-pending") {
        await tx
          .update(tokens)
          .set({ usedAt: new Date() })
          .where(and(eq(tokens.userId, current.id), isNull(tokens.usedAt)));
        return NextResponse.json({ success: true });
      }
      if (current && invite && current.passwordHash !== "setup-pending")
        return fail(409, "Setup already completed");
      const user = current && invite ? current : b;
      const { role, organizationId, isActive } = user;
      const fullName = typeof user.fullName === "string" ? user.fullName.trim() : "";
      const username = typeof user.username === "string" ? user.username.trim() : "";
      const email = create && typeof b.email === "string" ? b.email.trim().toLowerCase() : current?.email;
      if (
        !email ||
        !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ||
        email.length > 254 ||
        !/^[a-zA-Z0-9_.-]{3,64}$/.test(username) ||
        !fullName ||
        fullName.length > 100 ||
        !["super_admin", "club_admin"].includes(role) ||
        (!invite && typeof isActive !== "boolean")
      )
        return invalidInput();
      if (
        role === "club_admin" &&
        (!isId(organizationId) ||
          !(
            await tx
              .select({ id: organizations.id })
              .from(organizations)
              .where(eq(organizations.id, organizationId))
          )[0])
      )
        return fail(400, "Select a valid organization");
      const fields = {
        role,
        organizationId: role === "club_admin" ? organizationId : null,
        fullName,
        username,
        updatedAt: new Date(),
      };
      if (!invite && current) {
        if (current.passwordHash === "setup-pending") return fail(409, "Complete setup first");
        if (current.isActive && current.role === "super_admin" && (!isActive || role !== "super_admin")) {
          const roots = await tx
            .select({ id: hostUsers.id })
            .from(hostUsers)
            .where(and(eq(hostUsers.role, "super_admin"), eq(hostUsers.isActive, true)));
          if (roots.length <= 1) return fail(409, "Keep at least one active superadmin");
        }
        await tx
          .update(hostUsers)
          .set({ ...fields, isActive })
          .where(eq(hostUsers.id, current.id));
        if (
          role !== current.role ||
          username !== current.username ||
          fields.organizationId !== current.organizationId ||
          isActive !== current.isActive
        )
          await tx.delete(sessions).where(eq(sessions.hostUserId, current.id));
        return NextResponse.json({ success: true });
      }
      const blocked = await throttle(request, "recipient", email, 4, tx);
      if (blocked) return blocked;
      const account =
        current ??
        (
          await tx
            .insert(hostUsers)
            .values({ ...fields, email, isActive: false, passwordHash: "setup-pending" })
            .returning()
        )[0];
      await tx
        .update(tokens)
        .set({ usedAt: new Date() })
        .where(and(eq(tokens.userId, account.id), isNull(tokens.usedAt)));
      await tx
        .insert(tokens)
        .values({ userId: account.id, tokenHash: digest(token), expiresAt: new Date(Date.now() + 1800000) });
      return { email };
    });
    if (result instanceof NextResponse) return result;
    try {
      await sendSetupEmail(result.email, origin + "/admin-setup#" + token);
      return NextResponse.json({ success: true });
    } catch {
      await db
        .update(tokens)
        .set({ usedAt: new Date() })
        .where(eq(tokens.tokenHash, digest(token)));
      return fail(503, "Account disabled. Check mail configuration and resend setup.");
    }
  } catch (error) {
    return duplicate(error) ? fail(409, "Username or email already exists") : fail(500, "Account update failed");
  }
}
export const POST = manage;
export const PUT = manage;
