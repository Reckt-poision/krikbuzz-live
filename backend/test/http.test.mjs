import test from "node:test";
import assert from "node:assert/strict";
import { createHttpApp, installErrorHandlers } from "../src/http.mjs";

async function fixture(t) {
    const logs = [];
    const app = createHttpApp({ logger: entry => logs.push(entry) });
    app.post("/echo", (req, res) => res.json(req.body));
    installErrorHandlers(app);
    const server = app.listen(0, "127.0.0.1");
    await new Promise(resolve => server.once("listening", resolve));
    t.after(() => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
    return { base: `http://127.0.0.1:${server.address().port}`, logs };
}

test("public health contract is exactly HTTP 200 with status ok", async t => {
    const { base, logs } = await fixture(t);
    const res = await fetch(`${base}/api/health?token=not-for-logs`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { status: "ok" });
    assert.equal(res.headers.get("x-powered-by"), null);
    assert.equal(logs[0].path, "/api/health");
    assert.ok(!JSON.stringify(logs).includes("not-for-logs"));
});

test("configured origins pass CORS and unknown browser origins are rejected", async t => {
    const { base } = await fixture(t);
    const allowed = await fetch(`${base}/api/health`, { headers: { Origin: "http://localhost:5173" } });
    assert.equal(allowed.status, 200);
    assert.equal(allowed.headers.get("access-control-allow-origin"), "http://localhost:5173");
    const denied = await fetch(`${base}/api/health`, { headers: { Origin: "https://untrusted.example" } });
    assert.equal(denied.status, 403);
    assert.equal((await denied.json()).code, "ORIGIN_DENIED");
});

test("preflight supports API requests", async t => {
    const { base } = await fixture(t);
    const res = await fetch(`${base}/echo`, { method: "OPTIONS", headers: {
        Origin: "http://localhost:5173", "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "authorization,content-type"
    } });
    assert.equal(res.status, 204);
    assert.match(res.headers.get("access-control-allow-headers"), /authorization/);
});

test("invalid JSON, oversized requests and missing routes have stable errors", async t => {
    const { base } = await fixture(t);
    for (const [body, expected, code] of [
        ["{invalid", 400, "INVALID_BODY"],
        [JSON.stringify({ text: "x".repeat(33000) }), 413, "BODY_TOO_LARGE"]
    ]) {
        const res = await fetch(`${base}/echo`, { method: "POST", headers: { "Content-Type": "application/json" }, body });
        assert.equal(res.status, expected);
        assert.equal((await res.json()).code, code);
    }
    const missing = await fetch(`${base}/not-a-route`);
    assert.equal(missing.status, 404);
    assert.equal((await missing.json()).code, "NOT_FOUND");
});
