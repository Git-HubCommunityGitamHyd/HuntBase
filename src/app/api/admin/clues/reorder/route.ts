import { validBody, invalidInput } from "@/lib/requests";
import { asc, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { clues, events } from "@/db/schema";
import { requireAdmin } from "@/lib/auth/session";

export async function POST(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (auth instanceof NextResponse) return auth;
  const body = await request.json().catch(() => null);
  if (!validBody(body)) return invalidInput();
  if (typeof body.event_id !== "string" || !Array.isArray(body.clue_ids) || !body.clue_ids.every((id: unknown) => typeof id === "string")) return NextResponse.json({ success: false, message: "Event ID and ordered clue IDs are required" }, { status: 400 });
  try {
    const result = await db.transaction(async tx => {
      const [event] = await tx.select().from(events).where(eq(events.id, body.event_id)).limit(1).for("update");
      if (!event) return { status: 404, message: "Event not found" };
      if (auth.role !== "super_admin" && event.organizationId !== auth.organizationId) return { status: 403, message: "Forbidden event" };
      if (event.huntStartedAt || event.huntStatus === "completed") return { status: 409, message: "Clue order is locked after hunt initialization" };
      const existing = await tx.select({ id: clues.id, step: clues.stepNumber }).from(clues).where(eq(clues.eventId, event.id)).orderBy(asc(clues.stepNumber));
      const submitted = body.clue_ids as string[];
      if (existing.length !== submitted.length || new Set(submitted).size !== existing.length || existing.some(c => !submitted.includes(c.id))) return { status: 400, message: "Submit every clue in this event exactly once" };
      if (body.previous_ids !== undefined && JSON.stringify(body.previous_ids) !== JSON.stringify(existing.map(c => c.id)))
        return { status: 409, message: "Another administrator changed the order. Refresh and retry." };
      const max = Math.max(0, ...existing.map(c => c.step));
      for (const [index, id] of submitted.entries()) await tx.update(clues).set({ stepNumber: max + index + 1 }).where(eq(clues.id, id));
      for (const [index, id] of submitted.entries()) await tx.update(clues).set({ stepNumber: index + 1 }).where(eq(clues.id, id));
      return { status: 200, message: "Clues reordered" };
    });
    return NextResponse.json({ success: result.status === 200, message: result.message }, { status: result.status });
  } catch (error) {
    console.error("Clue reorder error:", error);
    return NextResponse.json({ success: false, message: "Could not reorder clues" }, { status: 500 });
  }
}
