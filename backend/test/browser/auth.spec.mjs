import { test, expect } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import pg from "pg";
import pool from "../../src/config/db.mjs";
import { inTransaction, applyMigrations } from "../../src/services/migrations.mjs";
import { seedDemo } from "../../src/services/seedDemo.mjs";
import { openProducer } from "../../src/services/demoProducer.mjs";

let schema, db;
const children = [];
const apiPort = 16500, webPort = 16573;
const origin = `http://127.0.0.1:${webPort}`;
test.beforeAll(async () => {
    schema = `browser_test_${randomBytes(12).toString("hex")}`;
    await pool.query(`CREATE SCHEMA ${schema}`);
    db = new pg.Pool({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT) || 5432,
        database: process.env.DB_NAME, user: process.env.DB_USER, password: process.env.DB_PASSWORD,
        options: `-c search_path=${schema}`, max: 5 });
    await inTransaction(db, applyMigrations);
    await inTransaction(db, seedDemo);
    function start(path, args, extraEnv) {
        const child = spawn(process.execPath, [fileURLToPath(new URL(path, import.meta.url)), ...args], {
            windowsHide: true, stdio: "ignore", env: { ...process.env,
                PGOPTIONS: `-c search_path=${schema}`, JWT_SECRET: randomBytes(48).toString("base64url"), ...extraEnv }
        });
        children.push(child);
        return child;
    }
    // Refuse to attach to an unrelated existing server on these fixture ports.
    for (const port of [apiPort, webPort]) {
        const { createServer } = await import("node:net");
        const probe = createServer(); probe.listen(port, "127.0.0.1");
        await once(probe, "listening"); await new Promise(resolve => probe.close(resolve));
    }
    start("../../src/server.mjs", [], { PORT: String(apiPort), ALLOWED_ORIGINS: origin });
    start("../../../frontend/node_modules/vite/bin/vite.js", ["--host", "127.0.0.1", "--port", String(webPort),
        "--strictPort", "--bypass-lock", "--config", fileURLToPath(new URL("../../../frontend/vite.config.js", import.meta.url)),
        fileURLToPath(new URL("../../../frontend/", import.meta.url))], { API_PROXY_TARGET: `http://127.0.0.1:${apiPort}` });
    for (const url of [`http://127.0.0.1:${apiPort}/api/health`, origin]) {
        let ready = false;
        for (let i = 0; i < 100; i++) {
            try { if ((await fetch(url)).ok) { ready = true; break; } } catch { /* Starting. */ }
            await delay(100);
        }
        expect(ready, `Fixture did not start: ${url}`).toBe(true);
    }
});
test.afterAll(async () => {
    for (const child of children) {
        if (child.exitCode === null) { const ended = once(child, "exit"); child.kill(); await ended; }
    }
    if (db) await db.end();
    if (schema) await pool.query(`DROP SCHEMA ${schema} CASCADE`);
    await pool.end();
});

test("two independent fans sign up, sign out, log in and expire safely on refresh", async ({ browser }) => {
    const desktop = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const mobile = await browser.newContext({ viewport: { width: 375, height: 812 } });
    const errors = [];
    try {
        for (const [index, context] of [desktop, mobile].entries()) {
            const page = await context.newPage(); page.on("pageerror", error => errors.push(error.message));
            await page.goto(origin);
            await page.getByRole("button", { name: "Sign in", exact: true }).click();
            await page.getByRole("button", { name: "New here? Create an account" }).click();
            const email = `browser${index}@example.test`, password = "Browser acceptance password 123!";
            await page.getByLabel("Name", { exact: true }).fill(`Browser Fan ${index}`);
            await page.getByLabel("Email", { exact: true }).fill(email);
            await page.getByLabel("Password", { exact: true }).fill(password);
            const registered = page.waitForResponse(response => response.url().endsWith("/auth/signup") && response.status() === 201);
            await page.getByRole("button", { name: "Create account", exact: true }).click();
            const { token } = await (await registered).json();
            await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
            await expect(page.locator(".account-name")).toContainText("fan");
            expect(await page.evaluate(value => [...Object.values(localStorage), ...Object.values(sessionStorage)]
                .some(stored => stored.includes(value)), token)).toBe(false);
            await page.getByRole("button", { name: "Sign out" }).click();
            await page.getByRole("button", { name: "Sign in", exact: true }).click();
            await page.getByLabel("Email", { exact: true }).fill(email);
            await page.getByLabel("Password", { exact: true }).fill("wrong password");
            await page.locator("form").getByRole("button", { name: "Sign in", exact: true }).click();
            await expect(page.locator(".auth-dialog").getByRole("alert")).toContainText("Invalid email or password");
            await page.getByLabel("Password", { exact: true }).fill(password);
            await page.locator("form").getByRole("button", { name: "Sign in", exact: true }).click();
            await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
            await page.reload();
            await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
        }
        expect(errors).toEqual([]);
        const users = (await db.query("SELECT role FROM users ORDER BY id")).rows;
        expect(users).toEqual([{ role: "fan" }, { role: "fan" }]);
    } finally { await desktop.close(); await mobile.close(); }
});

