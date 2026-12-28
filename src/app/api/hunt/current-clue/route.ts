import { validBody, invalidInput } from "@/lib/requests";
import { and, count, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { clues, eventPauses, events, teamClueOrder, teams } from "@/db/schema";
import { requirePlayer } from "@/lib/auth/session";
import { gameClock, hintDelayMs } from "@/lib/gameplay/hunt-lifecycle";

export async function POST(request: NextRequest) {
  try {
    // High-priority Issue 3 & Critical Issue 1: Authenticate request and derive team from verified player session
    const auth = await requirePlayer(request);
    if (auth instanceof NextResponse) return auth;

    const body = await request.json().catch(() => null);
    if (!validBody(body)) return invalidInput();

    // Reject forged / mismatched client-supplied identity fields
    if (body.team_id && body.team_id !== auth.teamId) {
      return NextResponse.json({ success: false, message: "Forbidden: Mismatched team identity" }, { status: 403 });
    }
    if (body.teamId && body.teamId !== auth.teamId) {
      return NextResponse.json({ success: false, message: "Forbidden: Mismatched team identity" }, { status: 403 });
    }
    if (body.player_id && body.player_id !== auth.id) {
      return NextResponse.json({ success: false, message: "Forbidden: Mismatched player identity" }, { status: 403 });
    }
    if (body.playerId && body.playerId !== auth.id) {
      return NextResponse.json({ success: false, message: "Forbidden: Mismatched player identity" }, { status: 403 });
    }

    return await db.transaction(async tx => {
      const teamId = auth.teamId;

      const [event] = await tx.select().from(events).where(and(eq(events.id, auth.eventId), eq(events.organizationId, auth.organizationId))).limit(1).for("share");
      if (!event) return NextResponse.json({ success: false, message: "Event not found" }, { status: 404 });

      const [team] = await tx.select().from(teams).where(and(eq(teams.id, teamId), eq(teams.eventId, event.id), eq(teams.organizationId, event.organizationId))).limit(1).for("update");
      if (!team) return NextResponse.json({ success: false, message: "Team not found" }, { status: 404 });

      const [{ totalClues }] = await tx.select({ totalClues: count() }).from(clues).where(eq(clues.eventId, team.eventId));

      const eventApi = {
        id: event.id,
        name: event.name,
        is_active: event.isActive,
        hunt_status: event.huntStatus,
        start_time: event.startTime.toISOString(),
        end_time: event.endTime.toISOString(),
        hunt_started_at: event.huntStartedAt?.toISOString() ?? null,
        hunt_duration_minutes: event.huntDurationMinutes,
        hint_delay_minutes: event.hintDelayMinutes,
      };

      const pauses = await tx.select().from(eventPauses).where(eq(eventPauses.eventId, event.id));
      const now = new Date();
      const isComplete = !!team.huntFinishedAt || (totalClues > 0 && team.currentStep >= totalClues);
      const clock = gameClock(event, pauses, now, isComplete);
      const snapshot = {
        success: true, ...clock, isComplete, totalClues, event: eventApi,
        currentStep: team.currentStep, score: team.score, disqualified: team.isDisqualified,
      };
      if (team.isDisqualified || clock.state !== "active") return NextResponse.json(snapshot);

      let [order] = await tx.select().from(teamClueOrder)
        .where(and(eq(teamClueOrder.teamId, team.id), eq(teamClueOrder.stepIndex, team.currentStep)));
      if (!order) return NextResponse.json({ ...snapshot, state: "unassigned" });
      // The same team lock guards scans, hint reads and the first timer start.
      if (!order.clueStartedAt) {
        [order] = await tx.update(teamClueOrder).set({ clueStartedAt: now })
          .where(eq(teamClueOrder.id, order.id)).returning();
      }

      const [clue] = await tx.select().from(clues).where(and(eq(clues.id, order.clueId), eq(clues.eventId, event.id))).limit(1);
      if (!clue) return NextResponse.json({ success: false, message: "Clue content not found" }, { status: 404 });

      // Strips admin_notes and location_name so players cannot inspect DevTools to cheat
      return NextResponse.json({
        ...snapshot,
        hintMs: hintDelayMs(clue.hintText, event.hintDelayMinutes, order.clueStartedAt ?? now, now, pauses),
        clue: {
          id: clue.id,
          step_number: clue.stepNumber,
          clue_text: clue.clueText,
          has_hint: Boolean(clue.hintText?.trim()),
          hint_text: order.hintViewed ? clue.hintText : null,
        },
        clueOrder: {
          id: order.id,
          step_index: order.stepIndex,
          clue_started_at: order.clueStartedAt?.toISOString() ?? null,
          hint_viewed: order.hintViewed,
          hint_viewed_at: order.hintViewedAt?.toISOString() ?? null,
        },
      });
    });
  } catch (error) {
    console.error("current-clue endpoint error:", error);
    return NextResponse.json({ success: false, message: "Internal server error" }, { status: 500 });
  }
}
