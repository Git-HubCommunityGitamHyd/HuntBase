import { validBody, invalidInput } from "@/lib/requests";
import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { events, teams } from "@/db/schema";
import { requireAdmin } from "@/lib/auth/session";

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAdmin(request);
    if (auth instanceof NextResponse) return auth;

    const body = await request.json().catch(() => null);
    if (!validBody(body)) return invalidInput();
    const { event_id, count: teamCount } = body;
    if (!event_id || !teamCount) return NextResponse.json({ success: false, message: "Event ID and count are required" }, { status: 400 });
    if (!Number.isInteger(teamCount) || teamCount < 1 || teamCount > 100) return NextResponse.json({ success: false, message: "Count must be between 1 and 100" }, { status: 400 });

    const result = await db.transaction(async (tx) => {
      const [event] = await tx.select().from(events).where(eq(events.id, event_id)).limit(1).for("update");
      if (!event) return { error: "Event not found", status: 404 };

      if (auth.role !== "super_admin" && auth.organizationId !== event.organizationId) {
        return {
          error: "Forbidden: You do not have permission to generate teams for this event",
          status: 403,
        };
      }
      if (event.huntStartedAt || !["draft","scheduled"].includes(event.huntStatus)) return { error: "New teams are closed after hunt initialization", status: 409 };

      const existingTeams = await tx.select({ name: teams.teamName }).from(teams).where(eq(teams.eventId, event_id));
      const used = new Set(existingTeams.map(row => row.name.toLowerCase()));

      // Start-hunt assigns every team together after the clue order is final.
      let number = 1;
      const rows = Array.from({ length: teamCount }, () => {
        while (used.has(`team ${number}`)) number++;
        return {
          organizationId: event.organizationId,
          eventId: event.id,
          registrationStatus: "pending",
          teamName: `Team ${number++}`,
          minPlayers: event.defaultMinPlayers,
          maxPlayers: event.defaultMaxPlayers,
        };
      });
      await tx.insert(teams).values(rows);
      return { count: rows.length };
    });

    if ("error" in result) return NextResponse.json({ success: false, message: result.error }, { status: result.status });
    return NextResponse.json({ success: true, message: `Successfully created ${teamCount} teams`, count: result.count }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Team generation error:", error);
    return NextResponse.json({ success: false, message: "An error occurred" }, { status: 500 });
  }
}
