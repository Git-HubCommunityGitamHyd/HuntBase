import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { organizations, events, teams, hostUsers } from "@/db/schema";
import { requireSuperAdmin } from "@/lib/auth/session";
import { count } from "drizzle-orm";

export async function GET(request: NextRequest) {
  const authResult = await requireSuperAdmin(request);
  if (authResult instanceof NextResponse) return authResult;

  try {
    const [orgCount] = await db.select({ count: count() }).from(organizations);
    const [eventCount] = await db.select({ count: count() }).from(events);
    const [teamCount] = await db.select({ count: count() }).from(teams);
    const [adminCount] = await db.select({ count: count() }).from(hostUsers);

    return NextResponse.json({
      success: true,
      stats: {
        organizations: Number(orgCount?.count || 0),
        events: Number(eventCount?.count || 0),
        teams: Number(teamCount?.count || 0),
        admins: Number(adminCount?.count || 0),
      },
    });
  } catch (error) {
    console.error("Super-admin stats error:", error);
    return NextResponse.json({ success: false, message: "Failed to fetch platform stats" }, { status: 500 });
  }
}
