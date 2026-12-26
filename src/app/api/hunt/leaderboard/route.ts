import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { events, teams, clues, scans, eventPauses } from "@/db/schema";
import { and, eq, count, max } from "drizzle-orm";
import { computeLeaderboard, RawTeamProgress } from "@/lib/gameplay/leaderboard";

import { getSession } from "@/lib/auth/session";
import { published, publicRanks } from "@/lib/auth/publication";
import { uuidPattern } from "@/lib/branding";

export async function GET(request: NextRequest) {
    try {
        const { searchParams } = new URL(request.url);
        const eventId = searchParams.get("event_id");

        if (!eventId || !uuidPattern.test(eventId)) {
            return NextResponse.json(
                { success: false, message: "event_id is required" },
                { status: 400 }
            );
        }

        // 1. Fetch event metadata
        const [event] = await db
            .select({
                id: events.id, organizationId: events.organizationId,
                name: events.name,
                isActive: events.isActive,
                huntStatus: events.huntStatus,
                huntStartedAt: events.huntStartedAt,
                huntDurationMinutes: events.huntDurationMinutes,
            })
            .from(events)
            .where(eq(events.id, eventId));

        if (!event) {
            return NextResponse.json(
                { success: false, message: "Event not found" },
                { status: 404 }
            );
        }

        const org = event.organizationId;
        const requested = searchParams.get("organization_id");
        if (!org || (requested !== null && requested !== org)) {
            return NextResponse.json({ success: false }, { status: 403 });
        }
        const session = await getSession(request);
        const admin = await getSession(request, "admin");
        const authorized = (session?.kind === "player" && session.eventId === eventId && session.organizationId === org)
          || (admin?.kind === "admin" && (admin.role === "super_admin" || admin.organizationId === org));
        if (!authorized && !published(org, eventId)) {
            return NextResponse.json({ success: false }, { status: 403 });
        }

        // 2. Count total clues for this event
        const [{ totalClues }] = await db
            .select({ totalClues: count() })
            .from(clues)
            .where(eq(clues.eventId, eventId));

        // 3. Fetch competing teams
        const competingTeams = await db
            .select({
                id: teams.id,
                teamName: teams.teamName,
                score: teams.score,
                currentStep: teams.currentStep,
                isDisqualified: teams.isDisqualified,
                huntFinishedAt: teams.huntFinishedAt,
            })
            .from(teams)
            .where(and(eq(teams.eventId, eventId), eq(teams.organizationId, org)));

        // 4. Fetch pause intervals to exclude paused time from completion durations
        const eventPauseRows = await db
            .select({
                pausedAt: eventPauses.pausedAt,
                resumedAt: eventPauses.resumedAt,
            })
            .from(eventPauses)
            .where(eq(eventPauses.eventId, eventId));

        // 5. Aggregate the latest scan timestamp per team in SQL using MAX() and GROUP BY
        const latestScans = await db
            .select({
                teamId: scans.teamId,
                latestScanAt: max(scans.scannedAt),
            })
            .from(scans)
            .where(and(eq(scans.eventId, eventId), eq(scans.organizationId, org)))
            .groupBy(scans.teamId);

        const latestScanMap = new Map<string, string>();
        for (const s of latestScans) {
            if (s.teamId && s.latestScanAt) {
                latestScanMap.set(s.teamId, new Date(s.latestScanAt).toISOString());
            }
        }

        // 6. Build raw team records for ranking
        const rawTeams: RawTeamProgress[] = competingTeams.map((t) => ({
            id: t.id,
            team_name: t.teamName,
            score: t.score ?? 0,
            current_step: t.currentStep ?? 0,
            is_disqualified: Boolean(t.isDisqualified),
            hunt_finished_at: t.huntFinishedAt ? t.huntFinishedAt.toISOString() : null,
            last_scan_at: latestScanMap.get(t.id) || null,
        }));

        // 7. Compute sorted rankings with deterministic tie-breakers (active elapsed time excluding pause)
        const leaderboard = computeLeaderboard(
            rawTeams,
            totalClues ?? 0,
            event.huntStartedAt ? event.huntStartedAt.toISOString() : null,
            eventPauseRows
        );

        const responsePayload = {
            success: true,
            event: {
                id: event.id,
                name: event.name,
                is_active: event.isActive,
                hunt_status: event.huntStatus,
                hunt_started_at: event.huntStartedAt ? event.huntStartedAt.toISOString() : null,
                hunt_duration_minutes: event.huntDurationMinutes,
                total_clues: totalClues ?? 0,
            },
            leaderboard,
        };

        return NextResponse.json(authorized ? responsePayload : { leaderboard: publicRanks(leaderboard) }, {
            headers: { "Cache-Control": "private, no-store" },
        });
    } catch (error) {
        console.error("Leaderboard route error:", error);
        return NextResponse.json(
            { success: false, message: "Database error while fetching leaderboard" },
            { status: 500 }
        );
    }
}
