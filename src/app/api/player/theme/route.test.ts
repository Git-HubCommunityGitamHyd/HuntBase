import assert from "node:assert/strict";
import { before, test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import type { PlayerSession } from "@/lib/auth/session";
import { defaultTheme, playerTheme, presets, type Theme } from "@/lib/theme";
import { themeScope, themeTokens } from "@/lib/player-theme";

let getPlayerTheme: typeof import("./handler").getPlayerTheme;
before(async () => {
  process.env.DATABASE_URL ??= "postgres://localhost/test";
  ({ getPlayerTheme } = await import("./handler"));
});

const session: PlayerSession = {
  kind: "player", id: "id", username: "player", teamId: "team", eventId: "event",
  isVerified: false, organizationId: "club-a",
};
const request = () => new NextRequest("http://localhost/api/player/theme?organization_id=club-b", {
  headers: { "x-organization-id": "club-b" },
});
const neon = presets["neon-pulse"].theme;

test("missing, incomplete or unsafe settings fall back to Cyber Matrix", () => {
  for (const value of [null, undefined, {}, { ...neon, primary_color: "url(example)" },
    { ...neon, custom_css: "body{}" }, { ...neon, font_family: "var(--unsafe)" },
    { ...neon, border_radius: "999rem" }, { ...neon, preset_id: "__proto__" }]) {
    assert.deepEqual(playerTheme(value), defaultTheme);
  }
});

test("all Phase 1 presets and custom values map to Tailwind tokens", () => {
  const custom: Theme = { ...defaultTheme, preset_id: "custom", font_family: "Georgia",
    primary_color: "#ffffff", secondary_color: "#000000", border_radius: "1.5rem" };
  for (const theme of [...Object.values(presets).map(p => p.theme), custom]) {
    const tokens = themeTokens(theme);
    assert.equal(tokens["--primary"], theme.primary_color);
    assert.equal(tokens["--secondary"], theme.secondary_color);
    assert.equal(tokens["--accent"], theme.accent_color);
    assert.equal(tokens["--background"], theme.background_color);
    assert.equal(tokens["--foreground"], theme.text_color);
    assert.equal(tokens["--card"], theme.card_color);
    assert.equal(tokens["--radius"], theme.border_radius);
    assert.ok(tokens["--player-font"].startsWith(theme.font_family));
  }
  assert.equal(themeTokens(custom)["--primary-foreground"], "#000");
  assert.equal(themeTokens(custom)["--secondary-foreground"], "#fff");
});

test("changing or removing the scope leaves no previous club tokens", () => {
  const render = (theme?: Theme) => renderToStaticMarkup(createElement("div", themeScope(theme)));
  assert.match(render(neon), /--primary:#8b5cf6/);
  assert.doesNotMatch(render(defaultTheme), /#8b5cf6/);
  assert.equal(render(), "<div></div>");
});

test("theme reads use only the session club and expose safe presentation fields", async () => {
  const read = async (id: string) => ({
    organization: { name: id, logo: "https://example.invalid/tracker", banner: "javascript:invalid", contactEmail: "private" },
    theme: id === "club-a" ? { ...neon, preset_id: "neon-kahoot" } : null,
  });
  for (const organizationId of ["club-a", "club-b"]) {
    const response = await getPlayerTheme(request(), async () => ({ ...session, organizationId }), read);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control")!, /no-store/);
    assert.deepEqual(await response.json(), {
      organization: { name: organizationId, logo: null, banner: null },
      theme: organizationId === "club-a" ? neon : defaultTheme,
    });
  }
});

test("non-players cannot read and database errors are sanitized", async () => {
  let reads = 0;
  const fail = async () => { reads++; throw new Error("private detail"); };
  const admin = { ...session, kind: "admin" as const, role: "club_admin" as const };
  for (const user of [null, admin]) {
    assert.equal((await getPlayerTheme(request(), async () => user, fail)).status, 401);
  }
  assert.equal(reads, 0);
  const response = await getPlayerTheme(request(), async () => session, fail);
  assert.equal(response.status, 500);
  assert.doesNotMatch(await response.text(), /private detail/);
});
