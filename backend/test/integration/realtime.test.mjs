import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { createServer as createTcpServer, connect as tcpConnect } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import pg from "pg";
import WebSocket from "ws";
import pool from "../../src/config/db.mjs";
import { applyMigrations, inTransaction } from "../../src/services/migrations.mjs";
import { seedDemo } from "../../src/services/seedDemo.mjs";
import { openProducer } from "../../src/services/demoProducer.mjs";
import { createRealtimeHub } from "../../src/services/realtime.mjs";
import { publishOutbox } from "../../src/services/outbox.mjs";
import { createRedisBus } from "../../src/services/redisBus.mjs";
import { connect as tlsConnect } from "node:tls";
import { externalTestConfig } from "../../src/config/externalTests.mjs";

const { redisUrl } = externalTestConfig();

async function until(predicate, message, timeout = 10000) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
        if (await predicate()) return;
        await delay(10);
    }
    assert.fail(message);
}
async function fixture(t, options = {}) {
    const schema = `realtime_test_${randomBytes(12).toString("hex")}`;
    await pool.query(`CREATE SCHEMA ${schema}`);
    const db = new pg.Pool({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT) || 5432,
        database: process.env.DB_NAME, user: process.env.DB_USER, password: process.env.DB_PASSWORD,
        options: `-c search_path=${schema}`, max: 12, connectionTimeoutMillis: 5000 });
    let owner, hub, server;
    const sockets = [];
    t.after(async () => {
        for (const socket of sockets) socket.terminate();
        if (hub) await hub.close();
        if (server) await new Promise(resolve => server.close(resolve));
        if (owner) await owner.close();
        await db.end();
        await pool.query(`DROP SCHEMA ${schema} CASCADE`);
    });
    await inTransaction(db, applyMigrations);
    // Advisory locks live at database level, including across isolated test schemas.
    await db.query("SELECT setval(pg_get_serial_sequence('matches','id'), $1, false)", [100000 + Math.floor(Math.random() * 100000000)]);
    const demo = await inTransaction(db, seedDemo);
    owner = await openProducer(db);
    assert.ok(owner);
    server = createServer((req, res) => { res.end("ok"); });
    hub = createRealtimeHub({ server, db: options.wrapDb?.(db) || db, bus: options.bus,
        allowedOrigins: ["http://allowed.test"], reconcileMs: 500, pageSize: 7, ...options.hubOptions });
    server.listen(0, "127.0.0.1");
    await new Promise(resolve => server.once("listening", resolve));
    const base = `ws://127.0.0.1:${server.address().port}/ws`;
    function connect(query = "matchId=demo&since=0", origin) {
        const ws = new WebSocket(`${base}?${query}`, origin ? { origin } : {});
        sockets.push(ws);
        const client = { ws, balls: [], messages: [], latency: [], ready: false, code: null, error: null };
        ws.on("message", data => {
            const message = JSON.parse(data);
            client.messages.push(message);
            if (message.type === "ball") { client.balls.push(message.seq); client.latency.push(Date.now() - new Date(message.occurredAt).getTime()); }
            if (message.type === "ready") client.ready = true;
        });
        ws.on("error", error => { client.error = error; });
        ws.on("close", code => { client.code = code; });
        return client;
    }
    return { db, demo, hub, connect, step: () => owner.step(),
        async restartHub() {
            await hub.close();
            hub = createRealtimeHub({ server, db, bus: options.bus,
                allowedOrigins: ["http://allowed.test"], reconcileMs: 500, pageSize: 7 });
        }
    };
}

test.after(() => pool.end());

