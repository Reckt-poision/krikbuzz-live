import {fork} from 'node:child_process';
import {createServer as createTcpServer,connect as tcpConnect} from 'node:net';
import {connect as tlsConnect} from 'node:tls';
import {fileURLToPath} from 'node:url';
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import pg from "pg";
import WebSocket from "ws";
import pool from "../src/config/db.mjs";
import { externalTestConfig } from "../src/config/externalTests.mjs";
import { inTransaction, applyMigrations } from "../src/services/migrations.mjs";
import { seedDemo } from "../src/services/seedDemo.mjs";
import { openProducer } from "../src/services/demoProducer.mjs";
import { createRedisBus } from "../src/services/redisBus.mjs";
import { publishOutbox } from "../src/services/outbox.mjs";
import { createRealtimeHub } from "../src/services/realtime.mjs";
import { createDemoRouter } from "../src/routes/matchStateRoutes.mjs";
import { createGemini } from '../src/services/gemini.mjs';
import { runCommentaryJob } from '../src/services/commentary.mjs';
import { commentaryChoices } from '../src/domain/grounding.mjs';
import { createHttpApp, installErrorHandlers } from "../src/http.mjs";

const multiHub=process.argv.includes('--multi-hub');
const children=[],hubAddresses=[];let proxy,accepting=true;const proxyConnections=new Set();
const redisPrefix=`krikbuzz:load:${randomBytes(12).toString('hex')}:`;
const sqlOnly = process.argv.includes("--sql-only");
const withAI=process.argv.includes('--with-ai');
const report = { status: "IN PROGRESS", transport: sqlOnly ? "PostgreSQL reconciliation only" : "Real Redis + PostgreSQL",
    environment: "local isolated schema; not public deployment", clients: 50, newBalls: 100,
    targetIntervalMs: 2000, sameHostClock: true, timestampBasis: "stored occurredAt near commit" };
const clients = [], latencies = [], catchups = [], committedAt = [];
let db, schema, owner, bus, hub, server, failed = false, publisherTimer, publisherJob;
let aiStopping=false,aiTasks=[];const provider=withAI?createGemini():null;

