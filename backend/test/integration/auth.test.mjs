import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import pg from "pg";
import pool from "../../src/config/db.mjs";
import { applyMigrations, inTransaction } from "../../src/services/migrations.mjs";
import { seedDemo } from "../../src/services/seedDemo.mjs";
import { createTokenService } from "../../src/auth/security.mjs";
import { createAuth } from "../../src/auth/auth.mjs";
import { createDemoRouter } from "../../src/routes/matchStateRoutes.mjs";
import { createHttpApp, installErrorHandlers } from "../../src/http.mjs";

test("PostgreSQL migrations, seeding, auth races, roles and shared throttling", async t => {
    // A unique test namespace keeps integration traffic out of public match/account data.
    const schema = `auth_test_${randomBytes(12).toString("hex")}`;
    await pool.query(`CREATE SCHEMA ${schema}`);
    const db = new pg.Pool({
        host: process.env.DB_HOST, port: Number(process.env.DB_PORT) || 5432,
        database: process.env.DB_NAME, user: process.env.DB_USER, password: process.env.DB_PASSWORD,
        options: `-c search_path=${schema}`, max: 8, connectionTimeoutMillis: 5000
    });
    let server;
    t.after(async () => {
        if (server) await new Promise(resolve => server.close(resolve));
        await db.end();
        await pool.query(`DROP SCHEMA ${schema} CASCADE`);
        await pool.end();
    });
    assert.equal((await inTransaction(db, applyMigrations)).length, 12);
    assert.deepEqual(await inTransaction(db, applyMigrations), []);
    const demo = await inTransaction(db, seedDemo);
    const repeat = await inTransaction(db, seedDemo);
    assert.equal(demo.created, true);
    assert.equal(repeat.created, false);
    assert.equal(repeat.id, demo.id);
    const counts = await db.query(`SELECT
        (SELECT COUNT(*)::int FROM teams) AS teams,
        (SELECT COUNT(*)::int FROM players) AS players,
        (SELECT COUNT(*)::int FROM innings) AS innings`);
    assert.deepEqual(counts.rows[0], { teams: 2, players: 22, innings: 1 });

    const tokens = createTokenService({ secret: randomBytes(48).toString("base64url") });
    const auth = createAuth({ db, tokens });
    const app = createHttpApp();
    app.use("/api/auth", auth.router);
    app.use("/api", auth.guardWrites);
    app.use("/api/matches", createDemoRouter(db));
    installErrorHandlers(app);
    server = app.listen(0, "127.0.0.1");
    await new Promise(resolve => server.once("listening", resolve));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    async function request(path, body, token, method = "POST") {
        const response = await fetch(`${base}${path}`, { method,
            headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
            ...(body === undefined ? {} : { body: JSON.stringify(body) })
        });
        return { status: response.status, headers: response.headers, body: await response.json() };
    }
    const demoState = await request("/matches/demo", undefined, undefined, "GET");
    assert.equal(demoState.status, 200);
    assert.equal(demoState.body.match.id, "demo");
    assert.equal(demoState.body.match.team1_name, "Delhi Capitals");
    assert.equal(demoState.body.match.team2_name, "Rajasthan Royals");
    assert.equal(demoState.body.match.max_overs, 5);
    assert.equal(demoState.body.innings.length, 1);

    const input = { email: " Fan@Example.test ", name: "Test Fan", password: "Integration password 123!" };
    const concurrent = await Promise.all([request("/auth/signup", input), request("/auth/signup", input)]);
    assert.deepEqual(concurrent.map(r => r.status).sort(), [201, 409]);
    const registered = concurrent.find(r => r.status === 201).body;
    assert.equal(registered.user.role, "fan");
    assert.equal(registered.user.email, "fan@example.test");
    const stored = await db.query("SELECT id,password_hash FROM users");
    assert.equal(stored.rows.length, 1);
    assert.match(stored.rows[0].password_hash, /^\$argon2id\$/);
    assert.ok(!JSON.stringify(registered).includes("password_hash"));
    const login = await request("/auth/login", { email: "FAN@EXAMPLE.TEST", password: input.password });
    assert.equal(login.status, 200);
    const token = login.body.token;
    assert.equal((await request("/matches/demo/simulate")).status, 401);
    assert.equal((await request("/matches/demo/simulate", {}, token)).status, 403);
    await db.query("UPDATE users SET role='admin' WHERE id=$1", [stored.rows[0].id]);
    const admin = await request("/matches/demo/simulate", {}, token);
    assert.equal(admin.status, 202);
    assert.equal(admin.body.simulation.available, true);
    assert.equal((await request("/matches/unknown/simulate", {}, token)).status, 404);
    await db.query("UPDATE users SET role='fan' WHERE id=$1", [stored.rows[0].id]);
    assert.equal((await request("/matches/demo/simulate", {}, token)).status, 403);

    const adminPassword = "Isolated operator test password!";
    const cli = await promisify(execFile)(process.execPath, [fileURLToPath(new URL("../../scripts/create-admin.mjs", import.meta.url))], {
        windowsHide: true,
        env: { ...process.env, PGOPTIONS: `-c search_path=${schema}`,
            ADMIN_EMAIL: "operator@example.test", ADMIN_NAME: "Test Operator", ADMIN_PASSWORD: adminPassword }
    });
    assert.ok(!cli.stdout.includes(adminPassword));
    assert.ok(!cli.stderr.includes(adminPassword));
    const operator = await request("/auth/login", { email: "operator@example.test", password: adminPassword });
    assert.equal(operator.status, 200);
    assert.equal(operator.body.user.role, "admin");
    assert.equal((await request("/matches/demo/simulate", {}, operator.body.token)).status, 202);

    // Independent callers share the same PostgreSQL counter; exactly 20 attempts pass.
    await db.query("TRUNCATE auth_rate_limits");
    const attempts = await Promise.all(Array.from({ length: 24 }, () => request("/auth/login", {})));
    assert.equal(attempts.filter(r => r.status === 422).length, 20);
    assert.equal(attempts.filter(r => r.status === 429).length, 4);
    assert.ok(attempts.filter(r => r.status === 429).every(r => Number(r.headers.get("retry-after")) > 0));
    await db.query("UPDATE auth_rate_limits SET window_start = clock_timestamp() - INTERVAL '11 minutes'");
    assert.equal((await request("/auth/login", {})).status, 422);
});
