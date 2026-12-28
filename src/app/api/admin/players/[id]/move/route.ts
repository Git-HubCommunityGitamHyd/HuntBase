import { validBody, invalidInput, isId } from "@/lib/requests";
import { count, eq, inArray } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { events, teamMembers, teams } from "@/db/schema";
import { requireAdmin } from "@/lib/auth/session";

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAdmin(request);
    if (auth instanceof NextResponse) return auth;

    const { id } = await params;
    if (!isId(id)) return invalidInput();
    const body = await request.json().catch(() => null);
    if (!validBody(body)) return invalidInput();
    const { new_team_id } = body;
    if (!id || !new_team_id) {
      return NextResponse.json({ success: false, message: "Player ID and new team ID required" }, { status: 400 });
    }

    const result = await db.transaction(async tx => {
      const [player] = await tx.select().from(teamMembers).where(eq(teamMembers.id, id)).limit(1);
      if (!player) return { status: 404, message: "Player not found" };
      const [source] = await tx.select().from(teams).where(eq(teams.id, player.teamId)).limit(1);
      const [target] = await tx.select().from(teams).where(eq(teams.id, new_team_id)).limit(1);
      if (!source || !target) return { status: 404, message: "Team not found" };
      if (auth.role !== "super_admin" && (source.organizationId !== auth.organizationId || target.organizationId !== auth.organizationId)) return { status: 403, message: "Forbidden organization" };
      if (source.organizationId !== target.organizationId || source.eventId !== target.eventId) return { status: 403, message: "Teams must belong to the same event and organization" };
      if (source.id === target.id) return { status: 200, message: "Player already belongs to this team" };
      const [event] = await tx.select().from(events).where(eq(events.id, source.eventId)).limit(1).for("update");
      if (!event || event.huntStartedAt) return { status: 409, message: "Team membership is locked after hunt initialization" };
      const locked = await tx.select().from(teams).where(inArray(teams.id, [source.id, target.id].sort())).orderBy(teams.id).for("update");
      const destination = locked.find(row=>row.id===target.id);
      const origin = locked.find(row=>row.id===source.id);
      if (!destination || !origin || destination.isDisqualified) return {status:409,message:"Team unavailable"};
      const [current] = await tx.select().from(teamMembers).where(eq(teamMembers.id, id)).limit(1).for("update");
      if (!current || current.teamId !== source.id) return { status: 409, message: "Player membership changed. Retry." };
      if (destination.registrationStatus !== "open") return { status: 409, message: "Destination registration is not open" };
      const [{ members }] = await tx.select({ members: count() }).from(teamMembers).where(eq(teamMembers.teamId, target.id));
      if (members >= destination.maxPlayers) return { status: 409, message: "Destination team is full" };
      await tx.update(teamMembers).set({ teamId: target.id }).where(eq(teamMembers.id, id));
      if (members + 1 >= destination.maxPlayers) await tx.update(teams).set({ registrationStatus: "full" }).where(eq(teams.id, target.id));
      const [{ remaining }] = await tx.select({ remaining: count() }).from(teamMembers).where(eq(teamMembers.teamId, source.id));
      if (origin.registrationStatus === "full" && remaining < origin.maxPlayers) await tx.update(teams).set({ registrationStatus: "open" }).where(eq(teams.id, source.id));
      return { status: 200, message: "Player moved successfully" };
    });
    return NextResponse.json({ success: result.status === 200, message: result.message }, { status: result.status });
  } catch (error) {
    console.error("Player move error:", error);
    return NextResponse.json({ success: false, message: "Failed to move player" }, { status: 500 });
  }
}