test("demo score reconnects from missed deliveries across an innings change", async ({ browser }) => {
    const context = await browser.newContext();
    const owner = await openProducer(db);
    expect(Boolean(owner)).toBe(true);
    try {
        await context.addInitScript(() => {
            const Original = window.WebSocket;
            window.__testSockets = [];
            window.WebSocket = class extends Original {
                constructor(...args) { super(...args); window.__testSockets.push(this); }
            };
        });
        const page = await context.newPage(), errors = [];
        page.on("pageerror", error => errors.push(error.message));
        await page.goto(origin);
        const status = page.locator('[role="status"]').filter({ hasText: /LIVE|RECONNECTING|SYNCHRONIZING|CONNECTING|OFFLINE/ });
        await expect(status).toHaveText("LIVE");
        const first = await owner.step();
        await expect(page.locator(".featured-card .score h2")).toHaveText(`${first.score.runs}/${first.score.wickets}`);
        await context.setOffline(true);
        await page.evaluate(() => window.__testSockets.at(-1).close());
        let last;
        for (let i = 0; i < 35; i++) last = await owner.step();
        expect(last.innings).toBeGreaterThan(1);
        await context.setOffline(false);
        await expect(status).toHaveText("LIVE", { timeout: 15000 });
        await expect(page.locator(".featured-card .score h2")).toHaveText(`${last.score.runs}/${last.score.wickets}`);
        await expect(page.locator(".featured-card .score")).toContainText(`${last.score.overs} Overs`);
        expect(errors).toEqual([]);
    } finally { await owner?.close(); await context.close(); }
});

test("two fans submit one prediction per over and see live settled leaderboard", async ({ browser }) => {
    const contexts = [await browser.newContext({ viewport:{ width:1440,height:1000 } }), await browser.newContext({ viewport:{ width:375,height:812 } })];
    const owner = await openProducer(db);
    expect(Boolean(owner)).toBe(true);
    try {
        // Start a fresh first innings so this test settles a full over, not a chase void.
        for(let i=0;i<150;i++) {
            const state=(await db.query("SELECT game_state FROM matches WHERE public_id='demo'")).rows[0].game_state;
            if(state.displayInnings===1 && state.legalBalls===0 && state.attemptsInOver===0) break;
            await owner.step();
        }
        const state=(await db.query("SELECT game_state FROM matches WHERE public_id='demo'")).rows[0].game_state;
        expect(state.displayInnings).toBe(1); expect(state.legalBalls).toBe(0);
        const pages=[], events=[];
        for(const [index,context] of contexts.entries()) {
            const page=await context.newPage(); pages.push(page);
            page.on('websocket', socket=>socket.on('framereceived', frame=>{
                try { const message=JSON.parse(frame.payload); if(message.type==='leaderboard') events.push(message); } catch { /* Other frames. */ }
            }));
            await page.goto(origin);
            await page.getByRole('button',{name:'Sign in',exact:true}).click();
            await page.getByLabel('Email',{exact:true}).fill(`browser${index}@example.test`);
            await page.getByLabel('Password',{exact:true}).fill('Browser acceptance password 123!');
            await page.locator('form').getByRole('button',{name:'Sign in',exact:true}).click();
            await expect(page.getByRole('button',{name:'Sign out'})).toBeVisible();
            const button=page.getByRole('button',{name:index===0?'0-5 runs':'11+ runs',exact:true});
            await expect(button).toBeEnabled();
            await button.focus(); await page.keyboard.press('Space');
            await expect(page.getByText(new RegExp(`Submitted .*innings ${state.innings}, over 1`))).toBeVisible();
            await expect(button).toBeDisabled();
        }
        let ball;
        do { ball=await owner.step(); } while(!ball.overComplete);
        const scores=(await db.query('SELECT u.name,p.points FROM predictions p JOIN users u ON u.id=p.user_id WHERE p.innings=$1 AND p.over_no=1 ORDER BY p.user_id',[state.innings])).rows;
        expect(scores.length).toBe(2);
        for(const page of pages) {
            const board=page.getByRole('list',{name:'Live leaderboard'});
            await expect(board).toBeVisible();
            for(const score of scores) await expect(board.getByRole('listitem').filter({hasText:score.name})).toContainText(`${score.points} points`);
        }
        expect(events.length).toBeGreaterThan(0);
        expect(events.every(event=>!('seq' in event))).toBe(true);
    } finally { await owner?.close(); for(const context of contexts) await context.close(); }
});
