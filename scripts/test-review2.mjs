// Run after next build with node --import tsx. Requires an isolated local PostgreSQL
// cluster with CREATEDB access and Playwright available on NODE_PATH.
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { once } from "node:events";
import pg from "pg";
import sharp from "sharp";
import JSZip from "jszip";
import { NextRequest } from "next/server";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";

const require = createRequire(import.meta.url);
const { chromium, webkit } = require("playwright");
const url = new URL(process.env.DATABASE_URL);
assert.equal(url.hostname, "127.0.0.1");
assert.equal(url.pathname, "/review2");
assert.equal(url.search, "");
const control = new pg.Client({ connectionString: url.href });
await control.connect();
const name = "hb_test_" + randomUUID().replaceAll("-", "");
await control.query("CREATE DATABASE " + name);
url.pathname = "/" + name;
Object.assign(process.env, {
  DATABASE_URL: url.href,
  DATABASE_URL_DIRECT: url.href,
  SESSION_SECRET: randomUUID(),
  OTP_SECRET: randomUUID(),
  APP_ORIGIN: "https://review.invalid",
  RESEND_API_KEY: "fixture",
  EMAIL_FROM: "fixture@example.invalid",
});
const pool = new pg.Pool({ connectionString: url.href });
const q = async (sql, args) => (await pool.query(sql, args)).rows;
const base = "http://127.0.0.1:3182";
let server,
  root,
  db,
  checks = 0;
