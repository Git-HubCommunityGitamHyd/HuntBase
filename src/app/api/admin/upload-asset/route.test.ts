import assert from "node:assert/strict";
import { before, test } from "node:test";
import { NextRequest } from "next/server";
import sharp from "sharp";
import type { SessionUser } from "@/lib/auth/session";
import { assetUrl, maxImageBytes } from "@/lib/branding";

let upload: typeof import("./handler").uploadAsset;
let serve: typeof import("../../assets/serve").serveAsset;
const owner = crypto.randomUUID();
const other = crypto.randomUUID();
const admin: SessionUser = { kind: "admin", role: "club_admin", username: "club", id: "1", organizationId: owner };
const player: SessionUser = { kind: "player", username: "player", id: "2", organizationId: owner,
  teamId: "team", eventId: "event", isVerified: true };
const image = sharp({ create: { width: 12, height: 8, channels: 3, background: "red" } });
let png: Buffer;

before(async () => {
  process.env.DATABASE_URL ??= "postgres://localhost/test";
  upload = (await import("./handler")).uploadAsset;
  serve = (await import("../../assets/serve")).serveAsset;
  png = await image.clone().png().toBuffer();
});

function request(bytes: Buffer, type = "image/png", kind = "logo", organization?: string) {
  const form = new FormData();
  form.set("file", new Blob([new Uint8Array(bytes)], { type }), "../../untrusted.png");
  form.set("asset_type", kind);
  if (organization) form.set("organization_id", organization);
  return new NextRequest("http://localhost/api/admin/upload-asset", { method: "POST", body: form });
}

test("multipart PNG, JPEG and WebP become freshly encoded, uniquely addressed branding", async () => {
  const seen = new Set();
  for (const format of ["png", "jpeg", "webp"] as const) {
    const bytes = await image.clone().toFormat(format).toBuffer();
    const kind = format === "jpeg" ? "banner" : "logo";
    const id = crypto.randomUUID();
    const response = await upload(request(bytes, "image/" + format, kind), async () => admin,
      async (club, slot, data) => {
        assert.equal(club, owner);
        assert.equal(slot, kind);
        assert.equal((await sharp(data).metadata()).format, "webp");
        return id;
      });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.deepEqual(result, { success: true, publicUrl: "/api/assets/" + id });
    seen.add(assetUrl(result.publicUrl));
  }
  assert.equal(seen.size, 3);
  assert.equal(assetUrl("/api/assets/../../untrusted.png"), null);
});

test("malformed, empty, oversized, disguised and unsupported images never reach storage", async () => {
  const invalid: [NextRequest, number][] = [
    [request(Buffer.alloc(0)), 400],
    [request(Buffer.alloc(maxImageBytes + 1)), 413],
    [request(Buffer.from("<svg/>"), "image/svg+xml"), 415],
    [request(Buffer.from("<svg/>")), 422],
    [request(png.subarray(0, 25)), 422],
    [request(png, "image/jpeg"), 422],
    [request(png, "application/octet-stream"), 415],
    [request(png, "image/png", "../banner"), 400],
    [new NextRequest("http://localhost", { method: "POST", body: "invalid" }), 415],
  ];
  let calls = 0;
  for (const [req, status] of invalid) {
    const response = await upload(req, async () => admin, async () => { calls++; return null; });
    assert.equal(response.status, status);
  }
  assert.equal(calls, 0);
});

test("anonymous, player and cross-club writes are rejected before storage", async () => {
  let calls = 0;
  for (const user of [null, player, admin]) {
    const response = await upload(request(png, "image/png", "banner", other), async () => user,
      async () => { calls++; return null; });
    assert.equal(response.status, user === admin ? 403 : 401);
  }
  assert.equal(calls, 0);
});

test("storage failures cannot return a successful URL or disclose driver details", async () => {
  const response = await upload(request(png), async () => admin, async () => { throw Error("private"); });
  assert.equal(response.status, 500);
  assert.doesNotMatch(await response.text(), /private|publicUrl/);
});

test("public delivery returns only image bytes and rejects bad IDs, missing assets and stored SVG", async () => {
  const id = crypto.randomUUID();
  const response = await serve(id, async () => ({ contentType: "image/png", data: png }));
  assert.equal(response.headers.get("content-type"), "image/png");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), png);
  assert.equal((await serve("../file", async () => { throw Error(); })).status, 404);
  assert.equal((await serve(id, async () => ({ contentType: "image/svg+xml", data: png }))).status, 404);
  assert.equal((await serve(id, async () => null)).status, 404);
  assert.equal((await serve(id, async () => { throw Error("private"); })).status, 500);
});
