import { and, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { teamMembers, teams } from "@/db/schema";
import { requirePlayer } from "@/lib/auth/session";
import { allowedDomain } from "@/lib/auth/otp";

export async function GET(request: NextRequest) {
  const auth = await requirePlayer(request);
  if (auth instanceof NextResponse) return auth;
  const [data] = await db.select({
    player: {
      id: teamMembers.id, username: teamMembers.username, player_name: teamMembers.playerName,
      team_id: teamMembers.teamId, is_verified: teamMembers.isVerified, created_at: teamMembers.createdAt,
    },
    team: {
      id: teams.id, team_name: teams.teamName, event_id: teams.eventId, organization_id: teams.organizationId,
      score: teams.score, current_step: teams.currentStep, is_disqualified: teams.isDisqualified,
      hunt_finished_at: teams.huntFinishedAt, created_at: teams.createdAt,
    },
  }).from(teamMembers).innerJoin(teams, eq(teams.id, teamMembers.teamId))
    .where(and(eq(teamMembers.id, auth.id), eq(teams.id, auth.teamId),
      eq(teams.eventId, auth.eventId), eq(teams.organizationId, auth.organizationId)));
  if (!data) return NextResponse.json({ success: false }, { status: 401 });
  return NextResponse.json({ ...data, domain: allowedDomain() }, { headers: { "Cache-Control": "private, no-store" } });
}
