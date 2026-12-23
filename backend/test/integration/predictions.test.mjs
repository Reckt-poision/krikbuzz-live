import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import pg from "pg";
import WebSocket from "ws";
import pool from "../../src/config/db.mjs";
import { inTransaction, applyMigrations } from "../../src/services/migrations.mjs";
import { seedDemo } from "../../src/services/seedDemo.mjs";
import { openProducer } from "../../src/services/demoProducer.mjs";
import { createTokenService } from "../../src/auth/security.mjs";
import { createAuth } from "../../src/auth/auth.mjs";
import { createHttpApp, installErrorHandlers } from "../../src/http.mjs";
import { createPredictionRouter } from "../../src/routes/predictionRoutes.mjs";
import { createDemoRouter } from "../../src/routes/matchStateRoutes.mjs";
import { createRealtimeHub } from "../../src/services/realtime.mjs";
import { settleOver } from "../../src/services/predictions.mjs";
import { predictionPoints, runsBucket } from "../../src/domain/predictions.mjs";
import { generateDelivery } from "../../src/domain/scoring.mjs";

test("prediction API, races, extras, idempotent settlement, voids and live leaderboard", async t => {
    const schema = `prediction_test_${randomBytes(12).toString("hex")}`;
    await pool.query(`CREATE SCHEMA ${schema}`);
    const db = new pg.Pool({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT) || 5432,
        database: process.env.DB_NAME, user: process.env.DB_USER, password: process.env.DB_PASSWORD,
        options: `-c search_path=${schema}`, max: 12 });
    let owner, server, hub, socket;
    t.after(async () => {
        socket?.terminate(); await hub?.close();
        if (server) await new Promise(resolve => server.close(resolve));
        await owner?.close(); await db.end();
        await pool.query(`DROP SCHEMA ${schema} CASCADE`); await pool.end();
    });
    await inTransaction(db, applyMigrations);
    await db.query("SELECT setval(pg_get_serial_sequence('matches','id'),$1,false)", [200000000 + Math.floor(Math.random()*100000000)]);
    const demo = await inTransaction(db, seedDemo);
    owner = await openProducer(db); assert.ok(owner);
    const tokens = createTokenService({ secret: randomBytes(48).toString("hex") });
    const auth = createAuth({ db, tokens });
    const app = createHttpApp();
    app.use("/api/matches", createPredictionRouter(db, auth));
    app.use("/api", auth.guardWrites); app.use("/api/matches", createDemoRouter(db));
    installErrorHandlers(app);
    server = app.listen(0, "127.0.0.1"); await new Promise(resolve => server.once("listening", resolve));
    hub = createRealtimeHub({ server, db, reconcileMs: 25 });
    const base = `http://127.0.0.1:${server.address().port}/api/matches`;
    const users = [];
    for (let i=0; i<4; i++) {
        const row = (await db.query("INSERT INTO users(username,email,name,password_hash,role) VALUES ($1,$2,$1,'not-a-login-hash',$3) RETURNING id,role",
            [`Fan ${i}`, `prediction${i}@example.test`, i===3 ? "admin" : "fan"])).rows[0];
        users.push({ ...row, token: await tokens.issue(row) });
    }
    async function request(path, body, token) {
        const response = await fetch(`${base}${path}`, { method: body === undefined ? "GET" : "POST",
            headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
            ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
        return { status: response.status, body: await response.json() };
    }
    const input = { innings: 1, over: 1, bucket: "0-5" };
    assert.equal((await request("/demo/predictions", input)).status, 401);
    assert.equal((await request("/demo/predictions", input, "invalid.token")).status, 401);
    assert.equal((await request("/demo/predictions", input, users[3].token)).status, 403);
    assert.equal((await request("/missing/predictions", input, users[0].token)).status, 404);
    assert.equal((await request("/demo/predictions", { ...input, bucket: "bad" }, users[0].token)).status, 422);
    assert.equal((await request("/demo/simulate", {}, users[0].token)).status, 403);
    const race = await Promise.all(Array.from({length:8}, () => request("/demo/predictions", input, users[0].token)));
    assert.equal(race.filter(r=>r.status===201).length, 1);
    assert.equal(race.filter(r=>r.status===409).length, 7);
    for (let i=1;i<3;i++) assert.equal((await request("/demo/predictions", { ...input, bucket: i===1 ? "6-10" : "11+" }, users[i].token)).status, 201);
    // Find a deterministic simulation seed for a wide first attempt.
    let wideSeed = 0;
    while (generateDelivery(wideSeed, { seq:0, freeHit:false }).input.extraType !== "wide") wideSeed++;
    await db.query("UPDATE matches SET rng_state=$2 WHERE id=$1", [demo.id,wideSeed]);
    const first = await owner.step(); assert.equal(first.extraType, "wide");
    assert.equal(first.score.legalBalls, 0);
    assert.equal((await request("/demo/predictions", input, users[0].token)).status, 409);
    const state = await request("/demo"); assert.equal(state.body.match.prediction_window.over, 2);
    for (const user of users.slice(0,3)) assert.equal((await request("/demo/predictions", { ...input, over: 2 }, user.token)).status, 201);
    const messages=[];
    socket = new WebSocket(`ws://127.0.0.1:${server.address().port}/ws?matchId=demo&since=1`);
    socket.on("message", data=>messages.push(JSON.parse(data))); socket.on("error",()=>{});
    async function until(predicate) { for(let i=0;i<300;i++){if(predicate())return;await delay(10);} assert.fail("Expected realtime event"); }
    await until(()=>messages.some(m=>m.type==='ready'));
    let ball=first, rollbackChecked=false;
    while(!ball.overComplete) {
        const saved=(await db.query('SELECT game_state,rng_state,last_event_id FROM matches WHERE id=$1',[demo.id])).rows[0];
        const candidate=generateDelivery(saved.rng_state,saved.game_state).input;
        if(saved.game_state.legalBalls===5 && !['wide','no-ball'].includes(candidate.extraType)) {
            const beforePoints=(await db.query('SELECT id,status,points FROM predictions ORDER BY id')).rows;
            await db.query(`ALTER TABLE outbox ADD CONSTRAINT reject_settlement_ball CHECK(event_type<>'ball' OR ball_seq<>${candidate.seq})`);
            await assert.rejects(owner.step(),/reject_settlement_ball/);
            assert.deepEqual((await db.query('SELECT id,status,points FROM predictions ORDER BY id')).rows,beforePoints);
            assert.deepEqual((await db.query('SELECT game_state,rng_state,last_event_id FROM matches WHERE id=$1',[demo.id])).rows[0],saved);
            await db.query('ALTER TABLE outbox DROP CONSTRAINT reject_settlement_ball');
            rollbackChecked=true;
        }
        ball=await owner.step();
    }
    assert.equal(rollbackChecked,true);
    await until(()=>messages.some(m=>m.type==='leaderboard'));
    const over = (await db.query("SELECT * FROM prediction_overs WHERE match_id=$1 AND innings=1 AND over_no=1", [demo.id])).rows[0];
    const actual = (await db.query("SELECT SUM(runs_scored+extras)::int AS runs FROM deliveries WHERE innings_id=$1 AND over_number=1", [first.inningsId])).rows[0].runs;
    assert.equal(over.actual_runs, actual); assert.equal(over.final_bucket, runsBucket(actual));
    const predictions = (await db.query("SELECT * FROM predictions WHERE match_id=$1 AND over_no=1 ORDER BY user_id", [demo.id])).rows;
    for(const prediction of predictions) assert.equal(prediction.points, predictionPoints(prediction.bucket, over.final_bucket));
    const before = await request("/demo/leaderboard");
    assert.equal(before.body.entries.length,3);
    const repeated = await Promise.all([inTransaction(db, client=>settleOver(client,demo.id,1,1)), inTransaction(db, client=>settleOver(client,demo.id,1,1))]);
    assert.deepEqual(repeated,[false,false]);
    assert.deepEqual((await request("/demo/leaderboard")).body,before.body);
    assert.equal((await request("/demo/predictions/me", undefined, users[0].token)).body.predictions.length,2);
    assert.equal(JSON.stringify(before.body).includes("email"),false);
    const entry = messages.find(m=>m.type==='leaderboard'); assert.equal('seq' in entry,false);
    assert.ok(messages.filter(m=>m.type==='ball').every(m=>m.seq<=ball.seq));
    // Race a next-over submit with the first attempt: either submit-before-lock or 409.
    await db.query("DELETE FROM predictions WHERE match_id=$1 AND user_id=$2 AND over_no=2", [demo.id,users[2].id]);
    const [submission] = await Promise.all([request("/demo/predictions", { ...input, over:2 },users[2].token),owner.step()]);
    assert.ok([201,409].includes(submission.status));
    assert.equal((await request("/demo/predictions", { ...input, over:2 },users[2].token)).status,409);
    // End this innings midway through over 2; both current and future predictions void.
    await request("/demo/predictions", { ...input, over:3 },users[0].token);
    const saved=(await db.query("SELECT game_state FROM matches WHERE id=$1",[demo.id])).rows[0].game_state;
    const { applyPredictionDelivery }=await import('../../src/services/predictions.mjs');
    await inTransaction(db, async client=>{
        await client.query("SELECT id FROM matches WHERE id=$1 FOR UPDATE",[demo.id]);
        await applyPredictionDelivery(client,{id:demo.id},saved,{...saved,finished:true,seq:saved.seq+1},
            {batterRuns:0,extras:0},2,false);
    });
    const voided=(await db.query("SELECT status,points FROM predictions WHERE match_id=$1 AND over_no>1",[demo.id])).rows;
    assert.ok(voided.length>=3); assert.ok(voided.every(p=>p.status==='void'&&p.points===null));
});
