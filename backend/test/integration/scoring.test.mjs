import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import pg from "pg";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import pool from "../../src/config/db.mjs";
import { inTransaction, applyMigrations } from "../../src/services/migrations.mjs";
import { seedDemo } from "../../src/services/seedDemo.mjs";
import { appendDemoBall, openProducer } from "../../src/services/demoProducer.mjs";
import { calculateMatchResult } from "../../src/services/matchResult.mjs";
import { createDemoRouter } from "../../src/routes/matchStateRoutes.mjs";
import { createHttpApp, installErrorHandlers } from "../../src/http.mjs";

test("durable producer: 1000 balls, ownership, rollback, restart, cycles and HTTP replay", async t => {
    const schema = `scoring_test_${randomBytes(12).toString("hex")}`;
    await pool.query(`CREATE SCHEMA ${schema}`);
    const db = new pg.Pool({
        host: process.env.DB_HOST, port: Number(process.env.DB_PORT) || 5432,
        database: process.env.DB_NAME, user: process.env.DB_USER, password: process.env.DB_PASSWORD,
        options: `-c search_path=${schema}`, max: 5, connectionTimeoutMillis: 5000
    });
    let owner, server, worker;
    async function stopWorker() {
        if (worker && worker.exitCode === null) {
            const exited = once(worker, "exit");
            worker.kill();
            await exited;
        }
        worker = null;
    }
    t.after(async () => {
        if (server) await new Promise(resolve => server.close(resolve));
        await stopWorker();
        if (owner) await owner.close();
        await db.end();
        await pool.query(`DROP SCHEMA ${schema} CASCADE`);
        await pool.end();
    });
    await inTransaction(db, applyMigrations);
    const demo = await inTransaction(db, seedDemo);
    owner = await openProducer(db);
    assert.ok(owner);
    assert.equal(await openProducer(db), null, "a competing producer cannot own the same match");
    const outsider = await db.connect();
    try { await assert.rejects(appendDemoBall(outsider, demo.id), /ownership/); }
    finally { outsider.release(); }

    // A failure late in the transaction must undo delivery, stats, RNG and sequence together.
    await db.query(`ALTER TABLE outbox ADD CONSTRAINT injected_failure CHECK (ball_seq <> 1)`);
    const before = (await db.query("SELECT * FROM matches WHERE id=$1", [demo.id])).rows[0];
    await assert.rejects(owner.step(), /injected_failure/);
    assert.deepEqual((await db.query("SELECT * FROM matches WHERE id=$1", [demo.id])).rows[0], before);
    assert.equal((await db.query("SELECT COUNT(*)::int AS n FROM deliveries")).rows[0].n, 0);
    assert.equal((await db.query("SELECT COUNT(*)::int AS n FROM scorecards")).rows[0].n, 0);
    await db.query("ALTER TABLE outbox DROP CONSTRAINT injected_failure");

    for (let seq = 1; seq <= 1000; seq++) {
        if (seq === 501) {
            const saved = (await db.query("SELECT game_state,last_seq,rng_state FROM matches WHERE id=$1", [demo.id])).rows[0];
            await owner.close(); owner = null;
            owner = await openProducer(db);
            assert.deepEqual((await db.query("SELECT game_state,last_seq,rng_state FROM matches WHERE id=$1", [demo.id])).rows[0], saved);
        }
        const ball = await owner.step();
        assert.equal(ball.seq, seq);
        assert.ok(ball.score.legalBalls <= 30 && ball.score.wickets <= 10);
        assert.equal(ball.matchId, "demo");
    }
    const counts = (await db.query(`SELECT
        (SELECT COUNT(*)::int FROM balls) AS balls,
        (SELECT COUNT(*)::int FROM deliveries) AS deliveries,
        (SELECT COUNT(*)::int FROM outbox WHERE event_type='ball') AS outbox,
        (SELECT COUNT(*)::int FROM ai_jobs WHERE job_type='commentary') AS jobs`)).rows[0];
    assert.deepEqual(counts, { balls: 1000, deliveries: 1000, outbox: 1000, jobs: 1000 });
    const innings = (await db.query("SELECT * FROM innings ORDER BY innings_number")).rows;
    assert.equal((await db.query("SELECT COUNT(*)::int AS n FROM ai_jobs WHERE job_type='innings_summary'")).rows[0].n,innings.filter(i=>i.status==='completed').length);
    const cycles = (await db.query("SELECT * FROM demo_cycles ORDER BY cycle_no")).rows;
    assert.ok(cycles.length > 10);
    for (const cycle of cycles) {
        const first = innings.find(i => i.id === cycle.first_innings);
        const second = innings.find(i => i.id === cycle.second_innings);
        assert.equal(first.status, "completed");
        assert.equal(second.status, "completed");
        assert.equal(second.target, first.total_runs + 1);
        assert.equal(first.batting_team_id, second.bowling_team_id);
        const result = calculateMatchResult({ ...before, max_overs: 5 }, [
            { ...first, innings_number: 1 }, { ...second, innings_number: 2 }
        ]);
        assert.equal(result.available, true);
        assert.equal(result.winner_team_id, cycle.winner_team_id);
        assert.equal(result.message, cycle.result);
    }
    for (const inning of innings) {
        const aggregate = (await db.query(`SELECT COALESCE(SUM(runs_scored+extras),0)::int AS runs,
            COUNT(*) FILTER (WHERE is_wicket)::int AS wickets,
            COUNT(*) FILTER (WHERE extra_type IS DISTINCT FROM 'wide' AND extra_type IS DISTINCT FROM 'no-ball')::int AS legal
            FROM deliveries WHERE innings_id=$1`, [inning.id])).rows[0];
        assert.deepEqual(aggregate, { runs: inning.total_runs, wickets: inning.wickets, legal: inning.legal_balls });
        const batting = (await db.query(`SELECT COALESCE(SUM(runs_scored),0)::int AS runs,
            COALESCE(SUM(balls_faced),0)::int AS balls FROM scorecards WHERE innings_id=$1`, [inning.id])).rows[0];
        assert.equal(batting.balls, inning.legal_balls);
        assert.ok(batting.runs <= inning.total_runs);
    }
    const app = createHttpApp();
    app.use("/api/matches", createDemoRouter(db));
    installErrorHandlers(app);
    server = app.listen(0, "127.0.0.1");
    await new Promise(resolve => server.once("listening", resolve));
    const base = `http://127.0.0.1:${server.address().port}/api/matches`;
    const replay = await (await fetch(`${base}/demo/balls?since=0`)).json();
    assert.deepEqual(replay.balls.map(b => b.seq), Array.from({ length: 1000 }, (_, i) => i + 1));
    const tail = await (await fetch(`${base}/demo/balls?since=998`)).json();
    assert.deepEqual(tail.balls.map(b => b.seq), [999, 1000]);
    assert.deepEqual(await (await fetch(`${base}/demo/balls?since=1000`)).json(), { balls: [] });
    for (const cursor of ["-1", "1.5", "x", "9007199254740992", "1&since=2"]) {
        assert.equal((await fetch(`${base}/demo/balls?since=${cursor}`)).status, 422);
    }
    assert.equal((await fetch(`${base}/missing/balls`)).status, 404);
    const state = await (await fetch(`${base}/demo`)).json();
    assert.equal(state.match.last_seq, 1000);
    assert.equal(state.match.status, "live");
    assert.equal(state.match.winner_team_id, null);
    assert.ok(state.last_result);
    assert.equal(state.producer.healthy, true);
    assert.ok(!("game_state" in state.match) && !("rng_state" in state.match));

    // Run the actual independent process without an HTTP server or browser.
    await new Promise(resolve => server.close(resolve)); server = null;
    await owner.close(); owner = null;
    function startWorker() {
        worker = spawn(process.execPath, [fileURLToPath(new URL("../../src/workers/simulator.mjs", import.meta.url))], {
            windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
            env: { ...process.env, PGOPTIONS: `-c search_path=${schema}`, SIMULATOR_INTERVAL_MS: "2000" }
        });
        let diagnostics = "";
        worker.stdout.on("data", chunk => { diagnostics = (diagnostics + chunk).slice(-2000); });
        worker.stderr.on("data", chunk => { diagnostics = (diagnostics + chunk).slice(-2000); });
        return async expected => {
            const deadline = Date.now() + 12000;
            while (Date.now() < deadline) {
                assert.equal(worker.exitCode, null, diagnostics);
                const row = (await db.query("SELECT last_seq FROM matches WHERE id=$1", [demo.id])).rows[0];
                if (Number(row.last_seq) >= expected) return;
                await delay(100);
            }
            assert.fail(`Worker did not reach sequence ${expected}: ${diagnostics}`);
        };
    }
    let waitForSeq = startWorker();
    await waitForSeq(1004);
    await stopWorker();
    const timing = (await db.query(`SELECT seq, EXTRACT(EPOCH FROM
        (occurred_at - LAG(occurred_at) OVER (ORDER BY seq)))*1000 AS gap
        FROM balls WHERE seq>1000 ORDER BY seq`)).rows;
    assert.ok(timing.length >= 4);
    const gaps = timing.slice(1).map(row => Number(row.gap));
    assert.ok(gaps.every(gap => gap >= 1900 && gap <= 3000), `Observed gaps: ${gaps}`);
    t.diagnostic(`Independent worker inter-delivery gaps (ms): ${gaps.map(Math.round).join(", ")}`);
    const stoppedSeq = Number((await db.query("SELECT last_seq FROM matches WHERE id=$1", [demo.id])).rows[0].last_seq);
    waitForSeq = startWorker();
    await waitForSeq(stoppedSeq + 1);
    await stopWorker();
});
