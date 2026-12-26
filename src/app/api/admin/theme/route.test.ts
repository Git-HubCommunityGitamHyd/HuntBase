import assert from "node:assert/strict";
import { before, test } from "node:test";
import { NextRequest } from "next/server";
import type { SessionUser } from "@/lib/auth/session";
import { defaultTheme, isTheme, presets } from "@/lib/theme";

let handleTheme: typeof import("./handler").handleTheme;
before(async () => {
  process.env.DATABASE_URL ??= "postgres://localhost/test";
  ({ handleTheme } = await import("./handler"));
});

const admin: SessionUser = {
  kind: "admin", role: "club_admin", id: "admin", username: "club", organizationId: "own",
};

function request(method: string, body?: unknown) {
  return new NextRequest("http://localhost/api/admin/theme?organization_id=other", {
    method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
}

test("five distinct palettes and custom values meet the editor contract", () => {
  const choices = Object.values(presets);
  assert.equal(new Set(choices.map(p => p.theme.primary_color)).size, 5);
  for (const { theme } of choices) assert.ok(isTheme(theme));
  assert.ok(isTheme({ ...defaultTheme, preset_id: "custom", primary_color: "#Aa1234" }));
});

test("both methods require an organization-bound club admin", async () => {
  const player: SessionUser = {
    kind: "player", id: "player", username: "player", teamId: "team", eventId: "event",
    organizationId: "own", isVerified: true,
  };
  const sessions: (SessionUser | null)[] = [
    null, player, { ...admin, organizationId: null }, { ...admin, role: "super_admin" },
  ];
  for (const method of ["GET", "PUT"]) {
    const req = request(method, method === "PUT" ? defaultTheme : undefined);
    for (const session of sessions) {
      const result = await handleTheme(req, undefined, async () => session);
      assert.equal(result.status, session?.kind === "admin" ? 403 : 401);
    }
  }
});

test("rejects organization overrides, injected fields and invalid editor values", async () => {
  for (const patch of [{ organization_id: "other" }, { organizationId: "other" },
    { custom_css: "body{}" }, { preset_id: "constructor" }, { primary_color: "#xyz" },
    { card_color: "#123" }, { font_family: "unknown" }, { border_radius: "-1rem" }]) {
    const result = await handleTheme(request("PUT", { ...defaultTheme, ...patch }), undefined, async () => admin);
    assert.equal(result.status, 400);
  }
});
