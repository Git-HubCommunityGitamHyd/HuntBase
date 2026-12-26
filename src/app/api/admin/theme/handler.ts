import { readOrganizationTheme } from "@/db/theme";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { themeConfigs as themes } from "@/db/schema";
import { requireAdmin, type SessionResolver } from "@/lib/auth/session";
import { defaultTheme, isTheme, normalizePreset } from "@/lib/theme";

function failure(status: number, message: string) {
  return NextResponse.json({ message }, { status });
}

export async function handleTheme(
  request: NextRequest,
  database: Pick<typeof db, "select" | "insert"> = db,
  resolve?: SessionResolver,
) {
  try {
    const session = await requireAdmin(request, resolve);
    if (session instanceof NextResponse) return session;
    const { organizationId } = session;
    if (session.role !== "club_admin" || !organizationId) {
      return failure(403, "Sign in as a club admin with an assigned organization.");
    }

    if (request.method === "GET") {
      const row = await readOrganizationTheme(organizationId, database);

      if (!row) return failure(404, "Organization not found.");
      const theme = normalizePreset(row.theme ?? defaultTheme);
      if (!isTheme(theme)) return failure(422, "Saved theme contains unsupported values.");
      return NextResponse.json({ theme, organization: row.organization }, {
        headers: { "Cache-Control": "private, no-store" },
      });
    }

    if (request.method !== "PUT") return failure(405, "Unsupported method.");
    if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
      return failure(415, "Expected a JSON theme.");
    }
    const theme: unknown = await request.json().catch(() => null);
    if (!isTheme(theme)) return failure(400, "Invalid theme settings.");

    const values = {
      presetId: theme.preset_id === "neon-pulse" ? "neon-kahoot" : theme.preset_id,
      primaryColor: theme.primary_color,
      secondaryColor: theme.secondary_color,
      accentColor: theme.accent_color,
      backgroundColor: theme.background_color,
      cardColor: theme.card_color,
      textColor: theme.text_color,
      borderRadius: theme.border_radius,
      fontFamily: theme.font_family,
    };
    await database.insert(themes).values({ organizationId, ...values })
      .onConflictDoUpdate({
        target: themes.organizationId,
        set: { ...values, updatedAt: new Date() },
      });
    return NextResponse.json({ theme });
  } catch {
    return failure(500, "Theme request failed. Please try again.");
  }
}
