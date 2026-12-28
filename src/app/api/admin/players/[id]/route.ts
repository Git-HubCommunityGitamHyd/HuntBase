import { invalidInput, isId } from "@/lib/requests";
import { and, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { events, teamMembers, teams } from "@/db/schema";
import { requireAdmin } from "@/lib/auth/session";

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAdmin(request);
    if (auth instanceof NextResponse) return auth;

    const { id } = await params;
    if (!isId(id)) return invalidInput();
    if (!id) return NextResponse.json({ success: false, message: "Player ID required" }, { status: 400 });

    const [player] = await db
      .select({ id: teamMembers.id, organizationId: teams.organizationId })
      .from(teamMembers)
      .innerJoin(teams, eq(teams.id, teamMembers.teamId))
      .where(eq(teamMembers.id, id))
      .limit(1);

    if (!player) {
      return NextResponse.json({ success: false, message: "Player not found" }, { status: 404 });
    }

    if (auth.role !== "super_admin" && player.organizationId !== auth.organizationId) {
      return NextResponse.json(
        { success: false, message: "Forbidden: You cannot delete players from another organization" },
        { status: 403 }
      );
    }

    const result = await db.transaction(async tx => {
      const [member] = await tx.select({ teamId: teamMembers.teamId }).from(teamMembers).where(eq(teamMembers.id, id)).limit(1);
      if (!member) return false;
      const [team] = await tx.select().from(teams).where(eq(teams.id, member.teamId)).limit(1);
      if (!team) return false;
      const [event] = await tx.select().from(events).where(eq(events.id, team.eventId)).limit(1).for("update");
      if (!event || event.huntStartedAt) return false;
      const [locked] = await tx.select().from(teams).where(eq(teams.id,team.id)).for("update");
      if (!locked || locked.organizationId !== player.organizationId) return false;
      const removed = await tx.delete(teamMembers).where(and(eq(teamMembers.id, id),eq(teamMembers.teamId,team.id))).returning({id:teamMembers.id});
      if (!removed.length) return false;
      if (locked.registrationStatus === "full") await tx.update(teams).set({registrationStatus:"open"}).where(eq(teams.id,team.id));
      return true;
    });
    return NextResponse.json({ success: result, message: result ? "Player deleted" : "Membership changed or hunt initialized. Refresh the roster." }, { status: result ? 200 : 409 });
  } catch (error) {
    console.error("Player delete error:", error);
    return NextResponse.json({ success: false, message: "Failed to delete player" }, { status: 500 });
  }
}