test("50 clients receive ordered replay/live balls; recover notifications, reconnect and isolate slow peers", async t => {
    const listeners = new Map();
    const bus = { subscribe: (id, notify) => listeners.set(id, notify) };
    let pauseReplay = false, entered, release;
    const replayEntered = new Promise(resolve => { entered = resolve; });
    const gate = new Promise(resolve => { release = resolve; });
    const f = await fixture(t, { bus, wrapDb: db => ({ async query(sql, values) {
        if (pauseReplay && sql.includes("SELECT seq,payload FROM balls")) {
            pauseReplay = false;
            entered();
            await gate;
        }
        return db.query(sql, values);
    } }) });
    for (let i = 0; i < 30; i++) await f.step();
    pauseReplay = true;
    const clients = Array.from({ length: 50 }, () => f.connect());
    await replayEntered;
    const notify = async (id, event) => listeners.get(id)?.(event.seq);
    for (let i = 0; i < 3; i++) await f.step();
    // Commit and publish while one connection is between registration and replay.
    await publishOutbox(f.db, notify);
    release();
    await until(() => clients.every(client => client.ready && client.balls.at(-1) === 33), "Replay/live transition stalled");
    for (const client of clients) assert.deepEqual(client.balls, Array.from({ length: 33 }, (_, i) => i + 1));
    assert.equal(listeners.size, 1, "all 50 connections share one match subscription");
    const offline = clients.pop();
    offline.ws.terminate();
    for (let i = 0; i < 4; i++) { await f.step(); await publishOutbox(f.db, notify); }
    const reconnect = f.connect("matchId=demo&since=33");
    await until(() => reconnect.ready && reconnect.balls.at(-1) === 37, "Reconnect did not replay missed balls");
    assert.deepEqual(reconnect.balls, [34, 35, 36, 37]);

    // A failed publish leaves rows pending; a silent pub/sub gap is also recovered
    // even when there is no subsequent Redis notification to reveal it.
    await f.step();
    await assert.rejects(publishOutbox(f.db, async () => { throw new Error("Redis interrupted"); }));
    await until(() => clients.every(client => client.balls.at(-1) === 38), "Database reconciliation lost the tail");
    assert.equal((await f.db.query("SELECT COUNT(*)::int AS n FROM outbox WHERE published_at IS NULL AND event_type='ball'")).rows[0].n, 1);
    await publishOutbox(f.db, notify);
    listeners.get(f.demo.id)(38); listeners.get(f.demo.id)(36); // Duplicate and late notifications.
    await delay(150);
    for (const client of clients) assert.deepEqual(client.balls, Array.from({ length: 38 }, (_, i) => i + 1));
    assert.ok(f.hub.metrics().recoveredBalls > 0);

    const healthy = clients[1];
    const slowClient = clients[0];
    // Force deterministic server-side transport backpressure for one real socket.
    const serverSocket = [...f.hub.wss.clients].find(ws => ws._socket.remotePort === slowClient.ws._socket.localPort);
    Object.defineProperty(serverSocket, "bufferedAmount", { get: () => 2 * 1024 * 1024 });
    await f.step(); await publishOutbox(f.db, notify);
    await until(() => slowClient.code === 1013 && healthy.balls.at(-1) === 39, "Slow peer affected healthy delivery");
    assert.equal(f.hub.metrics().slowDisconnects, 1);
    const liveLatencies = clients.slice(1).flatMap(client => client.latency.slice(33));
    const maximum = Math.max(...liveLatencies);
    assert.ok(maximum < 1000, `Local maximum committed-ball latency was ${maximum} ms`);
    t.diagnostic(`50 local clients, ${33 * 50} replay/race deliveries; maximum sampled live latency ${maximum} ms`);
    for (const query of ["", "matchId=missing", "matchId=demo&since=-1", "matchId=demo&since=1.5",
        "matchId=demo&since=9007199254740992", "matchId=demo&since=9999",
        "matchId=demo&since=1&since=2", "matchId=demo&matchId=demo"]) {
        const invalid = f.connect(query);
        await until(() => invalid.code !== null, `Invalid request did not close: ${query}`);
        assert.equal(invalid.code, 1008);
        assert.deepEqual(invalid.balls, []);
    }
    const denied = f.connect("matchId=demo", "http://untrusted.test");
    await until(() => denied.error !== null, "Untrusted origin was accepted");
    assert.match(denied.error.message, /403/);

    // A separate fixture subscription must never see demo notifications.
    await f.db.query(`INSERT INTO matches(team1_id,team2_id,public_id)
        SELECT team1_id,team2_id,'other' FROM matches WHERE id=$1`, [f.demo.id]);
    const other = f.connect("matchId=other&since=0");
    await until(() => other.ready, "Other match subscription failed");
    await f.restartHub();
    const restarted = f.connect("matchId=demo&since=39");
    const otherRestarted = f.connect("matchId=other&since=0");
    await until(() => restarted.ready && otherRestarted.ready, "Hub restart failed");
    for (let i = 0; i < 10; i++) await f.step();
    const pendingCount = Number((await f.db.query("SELECT COUNT(*) AS n FROM outbox WHERE published_at IS NULL")).rows[0].n);
    const published = [];
    const publish = async (id, event) => { if (event.type === "ball") published.push(event.seq); await notify(id, event); };
    const counts = await Promise.all([publishOutbox(f.db, publish), publishOutbox(f.db, publish)]);
    assert.equal(counts.reduce((a, b) => a + b), pendingCount);
    assert.deepEqual(published, Array.from({ length: 10 }, (_, i) => i + 40));
    await until(() => restarted.balls.at(-1) === 49, "Replay after hub restart failed");
    assert.deepEqual(restarted.balls, Array.from({ length: 10 }, (_, i) => i + 40));
    assert.deepEqual(otherRestarted.balls, []);
});

