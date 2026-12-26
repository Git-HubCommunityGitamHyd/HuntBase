import { eq, or, sql } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { hostUsers, organizations } from "@/db/schema";
import { createSession, setSessionCookie } from "@/lib/auth/session";
import { verifyPasswordAndUpgrade } from "@/lib/auth/password";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";


    if (!username || !password) {
      return NextResponse.json(
        { success: false, message: "Username and password required" },
        { status: 400 }
      );
    }

    const [hostUser] = await db.select().from(hostUsers)
      .where(or(eq(sql`lower(${hostUsers.username})`, username), eq(sql`lower(${hostUsers.email})`, username)))
      .limit(1);
    // Bootstrap credentials belong to the seed script, never to live authentication.
    const check = hostUser && await verifyPasswordAndUpgrade(password, hostUser.passwordHash);
    if (!hostUser || !check?.valid) {
      return NextResponse.json(
        { success: false, message: "Invalid credentials" },
        { status: 401 }
      );
    }

    if (!hostUser.isActive) {
      return NextResponse.json(
        { success: false, message: "Account is disabled. Contact super admin." },
        { status: 403 }
      );
    }

    try {
      await db.update(hostUsers).set({
        lastLoginAt: new Date(),
        ...(check.upgradedHash ? { passwordHash: check.upgradedHash } : {}),
      }).where(eq(hostUsers.id, hostUser.id));
    } catch {
      console.error("Admin profile update unavailable");
    }

    let organization = null;
    if (hostUser.organizationId) {
      try {
        const orgs = await db
          .select({ id: organizations.id, name: organizations.name, slug: organizations.slug, logo_url: organizations.logoUrl })
          .from(organizations)
          .where(eq(organizations.id, hostUser.organizationId))
          .limit(1);
        organization = orgs[0] ?? null;
      } catch {
        console.error("Admin profile update unavailable");
      }
    }

    const sessionToken = await createSession({ hostUserId: hostUser.id });
    const response = NextResponse.json({
      success: true,
      message: "Admin login successful",
      admin: {
        id: hostUser.id,
        organization_id: hostUser.organizationId,
        email: hostUser.email,
        username: hostUser.username,
        full_name: hostUser.fullName,
        role: hostUser.role,
        is_active: hostUser.isActive,
        organization,
        is_admin: true,
      },
    });

    return setSessionCookie(response, sessionToken, 'admin');
  } catch {
    return NextResponse.json(
      { success: false, message: "An error occurred" },
      { status: 500 }
    );
  }
}
