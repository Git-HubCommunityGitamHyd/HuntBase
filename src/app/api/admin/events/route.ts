import { duplicate, validBody, invalidInput, isId } from "@/lib/requests";
import { gameClock } from "@/lib/gameplay/hunt-lifecycle";
import { inArray, and, desc, eq, sql } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { events, eventPauses, organizations } from "@/db/schema";
import { parseEventInput } from "@/lib/admin/event-input";
import { requireAdmin } from "@/lib/auth/session";

const apiEvent = (e: typeof events.$inferSelect) => ({
  id: e.id,
  organization_id: e.organizationId,
  name: e.name,
  start_time: e.startTime.toISOString(),
  end_time: e.endTime.toISOString(),
  is_active: e.isActive,
  hunt_status: e.huntStatus,
  hunt_started_at: e.huntStartedAt?.toISOString() ?? null,
  hunt_ended_at: e.huntEndedAt?.toISOString() ?? null,
  hunt_duration_minutes: e.huntDurationMinutes,
  hint_delay_minutes: e.hintDelayMinutes,
  default_min_players: e.defaultMinPlayers,
  default_max_players: e.defaultMaxPlayers,
  created_at: e.createdAt.toISOString(),
});

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAdmin(request);
    if (auth instanceof NextResponse) return auth;

    // High-priority Issue 5: Organization isolation
    const query = db.select({event:events,org:organizations.name}).from(events).innerJoin(organizations,eq(events.organizationId,organizations.id));
    const rows = auth.role === "super_admin"
      ? await query.orderBy(desc(events.createdAt))
      : await query.where(eq(events.organizationId, auth.organizationId!)).orderBy(desc(events.createdAt));

    const pauses = rows.length ? await db.select().from(eventPauses).where(inArray(eventPauses.eventId,rows.map(r => r.event.id))) : [];
    const now = new Date();
    return NextResponse.json({ success: true, data: rows.map(({event,org}) => ({
      ...apiEvent(event), organization_name: org,
      expired: !!event.huntStartedAt && event.huntStatus !== "completed" &&
        gameClock(event,pauses.filter(p => p.eventId === event.id),now,false).state === "stopped",
    })) });
  } catch (error) {
    console.error("Events fetch error:", error);
    return NextResponse.json({ success: false, message: "Failed to fetch events" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAdmin(request);
    if (auth instanceof NextResponse) return auth;

    const body = await request.json().catch(() => null);
    if (!validBody(body)) return invalidInput();
    const organizationId = auth.role === "super_admin" ? body.organization_id : auth.organizationId;

    if (!organizationId) {
      return NextResponse.json({ success: false, message: "An organization is required to create an event" }, { status: 400 });
    }
    if (auth.role !== "super_admin" && body.organization_id !== undefined && body.organization_id !== organizationId) return NextResponse.json({ success: false, message: "Forbidden organization" }, { status: 403 });
    const [organization] = await db.select({ id: organizations.id }).from(organizations).where(eq(organizations.id, organizationId)).limit(1);
    if (!organization) return NextResponse.json({ success: false, message: "Organization not found" }, { status: 404 });
    let values;
    try { values = parseEventInput(body); } catch (error) { return NextResponse.json({ success: false, message: (error as Error).message }, { status: 400 }); }

    const [existing] = await db
      .select({ id: events.id })
      .from(events)
      .where(and(sql`lower(${events.name}) = lower(${values.name})`, eq(events.organizationId, organizationId)))
      .limit(1);

    if (existing) {
      return NextResponse.json({ success: false, message: "An event with this name already exists in this organization" }, { status: 409 });
    }

    const [row] = await db.insert(events).values({
      organizationId,
      ...values,
    }).returning();

    return NextResponse.json({ success: true, data: apiEvent(row) });
  } catch (error) {
    if (duplicate(error)) return NextResponse.json({success:false,message:"Event name already in use"},{status:409});
    console.error("Event creation error:", error);
    return NextResponse.json({ success: false, message: "Failed to create event" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const auth = await requireAdmin(request);
    if (auth instanceof NextResponse) return auth;

    const body = await request.json().catch(() => null);
    if (!validBody(body)) return invalidInput();
    const { id, ...updates } = body;
    if (!id) return NextResponse.json({ success: false, message: "Event ID required" }, { status: 400 });

    if (["organization_id", "is_active", "hunt_status", "hunt_started_at", "hunt_ended_at"].some(key => key in updates)) return NextResponse.json({ success: false, message: "Use dedicated lifecycle actions; organization cannot be changed" }, { status: 400 });
    const result = await db.transaction(async (tx) => {
      const [existing] = await tx.select().from(events).where(eq(events.id, id)).limit(1).for("update");
      if (!existing) return { status: 404, message: "Event not found" };
      if (auth.role !== "super_admin" && existing.organizationId !== auth.organizationId) return { status: 403, message: "Forbidden organization" };
      if (existing.huntStartedAt || existing.huntStatus === "completed") return { status: 409, message: "Event settings are locked after hunt initialization" };
      let values;
      try { values = parseEventInput(updates, existing); } catch (error) { return { status: 400, message: (error as Error).message }; }
      await tx.update(events).set(values).where(eq(events.id, id));
      return { status: 200, message: "Event updated" };
    });
    return NextResponse.json({ success: result.status === 200, message: result.message }, { status: result.status });
  } catch (error) {
    if (duplicate(error)) return NextResponse.json({success:false,message:"Event name already in use"},{status:409});
    console.error("Event update error:", error);
    return NextResponse.json({ success: false, message: "Failed to update event" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const auth = await requireAdmin(request);
    if (auth instanceof NextResponse) return auth;

    const id = request.nextUrl.searchParams.get("id");
    if (id !== null && !isId(id)) return invalidInput();
    if (!id) return NextResponse.json({ success: false, message: "Event ID required" }, { status: 400 });

    const [existing] = await db.select().from(events).where(eq(events.id, id)).limit(1);
    if (!existing) return NextResponse.json({ success: false, message: "Event not found" }, { status: 404 });

    // Enforce tenant boundary
    if (auth.role !== "super_admin" && existing.organizationId !== auth.organizationId) {
      return NextResponse.json({ success: false, message: "Forbidden: You cannot delete events from another organization" }, { status: 403 });
    }

    const result = await db.transaction(async tx => {
      const [locked] = await tx.select().from(events).where(eq(events.id, id)).limit(1).for("update");
      if (!locked || locked.huntStartedAt || locked.huntStatus === "completed") return false;
      const dependencies = await tx.execute(sql`select
        (select count(*) from teams where event_id = ${id}) +
        (select count(*) from clues where event_id = ${id}) +
        (select count(*) from qr_codes where event_id = ${id}) +
        (select count(*) from event_pauses where event_id = ${id}) as total`);
      if (Number(dependencies.rows[0]?.total ?? 0) > 0) return false;
      await tx.delete(events).where(eq(events.id, id));
      return true;
    });
    return NextResponse.json({ success: result, message: result ? undefined : "Event has gameplay history or dependent records and cannot be deleted" }, { status: result ? 200 : 409 });
  } catch (error) {
    console.error("Event delete error:", error);
    return NextResponse.json({ success: false, message: "Failed to delete event" }, { status: 500 });
  }
}