test("real Redis outbox fan-out and subscriber interruption/recovery", { skip: !redisUrl }, async t => {
    let target;
    try { target = new URL(redisUrl); }
    catch { throw new Error("Invalid Redis test URL (value redacted)"); }
    assert.ok(["redis:", "rediss:"].includes(target.protocol), "Redis test target requires redis:// or rediss://");
    let accepting = true;
    const connections = new Set();
    const proxy = createTcpServer(socket => {
        if (!accepting) { socket.destroy(); return; }
        const options = { host: target.hostname, port: Number(target.port) || 6379 };
        const upstream = target.protocol === "rediss:" ? tlsConnect({ ...options, servername: target.hostname }) : tcpConnect(options);
        connections.add(socket); connections.add(upstream);
        for (const peer of [socket, upstream]) {
            peer.on("error", () => {});
            peer.on("close", () => { connections.delete(peer); socket.destroy(); upstream.destroy(); });
        }
        socket.pipe(upstream).pipe(socket);
    });
    proxy.listen(0, "127.0.0.1");
    await new Promise(resolve => proxy.once("listening", resolve));
    const proxyUrl = new URL(target); proxyUrl.protocol = "redis:";
    proxyUrl.hostname = "127.0.0.1"; proxyUrl.port = String(proxy.address().port);
    const prefix = `krikbuzz:test:${randomBytes(12).toString("hex")}:`;
    const hubBus = createRedisBus({ url: proxyUrl.href, prefix });
    const publisher = createRedisBus({ url: target.href, prefix });
    t.after(async () => {
        await hubBus.close(); await publisher.close();
        for (const socket of connections) socket.destroy();
        await new Promise(resolve => proxy.close(resolve));
    });
    const observedNotifications = [], observedEvents = [];
    const monitoredBus = { subscribe(id, notify) {
        hubBus.subscribe(id, (seq, eventId) => {
            if (seq !== null) observedNotifications.push(seq);
            if (eventId) observedEvents.push(eventId);
            notify(seq, eventId);
        });
    } };
    const f = await fixture(t, { bus: monitoredBus, hubOptions: { reconcileMs: 300 } });
    const client = f.connect();
    await until(() => client.ready && hubBus.ready() && publisher.ready(), "Redis bus not ready");
    await f.step();
    assert.ok(await publishOutbox(f.db, publisher.publish) >= 1);
    await until(() => client.balls.at(-1) === 1 && observedNotifications.includes(1), "Redis notification or ball was not delivered");
    await until(() => observedEvents.length > 0 && client.messages.some(message => message.type === "prediction_window"), "Redis prediction-window event was not delivered");
    accepting = false;
    for (const socket of connections) socket.destroy();
    await until(() => !hubBus.ready(), "Redis subscriber was not interrupted");
    await f.step(); await publishOutbox(f.db, publisher.publish);
    await until(() => client.balls.at(-1) === 2, "Silent Redis gap was not recovered");
    accepting = true;
    await until(() => hubBus.ready(), "Redis subscription did not recover");
    await f.step(); await publishOutbox(f.db, publisher.publish);
    await until(() => client.balls.at(-1) === 3 && observedNotifications.includes(3), "Redis fan-out did not resume");
    assert.deepEqual(client.balls, [1, 2, 3]);
    assert.equal((await f.db.query("SELECT COUNT(*)::int AS n FROM outbox WHERE published_at IS NULL AND event_type='ball'")).rows[0].n, 0);
});


test('application heartbeat wakes reconciliation without accepting writes or an inbound flood',async t=>{
    const f=await fixture(t),client=f.connect();await until(()=>client.ready,'Heartbeat fixture not ready');
    client.ws.send(JSON.stringify({type:'ping'}));await until(()=>client.messages.some(m=>m.type==='pong'),'Application pong missing');
    assert.equal((await f.db.query('SELECT COUNT(*)::int AS n FROM balls')).rows[0].n,0);
    for(let i=0;i<21;i++)client.ws.send(JSON.stringify({type:'ping'}));await until(()=>client.code!==null,'Heartbeat flood not closed');assert.equal(client.code,1008);
    const writer=f.connect();await until(()=>writer.ready,'Read-only fixture not ready');writer.ws.send(JSON.stringify({type:'ping',seq:999}));await until(()=>writer.code!==null,'Write payload not closed');assert.equal(writer.code,1008);
});


test('native and deployed Redis rate limits keep independent identities when database IDs overlap',{skip:!redisUrl},async()=>{
    const previousContainer=process.env.KRIKBUZZ_VERCEL_CONTAINER,previousPrefix=process.env.REDIS_KEY_PREFIX;let native,production;
    try{
        delete process.env.REDIS_KEY_PREFIX;delete process.env.KRIKBUZZ_VERCEL_CONTAINER;native=createRedisBus({url:redisUrl});
        process.env.KRIKBUZZ_VERCEL_CONTAINER='1';production=createRedisBus({url:redisUrl});
        await until(()=>native.ready()&&production.ready(),'Isolated Redis namespaces unavailable');
        const identity=`namespace-test-${randomBytes(16).toString('hex')}`;
        for(let i=0;i<5;i++)assert.equal((await native.takeChatSlot(identity)).allowed,true);
        assert.equal((await native.takeChatSlot(identity)).allowed,false);assert.equal((await production.takeChatSlot(identity)).allowed,true);
    }finally{
        if(previousContainer===undefined)delete process.env.KRIKBUZZ_VERCEL_CONTAINER;else process.env.KRIKBUZZ_VERCEL_CONTAINER=previousContainer;
        if(previousPrefix===undefined)delete process.env.REDIS_KEY_PREFIX;else process.env.REDIS_KEY_PREFIX=previousPrefix;
        await native?.close();await production?.close();
    }
});
