import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { organizations } from "@/db/schema";
import { requireSuperAdmin } from "@/lib/auth/session";

export async function GET(request: NextRequest) {
  const authResult = await requireSuperAdmin(request);
  if (authResult instanceof NextResponse) return authResult;

  try {
    const orgs = await db.select().from(organizations);
    return NextResponse.json({ success: true, data: orgs });
  } catch (error) {
    console.error("Super-admin orgs error:", error);
    return NextResponse.json({ success: false, message: "Failed to fetch organizations" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const authResult = await requireSuperAdmin(request);
  if (authResult instanceof NextResponse) return authResult;

  try {
    const body = await request.json();
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const slug = typeof body.slug === "string" ? body.slug.trim().toLowerCase() : "";
    const description = typeof body.description === "string" ? body.description.trim() : null;

    if (!name || !slug) {
      return NextResponse.json({ success: false, message: "Name and slug are required" }, { status: 400 });
    }

    const [newOrg] = await db.insert(organizations).values({
      name,
      slug,
      description,
      isVerified: true,
    }).returning();

    return NextResponse.json({ success: true, data: newOrg });
  } catch (error) {
    console.error("Super-admin create org error:", error);
    return NextResponse.json({ success: false, message: "Failed to create organization" }, { status: 500 });
  }
}
