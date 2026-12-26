import { NextRequest, NextResponse } from "next/server";
import { readOrganizationTheme } from "@/db/theme";
import { getSession, type SessionResolver } from "@/lib/auth/session";
import { assetUrl } from "@/lib/branding";
import { playerTheme } from "@/lib/theme";

export async function getPlayerTheme(
  request: NextRequest,
  resolve: SessionResolver = getSession,
  read = readOrganizationTheme,
) {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const session = await resolve(request);
    if (session?.kind !== "player" || !session.organizationId) {
      return NextResponse.json({ message: "Player session required" }, { status: 401, headers });
    }

    const row = await read(session.organizationId);
    if (!row) return NextResponse.json({ message: "Organization unavailable" }, { status: 404, headers });
    const { name, logo, banner } = row.organization;
    return NextResponse.json({
      organization: { name, logo: assetUrl(logo), banner: assetUrl(banner) },
      theme: playerTheme(row.theme),
    }, { headers });
  } catch {
    return NextResponse.json({ message: "Theme unavailable" }, { status: 500, headers });
  }
}
