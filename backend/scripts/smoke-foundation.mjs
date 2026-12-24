import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import WebSocket from "ws";

const apiPort = Number(process.env.SMOKE_API_PORT || 15000);
const webPort = Number(process.env.SMOKE_WEB_PORT || 15173);
const apiOrigin = `http://127.0.0.1:${apiPort}`;
const webOrigin = `http://127.0.0.1:${webPort}`;
const root = new URL("../../", import.meta.url);
const children = [];

function start(path, cwd, env, args = []) {
    const child = spawn(process.execPath, [fileURLToPath(new URL(path, root)), ...args], {
        cwd: fileURLToPath(new URL(cwd, root)), env: { ...process.env, ...env },
        stdio: ["ignore", "ignore", "pipe"], windowsHide: true
    });
    child.diagnostics = "";
    child.stderr.on("data", chunk => { child.diagnostics = (child.diagnostics + chunk).slice(-3000); });
    children.push(child);
    return child;
}

async function ready(url, child) {
    for (let attempt = 0; attempt < 80; attempt++) {
        if (child.exitCode !== null) throw new Error(`Smoke server exited with code ${child.exitCode}: ${child.diagnostics}`);
        try {
            const response = await fetch(url, { signal: AbortSignal.timeout(500) });
            if (response.ok) return response;
        } catch { /* Retry during startup. */ }
        await delay(150);
    }
    throw new Error(`Smoke server did not become ready: ${url}`);
}

try {
    // Refuse to attach to existing processes or accidentally test another server.
    for (const port of [apiPort, webPort]) {
        const { createServer } = await import("node:net");
        const probe = createServer();
        probe.listen(port, "127.0.0.1");
        await once(probe, "listening");
        await new Promise(resolve => probe.close(resolve));
    }
    const backend = start("backend/src/server.mjs", "backend/", {
        PORT: String(apiPort), ALLOWED_ORIGINS: webOrigin
    });
    const health = await ready(`${apiOrigin}/api/health`, backend);
    assert.deepEqual(await health.json(), { status: "ok" });
    const frontend = start("frontend/node_modules/vite/bin/vite.js", "frontend/", {
        API_PROXY_TARGET: apiOrigin
    }, ["--host", "127.0.0.1", "--port", String(webPort), "--strictPort", "--bypass-lock"]);
    const proxiedHealth = await ready(`${webOrigin}/api/health`, frontend);
    assert.deepEqual(await proxiedHealth.json(), { status: "ok" });
    const matches = await fetch(`${webOrigin}/api/matches`);
    assert.equal(matches.status, 200);
    assert.ok(Array.isArray(await matches.json()));
    const demo = await fetch(`${webOrigin}/api/matches/demo`);
    assert.equal(demo.status, 200);
    assert.equal((await demo.json()).match.id, "demo");
    const me = await fetch(`${webOrigin}/api/auth/me`);
    assert.equal(me.status, 401);
    for (const path of ["/api/simulator/start", "/api/matches/demo/simulate"]) {
        const denied = await fetch(`${webOrigin}${path}`, {
            method: "POST", headers: { "Content-Type": "application/json" }, body: "{}"
        });
        assert.equal(denied.status, 401);
    }
    const page = await fetch(webOrigin);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /Krikbuzz Live/);
    const socket = new WebSocket(`ws://127.0.0.1:${webPort}/ws?matchId=demo&since=0`, { origin: webOrigin });
    try {
        // Subscribe before the handshake completes: open and ready may be
        // decoded in the same network read on a fast/empty CI fixture.
        await new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error("WebSocket replay did not become ready")), 5000);
            socket.once('error',()=>{clearTimeout(timer);reject(new Error('WebSocket connection failed'));});
            socket.on("message", data => {
                if (JSON.parse(data).type === "ready") { clearTimeout(timer); resolve(); }
            });
            socket.once("close", () => { clearTimeout(timer); reject(new Error("WebSocket closed before ready")); });
        });
    }
    finally { socket.terminate(); }
    console.log("Native smoke passed: API health, DB-backed matches/demo, anonymous mutation denial, frontend and proxied WebSocket. Simulator was not started.");
} catch (error) {
    console.error("Foundation smoke failed:", error.message);
    process.exitCode = 1;
} finally {
    await Promise.all(children.map(async child => {
        if (child.exitCode === null) {
            const exited = once(child, "exit");
            child.kill();
            await exited;
        }
    }));
}
