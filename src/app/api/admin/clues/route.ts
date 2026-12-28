import { checkCollection } from "@/lib/admin/ownership";
import { validBody, invalidInput, isId } from "@/lib/requests";
import { and, asc, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { clues, events } from "@/db/schema";
import { requireAdmin } from "@/lib/auth/session";

const asApiClue = (row: typeof clues.$inferSelect) => ({
  id: row.id,
  event_id: row.eventId,
  step_number: row.stepNumber,
  clue_text: row.clueText,
  hint_text: row.hintText,
  location_name: row.locationName,
  admin_notes: row.adminNotes,
  created_at: row.createdAt.toISOString(),
});

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAdmin(request);
    if (auth instanceof NextResponse) return auth;

    const eventId = request.nextUrl.searchParams.get("event_id");
    if (eventId !== null && !isId(eventId)) return invalidInput();
    const denied = await checkCollection(auth, eventId);
    if (denied) return denied;

    const query = db
      .select({ clue: clues })
      .from(clues)
      .innerJoin(events, eq(events.id, clues.eventId));

    const conditions = [];
    if (eventId) conditions.push(eq(clues.eventId, eventId));
    if (auth.role !== "super_admin") {
      conditions.push(eq(events.organizationId, auth.organizationId!));
    }

    const rows = await query
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(asc(clues.stepNumber));

    return NextResponse.json({ success: true, data: rows.map(r => asApiClue(r.clue)) });
  } catch (error) {
    console.error("Clues fetch error:", error);
    return NextResponse.json({ success: false, message: "Failed to fetch clues" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAdmin(request);
    if (auth instanceof NextResponse) return auth;

    const body = await request.json().catch(() => null);
    if (!validBody(body)) return invalidInput();
    if ([body.location_name,body.hint_text,body.admin_notes].some(v => v != null && typeof v !== "string")) return invalidInput();
    const { event_id, step_number, clue_text, location_name, hint_text, admin_notes } = body;
    if (!event_id || !step_number || !clue_text) {
      return NextResponse.json({ success: false, message: "Missing required fields" }, { status: 400 });
    }

    if (!Number.isSafeInteger(Number(step_number)) || Number(step_number) < 1 || typeof clue_text !== "string" || !clue_text.trim()) return NextResponse.json({ success: false, message: "Valid step and clue text are required" }, { status: 400 });
    const result = await db.transaction(async tx => {
      const [event] = await tx.select().from(events).where(eq(events.id, event_id)).limit(1).for("update");
      if (!event) return { status: 404, message: "Event not found" } as const;
      if (auth.role !== "super_admin" && event.organizationId !== auth.organizationId) return { status: 403, message: "Forbidden event" } as const;
      if (event.huntStartedAt || event.huntStatus === "completed") return { status: 409, message: "Clues are locked after hunt initialization" } as const;
      const steps = await tx.select({step: clues.stepNumber}).from(clues).where(eq(clues.eventId, event.id));
      if (step_number !== steps.length + 1 || steps.some(c => c.step === step_number)) return {status:409,message:"Clue order changed. Refresh and retry."} as const;
      const [row] = await tx.insert(clues).values({ eventId: event_id, stepNumber: Number(step_number), clueText: clue_text.trim(), locationName: location_name || null, hintText: hint_text || null, adminNotes: admin_notes || null }).returning();
      return { status: 200, row } as const;
    });
    if (!result.row) return NextResponse.json({ success: false, message: result.message }, { status: result.status });
    return NextResponse.json({ success: true, data: asApiClue(result.row) });
  } catch (error) {
    console.error("Clue creation error:", error);
    return NextResponse.json({ success: false, message: "Failed to create clue" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const auth = await requireAdmin(request);
    if (auth instanceof NextResponse) return auth;

    const body = await request.json().catch(() => null);
    if (!validBody(body)) return invalidInput();
    const { id, ...input } = body;
    if (!id) return NextResponse.json({ success: false, message: "Clue ID required" }, { status: 400 });

    const [clueWithEvent] = await db
      .select({ id: clues.id, eventId: clues.eventId, organizationId: events.organizationId })
      .from(clues)
      .innerJoin(events, eq(events.id, clues.eventId))
      .where(eq(clues.id, id))
      .limit(1);

    if (!clueWithEvent) return NextResponse.json({ success: false, message: "Clue not found" }, { status: 404 });

    if (auth.role !== "super_admin" && clueWithEvent.organizationId !== auth.organizationId) {
      return NextResponse.json(
        { success: false, message: "Forbidden: You cannot modify clues for another organization" },
        { status: 403 }
      );
    }

    if (input.step_number !== undefined) return NextResponse.json({ success: false, message: "Use the atomic reorder action to change clue steps" }, { status: 400 });
    const values: Partial<typeof clues.$inferInsert> = {};
    if ([input.location_name,input.hint_text,input.admin_notes].some(v => v != null && typeof v !== "string")) return invalidInput();
    if (input.clue_text !== undefined) {
      if (typeof input.clue_text !== "string" || !input.clue_text.trim()) return invalidInput();
      values.clueText = input.clue_text.trim();
    }
    if (input.location_name !== undefined) values.locationName = input.location_name;
    if (input.hint_text !== undefined) values.hintText = input.hint_text;
    if (input.admin_notes !== undefined) values.adminNotes = input.admin_notes;
    if (!Object.keys(values).length) return invalidInput();

    const outcome = await db.transaction(async tx => {
      const [event] = await tx.select().from(events).where(eq(events.id, clueWithEvent.eventId)).limit(1).for("update");
      if (!event || event.huntStartedAt || event.huntStatus === "completed") return false;
      await tx.update(clues).set(values).where(eq(clues.id, id));
      return true;
    });
    return NextResponse.json({ success: outcome, message: outcome ? undefined : "Clues are locked after hunt initialization" }, { status: outcome ? 200 : 409 });
  } catch (error) {
    console.error("Clue update error:", error);
    return NextResponse.json({ success: false, message: "Failed to update clue" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const auth = await requireAdmin(request);
    if (auth instanceof NextResponse) return auth;

    const id = request.nextUrl.searchParams.get("id");
    if (id !== null && !isId(id)) return invalidInput();
    if (!id) return NextResponse.json({ success: false, message: "Clue ID required" }, { status: 400 });

    const [clueWithEvent] = await db
      .select({ id: clues.id, eventId: clues.eventId, organizationId: events.organizationId })
      .from(clues)
      .innerJoin(events, eq(events.id, clues.eventId))
      .where(eq(clues.id, id))
      .limit(1);

    if (!clueWithEvent) return NextResponse.json({ success: false, message: "Clue not found" }, { status: 404 });

    if (auth.role !== "super_admin" && clueWithEvent.organizationId !== auth.organizationId) {
      return NextResponse.json(
        { success: false, message: "Forbidden: You cannot delete clues for another organization" },
        { status: 403 }
      );
    }

    const outcome = await db.transaction(async tx => {
      const [event] = await tx.select().from(events).where(eq(events.id, clueWithEvent.eventId)).limit(1).for("update");
      if (!event || event.huntStartedAt || event.huntStatus === "completed") return false;
      await tx.delete(clues).where(eq(clues.id, id));
      const remaining = await tx.select({ id: clues.id, step: clues.stepNumber }).from(clues).where(eq(clues.eventId, clueWithEvent.eventId)).orderBy(asc(clues.stepNumber));
      const max = Math.max(0, ...remaining.map(clue => clue.step));
      for (const [index, clue] of remaining.entries()) await tx.update(clues).set({ stepNumber: max + index + 1 }).where(eq(clues.id, clue.id));
      for (const [index, clue] of remaining.entries()) await tx.update(clues).set({ stepNumber: index + 1 }).where(eq(clues.id, clue.id));
      return true;
    });
    return NextResponse.json({ success: outcome, message: outcome ? undefined : "Clues are locked after hunt initialization" }, { status: outcome ? 200 : 409 });
  } catch (error) {
    console.error("Clue delete error:", error);
    return NextResponse.json({ success: false, message: "Failed to delete clue" }, { status: 500 });
  }
}
