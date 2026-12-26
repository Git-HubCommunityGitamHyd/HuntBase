import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { hostUsers } from "@/db/schema";
import { requireSuperAdmin } from "@/lib/auth/session";

export async function GET(request: NextRequest) {
  const authResult = await requireSuperAdmin(request);
  if (authResult instanceof NextResponse) return authResult;

  try {
    const admins = await db.select({
      id: hostUsers.id,
      username: hostUsers.username,
      email: hostUsers.email,
      fullName: hostUsers.fullName,
      role: hostUsers.role,
      isActive: hostUsers.isActive,
    }).from(hostUsers);

    return NextResponse.json({ success: true, data: admins });
  } catch (error) {
    console.error("Super-admin admins error:", error);
    return NextResponse.json({ success: false, message: "Failed to fetch administrators" }, { status: 500 });
  }
}
