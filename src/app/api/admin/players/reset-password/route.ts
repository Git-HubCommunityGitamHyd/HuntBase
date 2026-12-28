import { validBody, invalidInput } from "@/lib/requests";
import { and, eq, isNull } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { teamMembers, teams, sessions, emailVerifications } from "@/db/schema";
import { hashPassword } from "@/lib/auth/password";
import { requireAdmin } from "@/lib/auth/session";

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAdmin(request);
    if (auth instanceof NextResponse) return auth;

    const body = await request.json().catch(() => null);
    if (!validBody(body)) return invalidInput();
    const { player_id, new_password } = body;

    if (!player_id || typeof new_password !== "string") {
      return NextResponse.json({ success: false, message: "Player ID and new password are required" }, { status: 400 });
    }
    if (new_password.length < 4) {
      return NextResponse.json({ success: false, message: "Password must be at least 4 characters" }, { status: 400 });
    }

    const scryptHash = await hashPassword(new_password);
    return await db.transaction(async tx => {
      const [player] = await tx
        .select({
          id: teamMembers.id,
          playerName: teamMembers.playerName,
          username: teamMembers.username,
          organizationId: teams.organizationId,
        })
        .from(teamMembers)
        .innerJoin(teams, eq(teams.id, teamMembers.teamId))
        .where(eq(teamMembers.id, player_id))
        .limit(1).for("update");

      if (!player) {
        return NextResponse.json({ success: false, message: "Player not found" }, { status: 404 });
      }

      // High-priority Issue 5: Organization isolation
      if (auth.role !== "super_admin" && player.organizationId !== auth.organizationId) {
        return NextResponse.json(
          { success: false, message: "Forbidden: You cannot reset passwords for players from another organization" },
          { status: 403 }
        );
      }

      await tx.update(teamMembers).set({ passwordHash: scryptHash }).where(eq(teamMembers.id, player_id));

      await tx.delete(sessions).where(eq(sessions.teamMemberId, player_id));
      await tx.update(emailVerifications).set({ consumedAt: new Date() }).where(and(eq(emailVerifications.teamMemberId, player_id), isNull(emailVerifications.consumedAt)));
      return NextResponse.json({ success: true, message: `Password reset for ${player.playerName} (@${player.username})` });
    });
  } catch {
    return NextResponse.json({ success: false, message: "Failed to reset password" }, { status: 500 });
  }
}
