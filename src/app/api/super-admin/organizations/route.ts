import { eq } from "drizzle-orm";
import { isId, invalidInput, duplicate } from "@/lib/requests";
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
    const body = await request.json().catch(() => null);
    if (!body) return invalidInput();
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const slug = typeof body.slug === "string" ? body.slug.trim().toLowerCase() : "";
    const description = typeof body.description === "string" ? body.description.trim() : null;

    if (!name || name.length > 100 || !/^[a-z0-9-]{1,100}$/.test(slug)) {
      return NextResponse.json({ success: false, message: "Name and slug are required" }, { status: 400 });
    }

    if (request.method === "PUT") {
      if (!isId(body.id)) return invalidInput();
      const [saved] = await db.update(organizations).set({name,slug,description,updatedAt:new Date()})
        .where(eq(organizations.id,body.id)).returning({id:organizations.id});
      return NextResponse.json({success:!!saved},{status:saved ? 200 : 404});
    }
    const [newOrg] = await db.insert(organizations).values({
      name,
      slug,
      description,
      isVerified: true,
    }).returning();

    return NextResponse.json({ success: true, data: newOrg });
  } catch (error) {
    if (duplicate(error)) return NextResponse.json({success:false,message:"Slug already in use"},{status:409});
    return NextResponse.json({ success: false, message: "Failed to create organization" }, { status: 500 });
  }
}

export const PUT = POST;
