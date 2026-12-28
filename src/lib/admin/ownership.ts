import { db } from "@/db";
import { events, teams } from "@/db/schema";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";

export async function checkCollection(
  auth: { role: string; organizationId?: string | null },
  eventId: string | null,
  teamId?: string | null,
) {
  for (const [table, id] of [
    [events, eventId],
    [teams, teamId],
  ] as const) {
    if (!id) continue;
    const [row] = await db.select({ org: table.organizationId }).from(table).where(eq(table.id, id));
    if (!row || (auth.role !== "super_admin" && row.org !== auth.organizationId))
      return NextResponse.json({ success: false, message: "Resource unavailable" }, { status: row ? 403 : 404 });
  }
}
