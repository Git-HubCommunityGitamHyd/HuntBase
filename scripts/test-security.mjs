// Run with node --env-file=.env.local --import tsx scripts/test-security.mjs
// This standalone process binds every handler to a single rollback-only transaction.
import assert from "node:assert/strict";
import { randomUUID as id } from "node:crypto";
import { sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import * as dbModule from "../src/db/index.ts";
const { db } = dbModule.default ?? dbModule;
import * as organizationsModule from "../src/db/schema/index.ts";
const { organizations, events, teams, teamMembers, hostUsers, clues, teamClueOrder } = organizationsModule.default ?? organizationsModule;
import * as hashPasswordModule from "../src/lib/auth/password.ts";
const { hashPassword } = hashPasswordModule.default ?? hashPasswordModule;
import * as readTeamModule from "../src/app/api/teams/[id]/route.ts";
const { GET: readTeam } = readTeamModule.default ?? readTeamModule;
const rollback = new Error("rollback");
const report = console.log;
let code;
async function call(path, body, cookie = "", status = 200, method = body ? "POST" : "GET", params = {}) {
    const request = new NextRequest("http://localhost/api/" + path, {
        method, body: JSON.stringify(body), headers: { cookie, "content-type": "application/json" },
    });
    const loaded = await import("../src/app/api/" + path.split("?")[0] + "/route.ts");
    const route = loaded.default ?? loaded;
    const response = await route[method](request, {params:Promise.resolve(params)});
    assert.equal(response.status, status, path.split("?")[0]);
    return { data: await response.json(), cookie: response.headers.get("set-cookie")?.split(";")[0] };
}
async function verify(tx) {
    if (process.env.HUNTBASE_LOCAL_TEST === "1") {
        const url = new URL(process.env.DATABASE_URL);
        assert.equal(url.hostname, "127.0.0.1");
        assert.equal(url.pathname, "/review2");
        const [local] = (await tx.execute(sql.raw("select current_database() db, host(inet_server_addr()) host"))).rows;
        assert.deepEqual(local, {db:"review2",host:"127.0.0.1"});
    } else {
        const [target] = (await tx.execute(sql.raw("select current_setting('neon.project_id') project, current_setting('neon.branch_id') branch, current_database() db"))).rows;
        assert.deepEqual(target, { project: "icy-salad-88036237", branch: "br-plain-cloud-a766q7cy", db: "neondb" });
    }
    process.env.NODE_ENV = "development";
    process.env.OTP_SECRET = id();
    process.env.GITAM_EMAIL_DOMAIN = "student.gitam.edu";
    process.env.PUBLIC_LEADERBOARDS = "";
    process.env.DECOY_HTTPS_HOSTS = "";
    delete process.env.RESEND_API_KEY;
    console.log = message => {
        if (String(message).startsWith("[DEV ONLY]"))
            code = message.slice(-6);
    };
    console.error = () => { };
    db.$client.query = tx.session.client.query.bind(tx.session.client);
    db.transaction = callback => tx.transaction(callback);
    const insert = async (table, values) => (await tx.insert(table).values(values).returning())[0];
    const password = id();
    const passwordHash = await hashPassword(password);
    const q = statement => tx.execute(sql.raw(statement));
    const org = await insert(organizations, { name: 'Fixture', slug: id() }), other = await insert(organizations, { name: 'Other', slug: id() });
    let admin, root;
    for (const role of ['super_admin', 'club_admin']) {
        const username = 'a' + id().slice(0, 7);
        await insert(hostUsers, { organizationId: role === 'club_admin' ? org.id : null, username, email: id() + '@example.invalid', fullName: 'Fixture', passwordHash, role, isActive: true });
        admin = (await call('auth/admin-login', { username, password })).cookie;
        assert(admin);
        if (role === 'super_admin')
            root = admin;
        assert.equal((await call('auth/me', undefined, admin)).data.admin.role, role);
        await call('super-admin/stats', undefined, admin, role === 'club_admin' ? 403 : 200);
    }
    const draft = { name:id(), start_time:new Date().toISOString(), end_time:new Date(Date.now()+7200000).toISOString() };
    await call("admin/events",draft,root,400);
    await call("admin/events",{...draft, organization_id:other.id},admin,403);
    const event = (await call("admin/events",{...draft,organization_id:org.id},root)).data.data;
    const fields = {event_id:event.id,team_name:"Test",min_players:1,max_players:1};
    await call("admin/teams",{...fields,min_players:2},admin,400);
    const source = (await call("admin/teams",fields,admin)).data.data;
    const destination = (await call("admin/teams",{...fields,team_name:"Other"},admin)).data.data;
    const registration = (team,status)=>call("admin/teams",{id:team.id,registration_status:status},admin,200,"PUT");
    await registration(source,"open");
    await registration(destination,"closed");
    const fixture = (await call("auth/register",{team_id:source.id,player_name:"Test",username:"p"+id().slice(0,7),password})).data.data;
    const batch = {event_id:event.id,count:2};
    await call('admin/teams/generate',{...batch,count:101},admin,400);
    await call('admin/teams/generate',batch,'',401);
    await call('admin/teams',{...fields,team_name:'Team 2'},admin);
    const generated = (await call('admin/teams/generate',batch,admin)).data;
    assert.deepEqual(Object.keys(generated).sort(),['count','message','success']);
    assert.equal(generated.count,2);
    const all = (await call("admin/teams?event_id="+event.id,undefined,admin)).data.data;
    const empty = all.filter(t=>['Team 1','Team 3'].includes(t.team_name));
    assert.equal(empty.length,2);
    for(const t of empty) {
        assert.equal(t.registration_status,'pending');
        assert.deepEqual((await call('admin/players?team_id='+t.id,undefined,admin)).data.data,[]);
    }
    assert.equal((await call('admin/players?team_id='+source.id,undefined,admin)).data.data[0].id,fixture.id);
    await registration(empty[0],'open');
    await call("auth/register",{team_id:empty[0].id,player_name:"Registered",username:"p"+id().slice(0,7),password});
    const move = (target,status)=>call("admin/players/[id]/move",{new_team_id:target.id},admin,status,"PUT",{id:fixture.id});
    await move(destination,409);
    await registration(destination,"open");
    await move(destination,200);
    const roster = async ()=>(await call("admin/teams?event_id="+event.id,undefined,admin)).data.data;
    assert.equal((await roster()).find(t=>t.id===source.id).registration_status,"open");
    await call("admin/players/[id]",undefined,admin,200,"DELETE",{id:fixture.id});
    assert.equal((await roster()).find(t=>t.id===destination.id).registration_status,"open");
    const createEvent = organizationId => insert(events, { organizationId, name: 'Fixture', startTime: new Date(Date.now() - 60000), endTime: new Date(Date.now() + 3600000), huntStartedAt: new Date(Date.now() - 20000), huntStatus: 'active', isActive: true, hintDelayMinutes: 0, huntDurationMinutes: 45 });
    const eventId = (await createEvent(org.id)).id, otherId = (await createEvent(other.id)).id;
    const team = async (organizationId, eventId) => await insert(teams, { organizationId, eventId, teamName: id(), registrationStatus: 'open', score: 0, currentStep: 0 });
    const one = await team(org.id, eventId), two = await team(org.id, eventId), three = await team(other.id, otherId);
    const username = 'p' + id().slice(0, 7), member = await insert(teamMembers, { teamId: one.id, playerName: 'Fixture', username, passwordHash });
    await call("admin/players/[id]/move",{new_team_id:destination.id},admin,403,"PUT",{id:member.id});
    await call("admin/players/[id]/move",{new_team_id:three.id},root,403,"PUT",{id:member.id});
    const login = async () => (await call('auth/login', { username, password })).cookie;
    const player = await login(), second = await login();
    await call('super-admin/stats', undefined, player, 401);
    await call('super-admin/stats', undefined, root + 'x', 401);
    await call('super-admin/stats', undefined, '', 401);
    await call('auth/player', undefined, admin, 401);
    await call('auth/me', undefined, player, 401);
    const both = admin + '; ' + player;
    await call('auth/player', undefined, both);
    await call('auth/me', undefined, both);
    const teamRead = async (t, c, status) => {
        const r = await readTeam(new NextRequest('http://localhost', { headers: { cookie: c } }), { params: Promise.resolve({ id: t.id }) });
        assert.equal(r.status, status);
    };
    await teamRead(one, '', 401);
    await teamRead(one, player, 200);
    await teamRead(two, player, 403);
    await teamRead(three, player, 403);
    await teamRead(three, admin, 403);
    await teamRead(three, root, 200);
    await call('progress?team_id=' + three.id, undefined, player, 403);
    await call('progress?team_id=' + two.id, undefined, player, 403);
    for (const path of ["events","teams","players","players/export","clues","qr/fake","qr/token","monitor","theme"]) {
        await call("admin/"+path,undefined,player,401);
    }
    for (const path of ["admins","organizations","stats"]) await call("super-admin/"+path,undefined,admin,403);
    const foreign = {event_id:otherId};
    for (const path of ["qr/generate","events/start-hunt","events/stop-hunt","events/pause-hunt","teams/generate","teams","clues","clues/reorder"]) {
        await call("admin/"+path,{...foreign,action:"pause",count:1,team_name:"Test",clue_ids:[],step_number:1,clue_text:"Test"},admin,403);
    }
    await call("admin/monitor?event_id="+otherId,undefined,admin,403);
    await call("admin/players/export?event_id="+otherId,undefined,admin,403);
    await call("admin/teams/score",{team_id:three.id,adjustment:5},admin,403);
    await call("admin/teams",{id:three.id,is_disqualified:true},admin,403,"PUT");
    await call("admin/teams/generate",{event_id:eventId,count:1},admin,409);
    const board = 'hunt/leaderboard?event_id=' + eventId;
    await call(board, undefined, '', 403);
    await call(board, undefined, player);
    await call('hunt/leaderboard?event_id=' + otherId, undefined, admin, 403);
    const current = await insert(clues, { eventId, stepNumber: 1, clueText: "Current" });
    const future = await insert(clues, { eventId, stepNumber: 2, clueText: "Future", hintText: "Hidden" });
    for (const state of ["active","paused","completed"]) {
        await q("update events set hunt_status='"+state+"' where id='"+eventId+"'");
        await call("admin/clues",{event_id:eventId,step_number:3,clue_text:"Test"},admin,409);
        await call("admin/clues",{id:current.id,clue_text:"Changed"},admin,409,"PUT");
        await call("admin/clues?id="+current.id,undefined,admin,409,"DELETE");
        await call("admin/clues/reorder",{event_id:eventId,clue_ids:[future.id,current.id]},admin,409);
    }
    await q("update events set hunt_status='active' where id='"+eventId+"'");
    const snapshot = async () => (await call("hunt/current-clue", {}, player)).data;
    assert.equal((await snapshot()).state, "unassigned");
    await insert(teamClueOrder, { teamId: one.id, clueId: current.id, stepIndex: 0 });
    const order = await insert(teamClueOrder, { teamId: one.id, clueId: future.id, stepIndex: 1 });
    assert.equal((await snapshot()).clue.has_hint, false);
    await call("hints/view", { clue_id: current.id }, player, 404);
    await call("hints/view", { clue_id: future.id }, player, 404);
    await call("hints/start-clue", { clue_order_id: order.id }, player, 404);
    const progress = (await call("progress", undefined, player)).data;
    assert.equal(progress.totalClues, 2);
    assert.equal(progress.clues[1].hint_text, null);
    assert.equal(progress.clues[1].clue_text, "Locked Checkpoint");
    process.env.PUBLIC_LEADERBOARDS = org.id + ':' + eventId;
    await q("update events set hunt_status='completed' where id='" + eventId + "'");
    const stopped = await snapshot();
    assert.equal(stopped.state, "stopped");
    assert.ok(!stopped.clue);
    const pub = (await call(board)).data;
    assert.deepEqual(Object.keys(pub), ['leaderboard']);
    assert.equal(pub.leaderboard.length, 2);
    assert.deepEqual(Object.keys(pub.leaderboard[0]).sort(), ['rank', 'score', 'team_name']);
    await call(board + '&organization_id=' + other.id, undefined, '', 403);
    await q("update team_members set team_id='" + two.id + "' where id='" + member.id + "'");
    assert.equal((await call('auth/player', undefined, player)).data.team.id, two.id);
    await teamRead(one, player, 403);
    await call('admin/qr/fake', { event_id: eventId, label: 'Decoy', redirect_url: 'javascript:alert(1)' }, admin, 409);
    await call('admin/qr/fake', { event_id: event.id, label: 'Decoy', redirect_url: 'javascript:alert(1)' }, admin, 400);
    await call('admin/qr/fake', { event_id: eventId, label: 'Decoy', redirect_url: '/hunt' }, admin, 409);
    await call('admin/qr/fake', { event_id: otherId, label: 'Decoy', redirect_url: '/hunt' }, admin, 403);
    const another = await insert(teamMembers, { teamId: three.id, playerName: "Other", username: "other" + id().slice(0, 8), passwordHash });
    const unrelated = (await call("auth/login", { username: another.username, password })).cookie;
    await call("admin/players/reset-password", { player_id: another.id, new_password: id() }, admin, 403);
    const email = username + '@student.gitam.edu';
    await call('auth/verify/send', { email }, player);
    await q("update email_verifications set expires_at=now()-interval '1 second' where team_member_id='" + member.id + "'");
    await call("auth/verify/confirm", { code }, player, 400);
    await q("update email_verifications set created_at=now()-interval '2 minutes' where team_member_id='" + member.id + "'");
    await call("auth/verify/send", { email }, player);
    const wrong = code === "111111" ? "222222" : "111111";
    for (let attempt = 0; attempt < 5; attempt++) await call("auth/verify/confirm", { code: wrong }, player, 400);
    await call("auth/verify/confirm", { code }, player, 400);
    await q("update email_verifications set created_at=now()-interval '2 minutes' where team_member_id='" + member.id + "'");
    await call("auth/verify/send", { email }, player);
    await call('auth/verify/send', { email }, player, 429);
    await q("update email_verifications set created_at=now()-interval '2 minutes' where team_member_id='" + member.id + "'");
    process.env.RESEND_API_KEY = id();
    process.env.EMAIL_FROM = 'test@example.invalid';
    global.fetch = async () => new Response(null, { status: 503 });
    await call('auth/verify/send', { email }, player, 502);
    await call('auth/verify/send', { email }, player, 429);
    await call('auth/verify/confirm', { code }, player);
    await call('auth/verify/confirm', { code }, player, 400);
    const reset = { player_id: member.id, new_password: id() };
    await call('admin/players/reset-password', reset, admin);
    await call('auth/player', undefined, player, 401);
    await call('auth/player', undefined, second, 401);
    await call('super-admin/stats', undefined, player, 401);
    await call('auth/me', undefined, admin);
    await call('auth/login', { username, password }, '', 401);
    await call("auth/player", undefined, unrelated);
    await q("update sessions set expires_at=now()-interval '1 second' where team_member_id='" + another.id + "'");
    await call("auth/player", undefined, unrelated, 401);
    await call('super-admin/stats', undefined, admin, 403);
    await call('super-admin/stats', undefined, root);
    await call('auth/logout?role=admin', {}, root);
    await call('super-admin/stats', undefined, root, 401);
    throw rollback;
}
db.transaction(verify).catch(error => {
    if (error === rollback)
        return report("Security regression checks passed. Fixtures rolled back.");
    report("Security regression failed", error.code, error.stack?.split("\n").filter(line => line.includes("test-security.mjs")));
    process.exitCode = 1;
}).finally(() => db.$client.end());
