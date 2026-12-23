import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { SignJWT } from "jose";
import { hashPassword, verifyPassword, createTokenService } from "../src/auth/security.mjs";
import { validateCredentials } from "../src/auth/validation.mjs";
import { createAuth } from "../src/auth/auth.mjs";
import { createHttpApp, installErrorHandlers } from "../src/http.mjs";

const secret = randomBytes(48).toString("base64url");
const password = "Test-only password 123!";

class MemoryDB {
    users = new Map();
    attempts = 0;
    async query(sql, values) {
        if (sql.includes("INSERT INTO auth_rate_limits")) return { rows: [{ attempts: ++this.attempts, retry_after: 600 }] };
        if (sql.includes("INSERT INTO users")) {
            if ([...this.users.values()].some(u => u.email === values[1])) throw Object.assign(new Error("duplicate"), { code: "23505" });
            const user = { id: this.users.size + 1, email: values[1], password_hash: values[2], name: values[3], role: "fan" };
            this.users.set(user.id, user);
            return { rows: [user] };
        }
        if (sql.includes("WHERE LOWER(email)")) return { rows: [...this.users.values()].filter(u => u.email === values[0]) };
        if (sql.includes("FROM users WHERE id")) return { rows: [this.users.get(Number(values[0]))].filter(Boolean) };
        throw new Error("Unexpected auth database query");
    }
}

async function fixture(t, options = {}) {
    const db = new MemoryDB();
    const tokens = createTokenService({ secret });
    const auth = createAuth({ db, tokens, ...options });
    const app = createHttpApp();
    app.use("/api/auth", auth.router);
    app.use("/api", auth.guardWrites);
    app.post("/api/matches/demo/simulate", (req, res) => res.json({ admin: req.user.id }));
    app.post("/api/simulator/start", (req, res) => res.json({ allowed: true }));
    installErrorHandlers(app);
    const server = app.listen(0, "127.0.0.1");
    await new Promise(resolve => server.once("listening", resolve));
    t.after(() => new Promise(resolve => server.close(resolve)));
    const base = `http://127.0.0.1:${server.address().port}`;
    async function request(path, { body, token, method = "POST" } = {}) {
        const res = await fetch(`${base}/api${path}`, {
            method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
            ...(body === undefined ? {} : { body: JSON.stringify(body) })
        });
        return { status: res.status, headers: res.headers, body: await res.json() };
    }
    const signup = () => request("/auth/signup", { body: { email: " Fan@Example.com ", password, name: " Test Fan " } });
    return { db, tokens, request, signup };
}

test("credential validation normalizes identity and rejects invalid or privileged fields", () => {
    assert.deepEqual(validateCredentials({ email: " Test@Example.com ", name: " Test Fan ", password }, true), {
        email: "test@example.com", name: "Test Fan", password
    });
    for (const input of [null, [], {}, { email: "bad", name: "Fan", password },
        { email: "a@b.co", name: "Fan", password: "short" },
        { email: "a@b.co", name: "Fan", password, role: "admin" },
        { email: "a@b.co", name: "Fan", password, id: 1 },
        { email: "a@b.co", name: "Fan\nadmin", password }]) {
        assert.equal(validateCredentials(input, true), null);
    }
});

test("password storage uses salted Argon2id and verifies correct credentials", async () => {
    const a = await hashPassword(password);
    const b = await hashPassword(password);
    assert.match(a, /^\$argon2id\$/);
    assert.notEqual(a, b);
    assert.equal(await verifyPassword(a, password), true);
    assert.equal(await verifyPassword(a, "wrong password"), false);
});

test("tokens require signature, expiry, issuer, audience and a valid account subject", async () => {
    const tokens = createTokenService({ secret });
    assert.equal(await tokens.verify(await tokens.issue({ id: 42 })), "42");
    await assert.rejects(() => tokens.verify("invalid-token"));
    const key = new TextEncoder().encode(secret);
    const now = Math.floor(Date.now() / 1000);
    for (const claims of [
        { iss: "wrong-service", aud: "krikbuzz-fans", exp: now + 60 },
        { iss: "krikbuzz-live", aud: "another-app", exp: now + 60 },
        { iss: "krikbuzz-live", aud: "krikbuzz-fans", exp: now - 1 },
        { iss: "krikbuzz-live", aud: "krikbuzz-fans" }
    ]) {
        const token = await new SignJWT({ sub: "42", iat: now, ...claims }).setProtectedHeader({ alg: "HS256" }).sign(key);
        await assert.rejects(() => tokens.verify(token));
    }
    assert.throws(() => createTokenService({ secret: "short" }));
});

test("signup/login returns a fan, normalizes email and never exposes password fields", async t => {
    const { signup, request, db } = await fixture(t);
    const registered = await signup();
    assert.equal(registered.status, 201);
    assert.deepEqual(Object.keys(registered.body.user).sort(), ["email", "id", "name", "role"]);
    assert.equal(registered.body.user.role, "fan");
    assert.equal(registered.body.user.email, "fan@example.com");
    assert.ok(!JSON.stringify(registered.body).includes(password));
    assert.ok(!JSON.stringify(registered.body).includes("password_hash"));
    assert.match(db.users.get(1).password_hash, /^\$argon2id\$/);
    assert.equal(registered.headers.get("cache-control"), "no-store");
    const login = await request("/auth/login", { body: { email: "FAN@EXAMPLE.COM", password } });
    assert.equal(login.status, 200);
    const me = await request("/auth/me", { method: "GET", token: login.body.token });
    assert.deepEqual(me.body.user, registered.body.user);
    assert.equal((await signup()).status, 409);
});

test("public signup rejects role injection and malformed bodies", async t => {
    const { request, db } = await fixture(t);
    for (const body of [{ email: "fan@example.com", name: "Fan", password, role: "admin" }, {}, null, []]) {
        assert.equal((await request("/auth/signup", { body })).status, 422);
    }
    assert.equal(db.users.size, 0);
});

test("wrong credentials share one generic response", async t => {
    const { signup, request } = await fixture(t);
    await signup();
    const wrong = await request("/auth/login", { body: { email: "fan@example.com", password: "not correct" } });
    const unknown = await request("/auth/login", { body: { email: "unknown@example.com", password: "not correct" } });
    assert.equal(wrong.status, 401);
    assert.deepEqual(wrong.body, unknown.body);
});

test("admin mutations reject anonymous/fan users and recheck current database roles", async t => {
    const { signup, request, db } = await fixture(t);
    const token = (await signup()).body.token;
    assert.equal((await request("/matches/demo/simulate")).status, 401);
    assert.equal((await request("/matches/demo/simulate", { token: "invalid-token" })).status, 401);
    assert.equal((await request("/matches/demo/simulate", { token })).status, 403);
    assert.equal((await request("/simulator/start", { token })).status, 403);
    db.users.get(1).role = "admin";
    assert.equal((await request("/matches/demo/simulate", { token })).status, 200);
    db.users.get(1).role = "fan";
    assert.equal((await request("/matches/demo/simulate", { token })).status, 403);
    db.users.delete(1);
    assert.equal((await request("/auth/me", { token, method: "GET" })).status, 401);
});

test("authentication attempts are throttled with Retry-After", async t => {
    const { request } = await fixture(t, { attemptLimit: 2 });
    const body = { email: "unknown@example.com", password };
    assert.equal((await request("/auth/login", { body })).status, 401);
    assert.equal((await request("/auth/login", { body })).status, 401);
    const denied = await request("/auth/login", { body });
    assert.equal(denied.status, 429);
    assert.equal(denied.headers.get("retry-after"), "600");
});
