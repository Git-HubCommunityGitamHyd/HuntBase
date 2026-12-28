import { checkCollection } from "@/lib/admin/ownership";
import { validBody, invalidInput, isId } from "@/lib/requests";
import { and, asc, eq, count, inArray } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { events, teamMembers, teams } from "@/db/schema";
import { requireAdmin } from "@/lib/auth/session";

const apiTeam = (t: typeof teams.$inferSelect) => ({
  id: t.id,
  organization_id: t.organizationId,
  event_id: t.eventId,
  team_name: t.teamName,
  username: null,
  password_hash: null,
  score: t.score,
  is_disqualified: t.isDisqualified,
  current_step: t.currentStep,
  is_admin: false,
  created_at: t.createdAt.toISOString(),
  min_players: t.minPlayers,
  max_players: t.maxPlayers,
  registration_status: t.registrationStatus,
  hunt_finished_at: t.huntFinishedAt?.toISOString() ?? null,
});

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAdmin(request);
    if (auth instanceof NextResponse) return auth;

    const eventId = request.nextUrl.searchParams.get("event_id");
    if (eventId !== null && !isId(eventId)) return invalidInput();
    const denied = await checkCollection(auth, eventId);
    if (denied) return denied;
    const conditions = [];
    if (eventId) conditions.push(eq(teams.eventId, eventId));

    if (auth.role !== "super_admin") {
      conditions.push(eq(teams.organizationId, auth.organizationId!));
    }

    const rows = await db
      .select()
      .from(teams)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(asc(teams.createdAt));

    return NextResponse.json({ success: true, data: rows.map(apiTeam) });
  } catch (error) {
    console.error("Teams fetch error:", error);
    return NextResponse.json({ success: false, message: "Failed to fetch teams" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAdmin(request);
    if (auth instanceof NextResponse) return auth;

    const body = await request.json().catch(() => null);
    if (!validBody(body)) return invalidInput();
    const { event_id, team_name } = body;
    if (!event_id || !team_name) {
      return NextResponse.json({ success: false, message: "Event ID and team name are required" }, { status: 400 });
    }
    if (typeof team_name !== "string" || !team_name.trim() || team_name.length > 100) return NextResponse.json({ success: false, message: "Enter a team name and player limits between 1 and 100" }, { status: 400 });

    const [event] = await db
      .select({ organizationId: events.organizationId })
      .from(events)
      .where(eq(events.id, event_id))
      .limit(1);

    if (!event) return NextResponse.json({ success: false, message: "Event not found" }, { status: 404 });

    if (auth.role !== "super_admin" && event.organizationId !== auth.organizationId) {
      return NextResponse.json(
        { success: false, message: "Forbidden: You cannot create teams in another organization" },
        { status: 403 }
      );
    }

    const outcome = await db.transaction(async tx => {
      const [locked] = await tx.select().from(events).where(eq(events.id, event_id)).limit(1).for("update");
      if (!locked || locked.huntStartedAt || !["draft","scheduled"].includes(locked.huntStatus)) return { status: 409, message: "New teams are closed after hunt initialization" } as const;
      const { min_players = locked.defaultMinPlayers, max_players = locked.defaultMaxPlayers } = body;
      if (!Number.isSafeInteger(min_players) || !Number.isSafeInteger(max_players) || min_players < 1 || max_players < min_players || max_players > 100)
        return {status:400,message:"Choose valid player limits between 1 and 100"} as const;
      const existing = await tx.select({ id: teams.id, name: teams.teamName }).from(teams).where(eq(teams.eventId, event_id));
      if (existing.some(row => row.name.toLowerCase() === team_name.trim().toLowerCase())) return { status: 409, message: "Team name already exists in this event" } as const;
      const [row] = await tx.insert(teams).values({ registrationStatus: "pending", eventId: event_id, organizationId: locked.organizationId, teamName: team_name.trim(), minPlayers: min_players, maxPlayers: max_players }).returning();
      return { status: 200, row } as const;
    });
    if (!outcome.row) return NextResponse.json({ success: false, message: outcome.message }, { status: outcome.status });
    return NextResponse.json({ success: true, data: apiTeam(outcome.row) });
  } catch (error) {
    console.error("Team create error:", error);
    return NextResponse.json({ success: false, message: "Failed to create team" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const auth = await requireAdmin(request);
    if (auth instanceof NextResponse) return auth;

    const body = await request.json().catch(() => null);
    if (!validBody(body)) return invalidInput();
    const { id, ...input } = body;
    if (!id) return NextResponse.json({ success: false, message: "Team ID required" }, { status: 400 });

    const [team] = await db.select().from(teams).where(eq(teams.id, id)).limit(1);
    if (!team) return NextResponse.json({ success: false, message: "Team not found" }, { status: 404 });

    if (auth.role !== "super_admin" && team.organizationId !== auth.organizationId) {
      return NextResponse.json(
        { success: false, message: "Forbidden: You cannot modify teams from another organization" },
        { status: 403 }
      );
    }

    if (input.score !== undefined || input.current_step !== undefined) return NextResponse.json({ success: false, message: "Use the dedicated gameplay scoring action" }, { status: 400 });
    const outcome = await db.transaction(async tx => {
      const [event] = await tx.select().from(events).where(eq(events.id, team.eventId)).limit(1).for("update");
      if (!event) return { status: 404, message: "Event not found" };
      const [current] = await tx.select().from(teams).where(eq(teams.id, id)).limit(1).for("update");
      if (!current) return { status: 404, message: "Team not found" };
      if (event.huntStatus === "completed" || event.huntStartedAt && ["team_name", "min_players", "max_players", "registration_status"].some(key => key in input)) return { status: 409, message: "Team membership settings are locked after hunt initialization" };
      const min = input.min_players ?? current.minPlayers, max = input.max_players ?? current.maxPlayers;
      if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min < 1 || max < min || max > 100) return { status: 400, message: "Invalid player limits" };
      const [{ members }] = await tx.select({ members: count() }).from(teamMembers).where(eq(teamMembers.teamId, id));
      if (max < members) return { status: 409, message: "Maximum players cannot be below current membership" };
      if (input.registration_status !== undefined && !["open", "closed"].includes(input.registration_status)) return { status: 400, message: "Invalid registration status" };
      if (input.registration_status === "open" && members >= max) return { status: 409, message: "Team is full" };
      if (input.team_name !== undefined && (typeof input.team_name !== "string" || !input.team_name.trim() || input.team_name.length > 100)) return { status: 400, message: "Enter a team name of 1-100 characters" };
      if (input.team_name !== undefined) {
        const duplicate = await tx.select({ id: teams.id, name: teams.teamName }).from(teams).where(eq(teams.eventId, team.eventId));
        if (duplicate.some(row => row.id !== id && row.name.toLowerCase() === input.team_name.trim().toLowerCase())) return { status: 409, message: "Team name already exists" };
      }
      if (current.registrationStatus === "full" && members < max && !input.registration_status) input.registration_status = "open";
      if (current.registrationStatus === "open" && members === max && !input.registration_status) input.registration_status = "full";
      await tx.update(teams).set({ ...(input.team_name !== undefined && { teamName: input.team_name.trim() }), ...(input.is_disqualified !== undefined && { isDisqualified: !!input.is_disqualified }), minPlayers: min, maxPlayers: max, ...(input.registration_status !== undefined && { registrationStatus: input.registration_status }) }).where(eq(teams.id, id));
      if (!event.huntStartedAt) await syncRegistration(tx, event.id);
      return { status: 200, message: "Team updated" };
    });
    return NextResponse.json({ success: outcome.status === 200, message: outcome.message }, { status: outcome.status });
  } catch (error) {
    console.error("Team update error:", error);
    return NextResponse.json({ success: false, message: "Failed to update team" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const auth = await requireAdmin(request);
    if (auth instanceof NextResponse) return auth;

    const id = request.nextUrl.searchParams.get("id");
    if (id !== null && !isId(id)) return invalidInput();
    if (!id) return NextResponse.json({ success: false, message: "Team ID required" }, { status: 400 });

    const [team] = await db.select().from(teams).where(eq(teams.id, id)).limit(1);
    if (!team) return NextResponse.json({ success: false, message: "Team not found" }, { status: 404 });

    if (auth.role !== "super_admin" && team.organizationId !== auth.organizationId) {
      return NextResponse.json(
        { success: false, message: "Forbidden: You cannot delete teams from another organization" },
        { status: 403 }
      );
    }

    const outcome = await db.transaction(async tx => {
      const [event] = await tx.select().from(events).where(eq(events.id, team.eventId)).limit(1).for("update");
      if (!event || event.huntStartedAt) return false;
      await tx.delete(teams).where(eq(teams.id, id));
      await syncRegistration(tx, event.id);
      return true;
    });
    return NextResponse.json({ success: outcome, message: outcome ? undefined : "Teams cannot be deleted after hunt initialization" }, { status: outcome ? 200 : 409 });
  } catch (error) {
    console.error("Team delete error:", error);
    return NextResponse.json({ success: false, message: "Failed to delete team" }, { status: 500 });
  }
}

// Full teams retain access for existing members. Closing the last admitted team closes the draft.
async function syncRegistration(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], eventId: string) {
  const [admitted] = await tx.select({id: teams.id}).from(teams)
    .where(and(eq(teams.eventId, eventId), inArray(teams.registrationStatus, ["open","full"]))).limit(1);
  await tx.update(events).set({isActive: !!admitted}).where(eq(events.id, eventId));
}
