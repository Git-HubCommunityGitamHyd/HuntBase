import { and, count, eq, lt, isNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { events, organizations, teamMembers, teams, themeConfigs } from "@/db/schema";
import { brandingFields, resolveBranding, themeFields } from "@/db/theme";
import { playerTheme } from "@/lib/theme";

// GET - Fetch teams with available slots for registration
export async function GET() {
  try {
    const availableTeams = await db
      .select({
        id: teams.id,
        team_name: teams.teamName, event_name: events.name, organization_name: organizations.name,
        current_members: count(teamMembers.id),
        max_players: teams.maxPlayers,
        theme: themeFields,
        organizationId: teams.organizationId,
        branding: brandingFields,
      })
      .from(teams)
      .innerJoin(events, eq(events.id, teams.eventId))
      .innerJoin(organizations, and(eq(organizations.id, teams.organizationId), eq(events.organizationId, teams.organizationId)))
      .leftJoin(teamMembers, eq(teamMembers.teamId, teams.id))
      .leftJoin(themeConfigs, eq(themeConfigs.organizationId, teams.organizationId))
      .where(and(eq(events.isActive, true), isNull(events.huntStartedAt), eq(teams.registrationStatus, "open")))
      .groupBy(events.id, teams.id, themeConfigs.id, organizations.id)
      .having(lt(count(teamMembers.id), teams.maxPlayers));

    const brands = await resolveBranding(availableTeams);
    return NextResponse.json({
      success: true,
      data: availableTeams.map(({ id, team_name, event_name, organization_name, current_members, max_players, theme }, i) => ({
        id, team_name, event_name, organization_name, current_members, max_players, theme: playerTheme(theme), branding: brands[i],
      })),
    });
  } catch (error) {
    console.error("Available teams fetch error:", error);
    return NextResponse.json(
      { success: false, message: "Failed to fetch teams" },
      { status: 500 }
    );
  }
}
