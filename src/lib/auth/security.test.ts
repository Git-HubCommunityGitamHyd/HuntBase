import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { safeReturn, decoyDestination } from "./redirects";
import { published, publicRanks } from "./publication";
import { resendDelay } from "./otp";
import { encodeSessionToken, verifySessionToken, getSessionSecret } from "./session-token";

test("only exact published organization and event pairs expose public rankings", () => {
  const org = randomUUID(), event = randomUUID(), pair = org + ":" + event;
  assert.equal(published(org, event, pair), true);
  assert.equal(published(randomUUID(), event, pair), false);
  assert.equal(published(org, randomUUID(), pair), false);
  assert.equal(published(org, event, pair + ",invalid"), false);
  assert.equal(published(org, event, ""), false);
  const row = { team_name: "Club", rank: 1, score: 10, email: "private", team_id: randomUUID(), hint: "secret" };
  assert.deepEqual(publicRanks([row]), [{ team_name: "Club", rank: 1, score: 10 }]);
});

test("return paths preserve QR tokens and admin queries without external navigation", () => {
  assert.equal(safeReturn("/scan?token=abc"), "/scan?token=abc");
  assert.equal(safeReturn("/admin/theme?tab=1", true), "/admin/theme?tab=1");
  for (const value of ["//example.org", "/%2fexample.org", "/\\evil", "/login", "/admin", "/scan/../login", "javascript:alert(1)"]) {
    assert.equal(safeReturn(value), "/hunt");
  }
});

test("local decoys and exact HTTPS hosts only", () => {
  assert.equal(decoyDestination("/hunt", ""), "/hunt");
  assert.equal(decoyDestination("https://example.org/foo", ""), null);
  assert.equal(decoyDestination("https://example.org/foo", "example.org"), "https://example.org/foo");
  for (const url of ["javascript:alert(1)", "data:text/plain,x", "http://example.org", "//evil", "/\\evil",
    "https://example.org.evil", "https://example.org@evil", "https://example.org:443", "https://example.org/%zz"]) {
    assert.equal(decoyDestination(url, "example.org"), null);
  }
});

test("failed sends have their own cooldown and quota", () => {
  const now = Date.now();
  const failure = { failed: true, createdAt: new Date(now) };
  assert.equal(resendDelay([failure], now), 10);
  assert.equal(resendDelay([failure], now + 10000), 0);
  assert.equal(resendDelay(Array(5).fill(failure), now), 3600);
  assert.equal(resendDelay([{ ...failure, failed: false }], now), 60);
});

test("missing secret fails closed and tampered or expired claims fail", () => {
  delete process.env.SESSION_SECRET;
  assert.throws(getSessionSecret);
  process.env.SESSION_SECRET = randomUUID();
  const now = Math.floor(Date.now() / 1000);
  const claims = { id: randomUUID(), username: "test", role: "super_admin" as const, team_id: null,
    organization_id: null, iss: "huntbase" as const, aud: "huntbase-web" as const, ver: 1 as const,
    jti: randomUUID(), iat: now, exp: now + 60 };
  const token = encodeSessionToken(claims);
  assert.equal(verifySessionToken(token)?.role, "super_admin");
  assert.equal(verifySessionToken(token + "x"), null);
  assert.equal(verifySessionToken(token, undefined, now + 60), null);
});

test("role cookies coexist, reject swapped claims and clear independently", async () => {
  process.env.DATABASE_URL = "postgres://localhost/test";
  process.env.SESSION_SECRET = randomUUID();
  const { sessionCookies, setSessionCookie, clearSessionCookie, getSession } = await import("./session");
  const response = new NextResponse();
  const now = Math.floor(Date.now() / 1000);
  const claims = { id: randomUUID(), username: "test", role: "super_admin" as const, team_id: null,
    organization_id: null, iss: "huntbase" as const, aud: "huntbase-web" as const, ver: 1 as const,
    jti: randomUUID(), iat: now, exp: now + 60 };
  const admin = encodeSessionToken(claims);
  const player = encodeSessionToken({ ...claims, role: "player", team_id: randomUUID() });
  setSessionCookie(response, admin, "admin");
  setSessionCookie(response, player, "player");
  assert.equal(response.cookies.get(sessionCookies.admin)?.value, admin);
  assert.equal(response.cookies.get(sessionCookies.player)?.httpOnly, true);
  const request = new NextRequest("http://localhost", { headers: {
    cookie: sessionCookies.admin + "=" + player + "; " + sessionCookies.player + "=" + admin,
  } });
  assert.equal(await getSession(request, "admin"), null);
  assert.equal(await getSession(request), null);
  clearSessionCookie(response, "admin");
  assert.equal(response.cookies.get(sessionCookies.player)?.value, player);
  assert.equal(response.cookies.get(sessionCookies.admin)?.value, "");
});

test("all superadmin endpoints deny anonymous access before querying", async () => {
  process.env.DATABASE_URL = "postgres://localhost/test";
  const routes = await Promise.all([import("../../app/api/super-admin/stats/route"),
    import("../../app/api/super-admin/admins/route"), import("../../app/api/super-admin/organizations/route")]);
  for (const route of routes) {
    assert.equal((await route.GET(new NextRequest("http://localhost"))).status, 401);
  }
});

test("proxy skips public routes without loading database configuration", async () => {
  const { config, proxy } = await import("../../proxy");
  assert.deepEqual(config.matcher, ["/admin/:path*", "/super-admin/:path*", "/api/admin/:path*", "/api/super-admin/:path*"]);
  const result = await proxy(new NextRequest("http://localhost/login"));
  assert.equal(result.headers.get("x-middleware-next"), "1");
});

test("production startup requires separate secrets and provider configuration", async () => {
  const { register } = await import("../../instrumentation");
  const env = process.env;
  process.env = { ...env, NODE_ENV: "production", NEXT_RUNTIME: "nodejs" };
  try {
    delete process.env.SESSION_SECRET;
    await assert.rejects(register, /SESSION_SECRET/);
    process.env.SESSION_SECRET = randomUUID();
    process.env.OTP_SECRET = process.env.SESSION_SECRET;
    await assert.rejects(register, /OTP_SECRET/);
    process.env.OTP_SECRET = randomUUID();
    delete process.env.RESEND_API_KEY;
    await assert.rejects(register, /RESEND_API_KEY/);
    process.env.RESEND_API_KEY = randomUUID();
    process.env.EMAIL_FROM = "test@example.invalid";
    await register();
  } finally {
    process.env = env;
  }
});

test("admin routes are scoped by role and trailing allowlist separators are ignored", async () => {
  const {adminReturn,decoyDestination} = await import("./redirects");
  assert.equal(adminReturn(null,"super_admin"),"/super-admin");
  assert.equal(adminReturn("/super-admin/monitor","club_admin"),"/admin/events");
  assert.equal(adminReturn("/admin/theme","super_admin"),"/super-admin/organizations");
  assert.equal(decoyDestination("https://example.org/test","example.org, "),"https://example.org/test");
  assert.equal(decoyDestination("https://example.org/test","example.org, *"),null);
});
