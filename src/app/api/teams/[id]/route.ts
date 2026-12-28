import { invalidInput, isId } from "@/lib/requests";
import { and, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { getSession } from "@/lib/auth/session";
import { teams, events } from "@/db/schema";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    if (!isId(id)) return invalidInput();
    if (!id) {
      return NextResponse.json({ success: false, message: "Team ID is required" }, { status: 400 });
    }

    const session = await getSession(request) ?? await getSession(request, "admin");
    if (!session) return NextResponse.json({ success: false }, { status: 401 });
    const [result] = await db.select({ team: teams }).from(teams)
      .innerJoin(events, and(eq(events.id, teams.eventId), eq(events.organizationId, teams.organizationId)))
      .where(eq(teams.id, id)).limit(1);
    const row = result?.team;
    if (row && (session.kind === "player" ? row.id !== session.teamId :
        session.role !== "super_admin" && session.organizationId !== row.organizationId)) {
      return NextResponse.json({ success: false }, { status: 403 });
    }
    if (!row) {
      return NextResponse.json({ success: false, message: "Team not found" }, { status: 404 });
    }

    const team = {
      id: row.id,
      organization_id: row.organizationId,
      event_id: row.eventId,
      team_name: row.teamName,
      username: null,
      password_hash: null,
      score: row.score,
      is_disqualified: row.isDisqualified,
      current_step: row.currentStep,
      is_admin: false,
      created_at: row.createdAt.toISOString(),
      min_players: row.minPlayers,
      max_players: row.maxPlayers,
      registration_status: row.registrationStatus,
      hunt_finished_at: row.huntFinishedAt?.toISOString() ?? null,
    };

    return NextResponse.json({ success: true, team }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Fetch team error:", error);
    return NextResponse.json({ success: false, message: "Failed to fetch team" }, { status: 500 });
  }
}
