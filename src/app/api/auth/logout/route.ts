


import { NextRequest, NextResponse } from "next/server";
import { clearSessionCookie, destroySession } from "@/lib/auth/session";

export async function POST(request: NextRequest) {

  const kind = request.nextUrl.searchParams.get("role") === "admin" ? "admin" : "player";
  await destroySession(request, kind);
  const response = NextResponse.json({ success: true, message: "Logged out successfully" });
  return clearSessionCookie(response, kind);
}