async function until(predicate, message, timeout = 10000) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) { if (await predicate()) return; await delay(10); }
    throw new Error(message);
}
try {
    const { redisUrl,apiKey,model } = externalTestConfig();
    if(multiHub&&(withAI||sqlOnly))throw new Error('MULTI_HUB_REQUIRES_REAL_REDIS');
    if(withAI&&(!apiKey||!model))throw new Error('MISSING_AI_CONFIGURATION');
    if (!sqlOnly && !redisUrl) throw new Error("MISSING_REDIS_TEST_URL");
    if (!sqlOnly) {
        bus = createRedisBus({ url: redisUrl, prefix: redisPrefix });
        await until(() => bus.ready(), "REDIS_UNAVAILABLE");
    }
    schema = `load_test_${randomBytes(12).toString("hex")}`;
    await pool.query(`CREATE SCHEMA ${schema}`);
    db = new pg.Pool({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT) || 5432,
        database: process.env.DB_NAME, user: process.env.DB_USER, password: process.env.DB_PASSWORD,
        options: `-c search_path=${schema}`, max: 12, connectionTimeoutMillis: 5000 });
    await inTransaction(db, applyMigrations);
    await db.query("SELECT setval(pg_get_serial_sequence('matches','id'),$1,false)", [100000 + Math.floor(Math.random() * 100000000)]);
    await inTransaction(db, seedDemo);
    owner = await openProducer(db);
    assert.ok(owner, "PRODUCER_OWNERSHIP_FAILED");
    const app = createHttpApp();
    app.use("/api/matches", createDemoRouter(db)); installErrorHandlers(app);
    server = app.listen(0, "127.0.0.1");
    await new Promise(resolve => server.once("listening", resolve));
    if(!multiHub)hub = createRealtimeHub({ server, db, bus });
    if(multiHub){
        const target=new URL(redisUrl);
        proxy=createTcpServer(socket=>{
            if(!accepting){socket.destroy();return;}
            const options={host:target.hostname,port:Number(target.port)||6379};
            const upstream=target.protocol==='rediss:'?tlsConnect({...options,servername:target.hostname}):tcpConnect(options);
            for(const peer of [socket,upstream]){proxyConnections.add(peer);peer.on('error',()=>{});peer.on('close',()=>{proxyConnections.delete(peer);socket.destroy();upstream.destroy();});}
            socket.pipe(upstream).pipe(socket);
        });proxy.listen(0,'127.0.0.1');await new Promise(resolve=>proxy.once('listening',resolve));
        const proxied=new URL(redisUrl);proxied.protocol='redis:';proxied.hostname='127.0.0.1';proxied.port=String(proxy.address().port);
        async function startHub(index){
            const child=fork(fileURLToPath(new URL('./load-hub.mjs',import.meta.url)),[],{windowsHide:true,stdio:['ignore','ignore','ignore','ipc'],env:{...process.env,PGOPTIONS:`-c search_path=${schema}`,LOAD_SCHEMA:schema,LOAD_REDIS_PREFIX:redisPrefix,REDIS_URL:proxied.href}});
            children[index]=child;
            const result=await new Promise((resolve,reject)=>{child.once('message',resolve);child.once('error',()=>reject(new Error('HUB_START_FAILED')));child.once('exit',()=>reject(new Error('HUB_EXITED_BEFORE_READY')));});
            hubAddresses[index]=`127.0.0.1:${result.port}`;return result.pid;
        }
        report.hubProcessIds=[await startHub(0),await startHub(1)];assert.notEqual(...report.hubProcessIds);report.initialClientsPerHub=[25,25];
        report.startHub=startHub;
        assert.equal(await openProducer(db),null,'A second producer must not acquire ownership');report.singleProducerVerified=true;
    }
    const address = `127.0.0.1:${server.address().port}`;
    function connect(client) {
        const since = client.sequences.at(-1) || 0;
        const socket = new WebSocket(`ws://${multiHub?hubAddresses[client.hubIndex]:address}/ws?matchId=demo&since=${since}`);
        client.socket = socket; client.ready = false; client.intentionalClose = false;
        const started = Date.now();
        socket.on("message", data => {
            try {
                const message = JSON.parse(data);
                if (message.type === "ready") {
                    if (message.lastSeq !== (client.sequences.at(-1) || 0)) client.failed = true;
                    client.ready = true;
                    if (since) catchups.push(Date.now() - started);
                }
                if (message.type === "ball") {
                    if (message.seq !== (client.sequences.at(-1) || 0) + 1) client.failed = true;
                    client.sequences.push(message.seq);
                    if (client.ready) latencies.push(Date.now() - new Date(message.occurredAt).getTime());
                }
            } catch { client.failed = true; }
        });
        socket.on("error", () => { client.failed = true; });
        socket.on("close", () => { if (!client.intentionalClose) client.failed = true; });
    }
    for (let index = 0; index < 50; index++) {
        const client = { sequences: [], ready: false, failed: false, hubIndex:index<25?0:1 };
        clients.push(client); connect(client); await delay(5);
    }
    await until(() => clients.every(client => client.ready) && (!bus || bus.ready()), "SUBSCRIPTION_SETUP_FAILED");
    if(multiHub)await until(async()=>{const statuses=await Promise.all(hubAddresses.map(address=>fetch(`http://${address}/api/realtime`).then(r=>r.json())));return statuses.every(status=>status.redisReady);},'HUB_REDIS_NOT_READY');
    // Match the real deployment: publisher retries independently of the producer.
    // A transient Redis error must not stop committed scoring or SQL recovery.
    if (bus) {
        report.publishedEvents = 0; report.publishRetries = 0;
        publisherTimer = setInterval(() => {
            if (publisherJob) return;
            publisherJob = publishOutbox(db, bus.publish)
                .then(count => { report.publishedEvents += count; })
                .catch(() => { report.publishRetries++; })
                .finally(() => { publisherJob = null; });
        }, 100);
    }
    const start = performance.now();
    if(withAI){
        report.aiRetries=0;
        async function processAI(){while(!aiStopping){try{if(!await runCommentaryJob(db,provider))await delay(100);}catch{report.aiRetries++;await delay(500);}}}
        aiTasks=[processAI(),processAI()];
    }
    for (let seq = 1; seq <= 100; seq++) {
        await delay(Math.max(0, start + (seq - 1) * 2000 - performance.now()));
        const ball = await owner.step();
        assert.equal(ball.seq, seq, "PRODUCER_SEQUENCE_FAILED");
        committedAt.push(new Date(ball.occurredAt).getTime());
        await until(() => clients.every(client => client.intentionalClose || client.sequences.at(-1) === seq), "CONNECTED_CLIENT_MISSING_BALL");
        assert.ok(clients.every(client => !client.failed), "CLIENT_STREAM_FAILED");
        // Ten clients miss three deliveries (~6 seconds), then replay into live.
        if (seq === 25) for (const client of clients.slice(0, multiHub?25:10)) { client.intentionalClose = true; client.ready = false; client.socket.terminate(); }
        if(multiHub&&seq===25)children[0].kill('SIGTERM');
        if(multiHub&&seq===45){accepting=false;for(const socket of proxyConnections)socket.destroy();report.redisInterruption=true;await until(async()=>!(await fetch(`http://${hubAddresses[1]}/api/realtime`).then(r=>r.json())).redisReady,'REDIS_INTERRUPTION_NOT_OBSERVED');report.redisInterruptedAtSeq=seq;}
        if(multiHub&&seq===48){accepting=true;await until(async()=>(await fetch(`http://${hubAddresses[1]}/api/realtime`).then(r=>r.json())).redisReady,'REDIS_RECOVERY_FAILED');report.redisRestoredAtSeq=seq;report.deliveriesDuringRedisInterruption=3;}
        if(multiHub&&seq===60){report.restartedHubProcessId=await report.startHub(0);}
        if(multiHub&&seq===62)for(const client of clients.slice(0,10)){client.intentionalClose=true;client.socket.terminate();}
        if(multiHub&&seq===65){for(const client of clients.slice(0,10)){client.hubIndex=0;connect(client);}await until(()=>clients.every(c=>c.ready&&c.sequences.at(-1)===seq),'RESTARTED_HUB_REPLAY_FAILED');}
        if (seq === 28) {
            for (const client of clients.slice(0, multiHub?25:10)){if(multiHub)client.hubIndex=1;connect(client);}
            await until(() => clients.every(client => client.ready && client.sequences.at(-1) === seq), "RECONNECT_REPLAY_FAILED");
        }
        if (seq % 10 === 0) console.log(JSON.stringify({ event: "load_progress", committed: seq, clients: 50, transport: report.transport }));
    }
    const response = await fetch(`http://${address}/api/matches/demo/balls?since=0`);
    assert.equal(response.status, 200, "REST_REPLAY_FAILED");
    const expected = (await response.json()).balls.map(ball => ball.seq);
    assert.deepEqual(expected, Array.from({ length: 100 }, (_, i) => i + 1), "STORED_SEQUENCE_FAILED");
    for (const client of clients) assert.deepEqual(client.sequences, expected, "CLIENT_SEQUENCE_FAILED");
    const sorted = latencies.toSorted((a, b) => a - b);
    const percentile = value => sorted[Math.ceil(sorted.length * value) - 1];
    const gaps = committedAt.slice(1).map((time, i) => time - committedAt[i]);
    report.latencyMs = { samples: sorted.length, p50: percentile(0.5), p95: percentile(0.95), p99: percentile(0.99), max: sorted.at(-1) };
    report.maxInterBallGapMs = Math.max(...gaps);
    report.reconnectedClients = multiHub ? 25 : 10; report.reconnectionSessions = multiHub ? 35 : 10; report.maxCatchupMs = Math.max(...catchups);
    report.exactClientDeliveries = clients.reduce((sum, client) => sum + client.sequences.length, 0);
    report.hub = hub?.metrics();
    if(multiHub){report.finalHubs=await Promise.all(hubAddresses.map(address=>fetch(`http://${address}/api/realtime`).then(r=>r.json())));assert.ok(report.finalHubs.every(h=>h.notifications>0));report.redisRecovered=true;delete report.startHub;}
    if(withAI){
        await until(async()=>Number((await db.query('SELECT COUNT(*) AS n FROM commentary')).rows[0].n)===100,'AI_COVERAGE_INCOMPLETE',180000);
        const lines=(await db.query('SELECT b.payload,c.text,c.source FROM balls b JOIN commentary c ON c.ball_id=b.id')).rows;
        assert.equal(lines.length,100,'AI_COVERAGE_INCOMPLETE');
        assert.ok(lines.every(row=>row.source==='ai'&&commentaryChoices(row.payload).includes(row.text)),'AI_GROUNDING_FAILED');
        report.aiCommentary=100;report.aiProvider=provider.stats();
    }
    if (bus) await until(async () => {
        const row = (await db.query("SELECT COUNT(*)::int AS n FROM outbox WHERE published_at IS NULL")).rows[0];
        const balls = (await db.query("SELECT COUNT(*)::int AS n FROM outbox WHERE event_type='ball' AND published_at IS NOT NULL")).rows[0];
        report.publishedBalls = balls.n;
        return row.n === 0 && report.publishedBalls === 100;
    }, "OUTBOX_NOT_DRAINED");
    assert.ok(sorted.length >= 4500 && sorted[0] >= 0 && sorted.at(-1) < 1000, "LATENCY_GATE_FAILED");
    assert.ok(report.maxInterBallGapMs <= 3000, "CADENCE_GATE_FAILED");
    report.status = sqlOnly ? "VERIFIED SQL fallback; real Redis gate BLOCKED" : "VERIFIED local real Redis load";
} catch (error) {
    failed = true; report.status = "BLOCKED_OR_FAILED";
    const reason = error.message.split("\n")[0];
    report.reason = /^[A-Z_]+$/.test(reason) ? reason : "REDACTED_LOAD_FAILURE";
    report.failureType = /^[A-Za-z]+Error$/.test(error.name) ? error.name : "Error";
    if (/^[A-Z_]+$/.test(error.code || "")) report.failureCode = error.code;
    process.exitCode = 1;
} finally {
    aiStopping=true;await Promise.all(aiTasks);
    if(withAI&&db){try{
        report.aiCommentary=Number((await db.query('SELECT COUNT(*) AS n FROM commentary')).rows[0].n);
        report.aiProvider=provider.stats();
    }catch{/* Preserve the original setup failure category. */}}
    clearInterval(publisherTimer);
    await publisherJob;
    for (const client of clients) { client.intentionalClose = true; client.socket?.terminate(); }
    await hub?.close();
    if (server) await new Promise(resolve => server.close(resolve));
    for(const child of children)if(child?.exitCode===null&&child.signalCode===null){const exited=new Promise(resolve=>child.once('exit',resolve));child.kill('SIGTERM');await exited;}
    for(const socket of proxyConnections)socket.destroy();if(proxy)await new Promise(resolve=>proxy.close(resolve));
    delete report.startHub;
    await bus?.close(); await owner?.close(); await db?.end();
    if (schema && /^load_test_[a-f0-9]{24}$/.test(schema)) await pool.query(`DROP SCHEMA ${schema} CASCADE`);
    await pool.end();
    report.finishedAt = new Date().toISOString();
    await mkdir(new URL("../load-results/", import.meta.url), { recursive: true });
    await writeFile(new URL(`../load-results/load-${multiHub ? "multi-hub" : withAI ? "ai" : sqlOnly ? "sql" : "redis"}.json`, import.meta.url), JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report));
    if (failed) console.error("Load gate not passed; only redacted results recorded.");
}