const password = randomUUID();
async function call(path, body, status = 200, cookie = root, method = body ? "POST" : "GET") {
  const form = body instanceof FormData;
  const response = await fetch(base + "/api/" + path, {
    method,
    headers: { cookie: cookie ?? "", ...(form ? {} : { "Content-Type": "application/json" }) },
    body: form || typeof body === "string" ? body : JSON.stringify(body),
  });
  assert.ok(
    [status].flat().includes(response.status),
    method + " " + path + " returned " + response.status + " expected " + status,
  );
  checks++;
  const data = response.headers.get("content-type")?.includes("application/json") ? await response.json() : {};
  return { ...data, status: response.status, cookie: response.headers.get("set-cookie")?.split(";")[0], response };
}
async function withBrowser(engine, fn) {
  const browser = await engine.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.setDefaultTimeout(10000);
    await fn(page);
  } finally {
    await browser.close();
  }
}
async function signIn(page, cookie) {
  const [name, value] = cookie.split("=");
  await page.context().addCookies([{ name, value, url: base, httpOnly: true }]);
}
try {
  // Exercise legacy differences in a separate schema. Never write a migration ledger manually.
  const legacy = await pool.connect();
  try {
    await legacy.query("BEGIN");
    await legacy.query("CREATE SCHEMA legacy");
    await legacy.query("SET LOCAL search_path=legacy");
    const journal = JSON.parse(await readFile("migrations/meta/_journal.json", "utf8"));
    const scripts = await Promise.all(
      journal.entries.map(({ tag }) => readFile("migrations/" + tag + ".sql", "utf8")),
    );
    for (const sql of scripts.slice(0, 4)) await legacy.query(sql.replaceAll('"public".', '"legacy".'));
    await legacy.query(`ALTER TABLE teams DROP CONSTRAINT teams_registration_status_check,
      ALTER COLUMN registration_status TYPE varchar(32), ALTER COLUMN registration_status SET DEFAULT 'pending',
      ADD COLUMN username varchar(256), ADD COLUMN password_hash varchar(256), ADD COLUMN is_admin boolean NOT NULL DEFAULT false;
      ALTER TABLE theme_configs RENAME CONSTRAINT theme_configs_preset_check TO preset_id_check;
      INSERT INTO organizations(name,slug) VALUES ('Legacy','legacy');
      INSERT INTO theme_configs(organization_id,preset_id) SELECT id,'neon-kahoot' FROM organizations;
      INSERT INTO events(organization_id,name,start_time,end_time) SELECT id,'Legacy',now(),now()+interval '1 day' FROM organizations;
      INSERT INTO teams(event_id,organization_id,team_name,registration_status) SELECT id,organization_id,'Legacy','open' FROM events;`);
    await legacy.query(scripts[4]);
    assert.equal(
      (await legacy.query("select registration_status from teams")).rows[0].registration_status,
      "pending",
    );
    assert.equal((await legacy.query("select preset_id from theme_configs")).rows[0].preset_id, "neon-pulse");
    console.log("Legacy default and preset upgrade passed");
  } finally {
    await legacy.query("ROLLBACK");
    legacy.release();
  }
  await migrate(drizzle(pool), { migrationsFolder: "migrations" });
  assert.equal((await q("select * from drizzle.__drizzle_migrations")).length, 5);
  db = require("../src/db/index.ts").db;
  const { hashPassword } = require("../src/lib/auth/password.ts");
  const hash = await hashPassword(password);
  const [actor] = await q(
    "insert into host_users(full_name,email,username,password_hash,role) values('Root','root@example.invalid','root',$1,'super_admin') returning id",
    [hash],
  );
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "3182"], {
    stdio: ["ignore", "pipe", "ignore"],
  });
  await new Promise((resolve, reject) => {
    server.stdout.on("data", (chunk) => {
      if (String(chunk).includes("Ready")) resolve();
    });
    server.once("exit", () => reject(Error("Next startup failed")));
    setTimeout(() => reject(Error("Next startup timeout")), 20000).unref();
  });
  root = (await call("auth/admin-login", { username: "ROOT", password })).cookie;
  assert.ok(root);
  const orgPath = "super-admin/organizations",
    admins = "super-admin/admins";
  const org = (await call(orgPath, { name: "Club", slug: "club" })).data;
  const other = (await call(orgPath, { name: "Other", slug: "other" })).data;
  await call(orgPath, { name: "Duplicate", slug: "CLUB" }, 409);
  await call(orgPath, { ...org, name: "Campus" }, 200, root, "PUT");
  await call(orgPath, { ...org, slug: "other" }, 409, root, "PUT");
  await call(
    admins,
    { id: actor.id, role: "super_admin", isActive: false, username: "root", fullName: "Root" },
    409,
    root,
    "PUT",
  );

  // Intercept only the outbound provider call in the in-process setup handlers.
  const manage = require("../src/app/api/super-admin/admins/route.ts");
  const setup = require("../src/app/api/auth/admin-setup/route.ts");
  const post = async (route, body, status = 200) => {
    const res = await route.POST(
      new NextRequest(base, { method: "POST", headers: { cookie: root }, body: JSON.stringify(body) }),
    );
    assert.equal(res.status, status);
    assert.doesNotMatch(await res.text(), /token|password|admin-setup#/i);
    checks++;
  };
  const account = {
    email: "club@example.invalid",
    username: "club",
    fullName: "Club Admin",
    role: "club_admin",
    organizationId: org.id,
  };
  const original = global.fetch;
  const links = [];
  try {
    process.env.RESEND_API_KEY = "fixture";
    global.fetch = async (url, opts) => {
      assert.equal(url, "https://api.resend.com/emails");
      links.push(JSON.parse(opts.body).text.split("#")[1]);
      return new Response("{}");
    };
    await post(manage, { ...account, organizationId: null }, 400);
    await post(manage, account);
    const [user] = await q("select id,is_active from host_users where username='club'");
    account.id = user.id;
    assert.equal(user.is_active, false);
    await post(manage, { resend: true, id: user.id });
    assert.equal(links.length, 2);
    const [row] = await q(
      "select token_hash,expires_at-created_at <= interval '30 minutes 1 second' as bounded from password_reset_tokens where used_at is null",
    );
    assert.ok(row.bounded && row.token_hash !== links[1] && row.token_hash.length === 64);
    await post(setup, { token: links[0], password }, 400);
    await q("update password_reset_tokens set expires_at=now()-interval '1 minute' where used_at is null");
    await post(setup, { token: links[1], password }, 400);
    await post(manage, { resend: true, id: user.id });
    await callWithLocalCancel();
    async function callWithLocalCancel() {
      const cancelled = await manage.PUT(
        new NextRequest(base, {
          method: "PUT",
          headers: { cookie: root },
          body: JSON.stringify({ id: user.id, cancel: true }),
        }),
      );
      assert.equal(cancelled.status, 200);
    }
    await post(setup, { token: links[2], password }, 400);
    await post(manage, { resend: true, id: user.id });
    await post(manage, { resend: true, id: user.id }, 429);
    await post(setup, { token: links[3], password });
    await post(setup, { token: links[3], password }, 400);
    await post(setup, { token: links[1], password }, 400);
  } finally {
    global.fetch = original;
    process.env.RESEND_API_KEY = "";
  }
  await q("alter table host_users drop constraint club_admin_org");
  await q("update host_users set organization_id=null where username='club'");
  assert.ok(!(await call("auth/admin-login", { username: "club", password }, 403)).cookie);
  await q("update host_users set organization_id=$1 where username='club'", [org.id]);
  await q(
    "alter table host_users add constraint club_admin_org check(role <> 'club_admin' or organization_id is not null)",
  );
  const club = (await call("auth/admin-login", { username: "Club", password })).cookie;
  await call(admins, account, 403, club);
  const { presets } = require("../src/lib/theme.ts");
  await call("admin/theme", presets["neon-pulse"].theme, 200, club, "PUT");
  assert.equal((await call("admin/theme", undefined, 200, club)).theme.preset_id, "neon-pulse");
  await call("admin/upload-asset", { organization_id: other.id, asset_type: "banner" }, 403, club, "DELETE");
  const another = (
    await call(
      "admin/events",
      {
        name: "Other",
        start_time: new Date().toISOString(),
        end_time: new Date(Date.now() + 3600000).toISOString(),
      },
      200,
      club,
    )
  ).data;
  const draft = {
    name: "Journey",
    organization_id: org.id,
    start_time: new Date(Date.now() - 120000).toISOString(),
    end_time: new Date(Date.now() + 7200000).toISOString(),
    default_min_players: 1,
    default_max_players: 3,
  };
  const event = (await call("admin/events", draft)).data;
  const e = { event_id: event.id };
  await call("admin/events", { id: another.id, name: "jOURNEY" }, 409, club, "PUT");
  await call("admin/events", { ...draft, name: "JOURNEY" }, 409);
  const foreign = (await call("admin/events", { ...draft, organization_id: other.id })).data;
  for (const route of ["teams", "players", "clues", "monitor"]) {
    await call("admin/" + route + "?event_id=" + foreign.id, undefined, 403, club);
    await call("admin/" + route + "?event_id=invalid", undefined, 400, club);
  }
  await call(admins, { ...account, isActive: true, organizationId: other.id }, 200, root, "PUT");
  await call("auth/me", undefined, 401, club);
  await call(admins, { ...account, isActive: false }, 200, root, "PUT");
  await call("auth/admin-login", { username: "club", password }, 403);
  await call(admins, { ...account, isActive: true }, 200, root, "PUT");
  const transferred = (await call("auth/admin-login", { username: "club", password })).cookie;
  await call(admins, { ...account, role: "super_admin", isActive: true }, 200, root, "PUT");
  await call("auth/me", undefined, 401, transferred);
  await call(admins, { ...account, isActive: true }, 200, root, "PUT");
  for (const route of ["auth/login", "auth/admin-login"]) {
    const results = await Promise.all(
      Array.from({ length: 10 }, () => call(route, { username: "unknown", password }, [401, 429])),
    );
    assert.equal(results.filter((r) => r.status === 429).length, 2);
  }
  await withBrowser(chromium, async (page) => {
    await signIn(page, root);
    await page.setViewportSize({ width: 1280, height: 850 });
    await page.goto(base + "/admin-login");
    await page.waitForURL(base + "/super-admin");
    await page.goto(base + "/super-admin/admins");
    await page.getByText("Email setup link").waitFor();
    await page.goto(base + "/admin/theme");
    await page.waitForURL(base + "/super-admin/organizations");
    await page.getByText("Edit organization").first().waitFor();
    await page.goto(base + "/admin/events");
    await page.getByRole("button", { name: /New Event/ }).click();
    await page.getByText("Minimum players").waitFor();
    await page.getByText("Maximum players").waitFor();
    await page.keyboard.press("Escape");
    for (const [path, trigger, placeholder, submit] of [
      ["teams", /Create Team/, /Google Forms/, "Create Team"],
      ["clues", /Add Clue/, /Enter riddle/, "Add Clue"],
    ]) {
      await page.route("**/api/admin/" + path, (r) =>
        r.request().method() === "POST"
          ? r.fulfill({ status: 409, json: { success: false, message: "Fixture conflict" } })
          : r.continue(),
      );
      await page.goto(base + "/admin/" + path);
      const open = page.getByRole("button", { name: trigger });
      await open.click();
      const dialog = page.getByRole("dialog");
      await dialog.getByPlaceholder(placeholder).fill("Fixture");
      await dialog.getByRole("button", { name: submit, exact: true }).click();
      await dialog.getByText("Fixture conflict").waitFor();
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      await open.click();
      await dialog.waitFor();
      assert.equal(await dialog.getByText("Fixture conflict").count(), 0);
    }
    await page.route("**/api/auth/me", (r) => r.abort());
    await page.goto(base + "/admin/teams");
    await page
      .getByText(/Unable to verify session/)
      .first()
      .waitFor();
    assert.equal(page.url(), base + "/admin/teams");
  });
  console.log("Management, setup, tenant and login checks passed");
  const image = await sharp({ create: { width: 4, height: 4, channels: 3, background: "red" } })
    .png()
    .toBuffer();
  async function upload() {
    const body = new FormData();
    body.set("organization_id", org.id);
    body.set("asset_type", "logo");
    body.set("file", new Blob([image], { type: "image/png" }), "test.png");
    return (await call("admin/upload-asset", body)).publicUrl;
  }
  const [historic] = await q(
    "insert into organization_assets(organization_id,asset_type,content_type,data) values($1,'logo','image/webp',$2) returning id",
    [org.id, image],
  );
  await q("update organizations set logo_url=$1 where id=$2", ["/api/assets/" + historic.id, org.id]);
  const old = await upload(),
    latest = await upload();
  assert.equal((await fetch(base + old)).status, 404);
  const asset = await fetch(base + latest);
  assert.equal(asset.status, 200);
  assert.match(asset.headers.get("cache-control"), /public, no-cache, must-revalidate/);
  assert.match((await call("auth/me")).response.headers.get("cache-control"), /no-store/);
  assert.equal((await q("select id from organization_assets where managed")).length, 1);
  await call("admin/upload-asset", { organization_id: org.id, asset_type: "logo" }, 200, root, "DELETE");
  assert.equal((await q("select id from organization_assets where managed")).length, 0);
  assert.equal((await q("select id from organization_assets where id=$1", [historic.id])).length, 1);
  console.log("Asset replacement, removal and production cache checks passed");
  const long = "W".repeat(41);
  const team = (await call("admin/teams", { ...e, team_name: long, min_players: 1, max_players: 3 })).data;
  assert.equal(team.registration_status, "pending");
  await call("admin/teams/generate", { ...e, count: 2 });
  const roster = (await call("admin/teams?event_id=" + event.id)).data;
  assert.ok(roster.length === 3 && roster.every((t) => t.registration_status === "pending"));
  await call("auth/register", "{", 400);
  await call("auth/register", { team_id: "bad" }, 400);
  await call("admin/players/bad", undefined, 400, root, "DELETE");
  await call("admin/qr/token?clue_id=bad", undefined, 400);
  await call("admin/clues/reorder", { event_id: event.id, clue_ids: ["invalid"] }, 400);
  await call("admin/events/start-hunt", { event_id: "bad" }, 400);
  await call("admin/teams", { id: team.id, team_name: "x".repeat(101) }, 400, root, "PUT");
  const registration = (t, status) =>
    call("admin/teams", { id: t.id, registration_status: status }, 200, root, "PUT");
  await registration(team, "open");
  await registration(team, "closed");
  assert.equal((await q("select is_active from events where id=$1", [event.id]))[0].is_active, false);
  for (const t of roster) await registration(t, "open");
  assert.equal((await call("teams/available")).data[0].organization_name, "Campus");
  for (const engine of [chromium, webkit])
    await withBrowser(engine, async (page) => {
      let count = 0;
      await page.route("**/api/teams/available", (r) => (++count === 1 ? r.abort() : r.continue()));
      await page.goto(base + "/register");
      await page.getByText("Retry", { exact: true }).waitFor();
      if (engine === webkit) await page.evaluate(() => window.dispatchEvent(new Event("online")));
      else await page.getByText("Retry", { exact: true }).click();
      await page.getByRole("combobox").first().click();
      await page.getByRole("option").first().waitFor();
      assert.equal(count, 2);
    });
  await withBrowser(chromium, async (page) => {
    const choices = (await call("teams/available")).data.slice(0, 2);
    const logos = choices.map(() => "/api/assets/" + randomUUID());
    choices.forEach((t, i) => {
      t.branding.logo = logos[i];
      t.team_name = "Choice" + i;
    });
    await page.route("**/api/teams/available", (r) => r.fulfill({ json: { success: true, data: choices } }));
    let first = true;
    await page.route("**/api/assets/*", (r) => {
      if (first) {
        first = false;
        return r.abort();
      }
      return r.fulfill({ body: image, contentType: "image/png" });
    });
    await page.goto(base + "/register");
    for (const i of [0, 1, 0]) {
      await page.getByRole("combobox").first().click();
      const failed = first ? page.waitForEvent("requestfailed", (r) => r.url().endsWith(logos[0])) : null;
      await page.getByRole("option", { name: new RegExp("Choice" + i) }).click();
      if (failed) {
        await failed;
        await page.getByAltText("Organization logo").waitFor({ state: "hidden" });
      } else {
        await page.waitForFunction(
          (src) => Array.from(document.images).some((img) => img.src.endsWith(src) && img.naturalWidth > 0),
          logos[i],
        );
      }
    }
  });
  const register = async (t, username) =>
    (await call("auth/register", { team_id: t.id, username, player_name: "=Test", password })).data;
  const race = await register(team, "moving");
  await Promise.all([
    call("admin/players/" + race.id + "/move", { new_team_id: roster[1].id }, [200, 404, 409], root, "PUT"),
    call("admin/players/" + race.id, undefined, [200, 404, 409], root, "DELETE"),
  ]);
  await call("admin/players/" + race.id, undefined, [200, 404], root, "DELETE");
  const temp = await register(team, "temporary");
  const deletes = await Promise.all(
    [1, 2].map(() => call("admin/players/" + temp.id, undefined, [200, 404, 409], root, "DELETE")),
  );
  assert.equal(deletes.filter((r) => r.status === 200).length, 1);
  const clue = (await call("admin/clues", { ...e, step_number: 1, clue_text: "Checkpoint" })).data;
  for (const update of [{}, { clue_text: " " }])
    await call("admin/clues", { id: clue.id, ...update }, 400, root, "PUT");
  const start = "admin/events/start-hunt";
  assert.match((await call(start, e, 409)).message, /QR/);
  for (const label of ["Trap 1", "Trap_1"]) await call("admin/qr/fake", { ...e, label, redirect_url: "/hunt" });
  const exports = await Promise.all([1, 2, 3].map(() => call("admin/qr/generate", e)));
  for (const result of exports) {
    const zip = await JSZip.loadAsync(Buffer.from(result.zipBase64, "base64"));
    assert.equal(zip.file(/\.png$/).length, 3);
    assert.equal(result.fakeCount, 2);
  }
  assert.equal((await q("select id from qr_codes where not is_fake")).length, 1);
  const saved = async () => call("admin/qr/token?clue_id=" + clue.id);
  const initial = await saved();
  assert.equal(initial.origin, "https://review.invalid");
  await call("admin/qr/generate", e);
  assert.ok(initial.token === (await saved()).token);
  const rotate = { clue_id: clue.id, confirm: true };
  await call("admin/qr/token", { clue_id: clue.id }, 400);
  await call("admin/qr/token", rotate);
  const { token } = await saved();
  assert.ok(token !== initial.token);
  assert.match((await call(start, e, 409)).message, /membership/);
  assert.equal((await q("select * from team_clue_order")).length, 0);
  for (const [i, t] of roster.entries()) await register(t, "player" + i);
  await q("update team_members set is_verified=true,gitam_email=username||'@example.invalid'");
  const csv = await call("admin/players/export?event_id=" + event.id);
  assert.match(await csv.response.text(), /"'=Test"/);
  await Promise.all([call(start, e), call("admin/qr/generate", e)]);
  await call("admin/qr/token", rotate, 409);
  await call("admin/teams/generate", { ...e, count: 1 }, 409);
  await call("auth/register", { team_id: team.id, player_name: "Later", username: "late", password }, 409);
  await call("admin/qr/fake", { ...e, label: "Late", redirect_url: "/hunt" }, 409);
  const login = async (i) => (await call("auth/login", { username: "player" + i, password })).cookie;
  const unfinished = await login(2);
  const fake = (await call("admin/qr/fake?event_id=" + event.id)).data[0];
  await call("scan", { token: initial.token }, 400, unfinished);
  await call("scan", { token: fake.qr_token }, 200, unfinished);
  await call("admin/qr/fake?id=" + fake.id, undefined, 409, root, "DELETE");
  assert.equal((await q("select id from fake_qr_scans")).length, 1);
  console.log("Registration, concurrency, QR and ZIP checks passed");
  for (const [i, engine] of [chromium, webkit].entries())
    await withBrowser(engine, async (page) => {
      const cookie = await login(i);
      await signIn(page, cookie);
      let scans = 0;
      await page.route("**/api/scan", (r) => (++scans === 1 ? r.abort() : r.continue()));
      await page.goto(base + "/scan");
      await page.getByText(/Enter code manually/).click();
      const input = page.getByPlaceholder(/QR_/);
      const button = page.getByRole("button", { name: "Verify", exact: true });
      await input.fill(token);
      await button.click();
      await page.getByText(/Network error processing/).waitFor();
      assert.ok((await button.isDisabled()) && (await input.inputValue()) === token);
      const reply = page.waitForResponse((r) => r.url() === base + "/api/scan");
      await button.click();
      assert.equal((await (await reply).json()).newScore, 10);
      assert.equal(scans, 2);
      await call("scan", { token }, 400, cookie);
      await q("update teams set team_name=$1 where id=$2", [long + i, roster[i].id]);
      await page.goto(base + "/progress");
      await page.getByText(long + i, { exact: true }).waitFor();
      for (const [width, height] of [
        [320, 568],
        [360, 800],
        [390, 844],
        [412, 915],
        [844, 390],
        [768, 1024],
      ]) {
        await page.setViewportSize({ width, height });
        assert.ok(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          engine.name() + " " + width,
        );
        for (const text of [long + i, "10 pts", "1 / 1 clues"]) {
          const box = await page.getByText(text, { exact: true }).boundingBox();
          assert.ok(box && box.x >= 0 && box.x + box.width <= width + 1);
        }
      }
      console.log(engine.name(), "manual retry and six recap sizes passed");
    });
  assert.equal((await q("select * from scans")).length, 2);
  await withBrowser(chromium, async (page) => {
    await signIn(page, root);
    const monitor = page.waitForResponse((r) => r.url().includes("/api/admin/monitor?event_id="));
    await page.goto(base + "/super-admin/monitor");
    assert.equal((await monitor).status(), 200);
    await page
      .getByText(long + 0, { exact: true })
      .first()
      .waitFor();
  });
  await call("admin/events/pause-hunt", { ...e, action: "pause" });
  await q("update events set end_time=now()-interval '1 second' where id=$1", [event.id]);
  await call("admin/events/pause-hunt", { ...e, action: "resume" }, 409);
  assert.equal((await call("admin/monitor?event_id=" + event.id)).clock.state, "stopped");
  assert.equal((await call("admin/events")).data.find((row) => row.id === event.id).expired, true);
  await call("admin/events/stop-hunt", e);
  const historical = await login(2);
  assert.equal((await call("progress", undefined, 200, historical)).state, "stopped");
  await call("progress?team_id=bad", undefined, 400, historical);
  await call("hints/view", { clue_id: "bad" }, 400, historical);
  await call("scan", { token }, 403, historical);
  await call("hints/view", { clue_id: clue.id }, 403, historical);
  // Replay team creation on a second event with the development-only nullable columns and varchar default.
  await q(`alter table teams alter column registration_status type varchar(32),
    add column username varchar(256), add column password_hash varchar(256), add column is_admin boolean not null default false`);
  await call("admin/teams", { event_id: another.id, team_name: "Legacy" });
  await call("admin/teams/generate", { event_id: another.id, count: 2 });
  const legacyTeams = (await call("admin/teams?event_id=" + another.id)).data;
  assert.ok(legacyTeams.length === 3 && legacyTeams.every((t) => t.registration_status === "pending"));
  console.log("Review 2 checks passed", checks, "HTTP/handler assertions");
} finally {
  if (server && server.exitCode === null) {
    const stopped = once(server, "exit");
    server.kill();
    await stopped;
  }
  await db?.$client.end();
  await pool.end();
  await control.query("DROP DATABASE " + name + " WITH (FORCE)");
  assert.equal((await control.query("select 1 from pg_database where datname=$1", [name])).rowCount, 0);
  await control.end();
  console.log("Isolated fixture database removed");
}
