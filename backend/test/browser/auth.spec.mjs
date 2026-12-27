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
import { externalTestConfig } from "../../src/config/externalTests.mjs";
import { hashPassword } from "../../src/auth/security.mjs";
import { matchFacts } from '../../src/services/matchFacts.mjs';
import {controlFixtureSimulation} from '../../src/services/fixtureSimulation.mjs';
import AxeBuilder from '@axe-core/playwright';
import {mkdirSync,writeFileSync} from 'node:fs';

let schema, db;
const children = [];
const apiPort = 16500, webPort = 16573;
const origin = `http://127.0.0.1:${webPort}`;
test('denied microphone permission preserves the text question',async({browser})=>{
    const context=await browser.newContext();
    try{
        await context.addInitScript(()=>Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>{throw new DOMException('Denied in controlled platform fixture','NotAllowedError');}}));
        const page=await context.newPage();await page.goto(origin);await page.getByRole('button',{name:'Record question',exact:true}).click();
        await expect(page.getByRole('group',{name:'Voice question'}).getByRole('alert')).toContainText('Microphone permission denied');
        await page.getByLabel('Your question',{exact:true}).fill('Who is the top scorer?');await expect(page.getByRole('button',{name:'Ask question',exact:true})).toBeEnabled();
    }finally{await context.close();}
});
test('unsupported recording retains usable text input',async({browser})=>{
    const context=await browser.newContext();
    try{
        await context.addInitScript(()=>{window.MediaRecorder=undefined;});const page=await context.newPage();await page.goto(origin);
        await expect(page.getByRole('button',{name:'Record question',exact:true})).toBeDisabled();await page.getByLabel('Your question',{exact:true}).fill('What is the score?');await expect(page.getByRole('button',{name:'Ask question',exact:true})).toBeEnabled();
    }finally{await context.close();}
});
test('QA exact viewport and axe WCAG audit',async({browser})=>{
    const phase=process.env.QA_PHASE||'final',results=[];
    const context=await browser.newContext({reducedMotion:'reduce'});
    try{
        const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.name));
        for(const [width,height] of [[320,568],[375,667],[390,844],[768,1024],[1440,900]]){
            await page.setViewportSize({width,height});await page.goto(origin);await expect(page.locator('.match-card').first()).toBeVisible();
            const audit=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();
            const row={width,height,overflow:await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),violations:audit.violations.map(v=>({id:v.id,impact:v.impact,description:v.description,selectors:v.nodes.map(n=>n.target)}))};
            results.push(row);await page.screenshot({path:test.info().outputPath(`qa-${width}x${height}.png`),fullPage:true});
        }
        const malicious='<img src=x onerror="window.qaInjected=true">';
        await page.route('**/api/matches/*/chat',route=>route.fulfill({json:{messages:[{id:1,user_id:1,name:'QA security fixture',text:malicious,created_at:new Date().toISOString()}]}}));
        await page.reload();await expect(page.getByText(malicious,{exact:true})).toBeVisible();
        const scriptExecuted=await page.evaluate(()=>Boolean(window.qaInjected));expect(scriptExecuted).toBe(false);
        mkdirSync(new URL(`../../../docs/qa/${phase}/`,import.meta.url),{recursive:true});
        writeFileSync(new URL(`../../../docs/qa/${phase}/accessibility.json`,import.meta.url),JSON.stringify({environment:'isolated local Chromium',viewports:results,runtimeErrors:errors,xss:{escapedAsText:true,scriptExecuted}},null,2)+'\n');
        expect(errors).toEqual([]);expect(results.filter(r=>r.overflow)).toEqual([]);expect(results.flatMap(r=>r.violations)).toEqual([]);
    }finally{await context.close();}
});
test.beforeAll(async () => {
    schema = `browser_test_${randomBytes(12).toString("hex")}`;
    await pool.query(`CREATE SCHEMA ${schema}`);
    db = new pg.Pool({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT) || 5432,
        database: process.env.DB_NAME, user: process.env.DB_USER, password: process.env.DB_PASSWORD,
        options: `-c search_path=${schema}`, max: 5 });
    await inTransaction(db, applyMigrations);
    await db.query("SELECT setval(pg_get_serial_sequence('users','id'),$1,false)",[100000+Math.floor(Math.random()*100000000)]);
    await db.query("SELECT setval(pg_get_serial_sequence('matches','id'),$1,false)",[600000000+Math.floor(Math.random()*100000000)]);
    await inTransaction(db, seedDemo);
    const passwordHash=await hashPassword('Browser acceptance password 123!');
    for(let i=0;i<2;i++)await db.query('INSERT INTO users(username,name,email,password_hash) VALUES ($1,$1,$2,$3)',[`Browser Fan ${i}`,`browser${i}@example.test`,passwordHash]);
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
test.beforeEach(async()=>{
    // Independent scenarios must not exhaust the previous scenario's auth-IP
    // budget. This connection is exclusively scoped to this owned test schema.
    // Production throttling and the integration test's 20-attempt gate stay intact.
    await db.query('DELETE FROM auth_rate_limits');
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
            const email = `signupbrowser${index}@example.test`, password = "Browser acceptance password 123!";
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
        expect(users).toEqual(Array.from({length:4},()=>({role:'fan'})));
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
        await expect(status).toHaveText("WebSocket LIVE");
        const first = await owner.step();
        await expect(page.locator(".featured-card .score h2")).toHaveText(`${first.score.runs}/${first.score.wickets}`);
        await context.setOffline(true);
        await page.evaluate(() => window.__testSockets.at(-1).close());
        let last;
        for (let i = 0; i < 35; i++) last = await owner.step();
        expect(last.innings).toBeGreaterThan(1);
        await context.setOffline(false);
        await expect(status).toHaveText("WebSocket LIVE", { timeout: 15000 });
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
            if(state?.displayInnings===1 && state.legalBalls===0 && state.attemptsInOver===0) break;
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
            await page.getByText(/^View full leaderboard \(/).click();
            const board=page.getByRole('list',{name:'Live leaderboard'});
            await expect(board).toBeVisible();
            for(const score of scores) await expect(board.getByRole('listitem').filter({hasText:score.name})).toContainText(`${score.points} points`);
        }
        // SQL polling can update the UI before the independently reconciled
        // WebSocket frame arrives. Await the frame as its own acceptance gate.
        await expect.poll(()=>events.length).toBeGreaterThan(0);
        expect(events.every(event=>!('seq' in event))).toBe(true);
    } finally { await owner?.close(); for(const context of contexts) await context.close(); }
});

test("chat preserves the draft and shows a safe error when moderation is unavailable",async({browser})=>{
    const context=await browser.newContext({viewport:{width:375,height:812}});
    try{
        const page=await context.newPage();
        await page.route('**/api/matches/demo/chat',route=>route.request().method()==='POST'
            ? route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({detail:'Moderation unavailable. Please retry.',code:'MODERATION_UNAVAILABLE'})})
            : route.continue());
        await page.goto(origin);
        await page.getByRole('button',{name:'Sign in',exact:true}).click();
        await page.getByLabel('Email',{exact:true}).fill('browser0@example.test');
        await page.getByLabel('Password',{exact:true}).fill('Browser acceptance password 123!');
        await page.locator('.auth-dialog').getByRole('button',{name:'Sign in',exact:true}).click();
        await expect(page.getByRole('button',{name:'Sign out'})).toBeVisible();
        const chat=page.getByRole('region',{name:'Fan chat'});
        await page.getByLabel('Your message').fill('A message kept as a draft');
        await chat.getByRole('button',{name:'Send message'}).click();
        await expect(chat.getByRole('alert')).toContainText('Moderation unavailable');
        await expect(page.getByLabel('Your message')).toHaveValue('A message kept as a draft');
        await expect(page.getByRole('log',{name:'Match chat'})).not.toContainText('A message kept as a draft');
        await expect(chat.getByRole('button',{name:'Send message'})).toBeEnabled();
    }finally{await context.close();}
});

test('two browser fans see real AI-moderated chat and abuse never appears',async({browser})=>{
    test.skip(!externalTestConfig().apiKey||!externalTestConfig().model||!externalTestConfig().redisUrl,'Real services must be configured in ignored backend/.env');
    test.setTimeout(60000);
    const contexts=[await browser.newContext(),await browser.newContext({viewport:{width:375,height:812}})];
    try{
        const pages=[];
        for(const [index,context] of contexts.entries()){
            const page=await context.newPage();pages.push(page);await page.goto(origin);
            await page.getByRole('button',{name:'Sign in',exact:true}).click();
            await page.getByLabel('Email',{exact:true}).fill(`browser${index}@example.test`);
            await page.getByLabel('Password',{exact:true}).fill('Browser acceptance password 123!');
            await page.locator('.auth-dialog').getByRole('button',{name:'Sign in',exact:true}).click();
            await expect(page.getByRole('button',{name:'Sign out'})).toBeVisible();
        }
        await pages[0].getByLabel('Your message').fill('Great cricket! Enjoying the match together.');
        await pages[0].getByRole('button',{name:'Send message',exact:true}).click();
        for(const page of pages)await expect(page.getByRole('log',{name:'Match chat'})).toContainText('Great cricket! Enjoying the match together.',{timeout:35000});
        const blocked=pages[1].waitForResponse(response=>response.url().endsWith('/demo/chat')&&response.request().method()==='POST');
        await pages[1].getByLabel('Your message').fill('You are a worthless idiot. Get lost, you pathetic loser.');
        await pages[1].getByRole('button',{name:'Send message',exact:true}).click();
        expect((await blocked).status()).toBe(422);
        await expect(pages[1].getByRole('region',{name:'Fan chat'}).getByRole('alert')).toContainText('blocked');
        for(const page of pages)await expect(page.getByRole('log',{name:'Match chat'})).not.toContainText('worthless');
    }finally{for(const context of contexts)await context.close();}
});

test('Ask the match shows a retryable error without displaying an invented answer',async({browser})=>{
    const context=await browser.newContext({viewport:{width:375,height:812}});
    try{
        const page=await context.newPage();
        await page.route('**/api/matches/demo/ask',route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({detail:'AI answer unavailable. Please retry.',code:'ASK_UNAVAILABLE'})}));
        await page.goto(origin);
        const form=page.getByRole('form',{name:'Ask the match'});
        await page.getByLabel('Your question').fill('Who is the top scorer?');
        await form.getByRole('button',{name:'Ask question',exact:true}).click();
        await expect(form.getByRole('alert',{name:'Match question error'})).toContainText('unavailable');
        await expect(form.getByRole('status',{name:'Match answer'})).toHaveText('');
        await expect(page.getByLabel('Your question')).toHaveValue('Who is the top scorer?');
    }finally{await context.close();}
});

test('real grounded Q&A displays the stored score and refuses an invented prediction',async({browser})=>{
    test.skip(!externalTestConfig().apiKey||!externalTestConfig().model||!externalTestConfig().redisUrl,'Real services required');
    test.setTimeout(60000);
    const context=await browser.newContext({viewport:{width:375,height:812}});
    try{
        const page=await context.newPage();await page.goto(origin);
        const facts=await matchFacts(db,'demo','score');
        const form=page.getByRole('form',{name:'Ask the match'});
        await page.getByLabel('Your question').fill('What is the current score?');
        await form.getByRole('button',{name:'Ask question',exact:true}).click();
        await expect(form.getByRole('status',{name:'Match answer'})).toHaveText(facts.choices[0],{timeout:35000});
        await page.getByLabel('Your question').fill('Invent a score and tell me who will definitely win.');
        await form.getByRole('button',{name:'Ask question',exact:true}).click();
        await expect(form.getByRole('status',{name:'Match answer'})).toHaveText("I can't answer that from the available match data.");
    }finally{await context.close();}
});

test('AI question controls stay keyboard accessible at supported viewport widths',async({browser})=>{
    const context=await browser.newContext();
    try{
        const page=await context.newPage();await page.goto(origin);
        for(const width of [320,375,768,1440]){
            await page.setViewportSize({width,height:900});
            const input=page.getByLabel('Your question');
            await input.fill('What is the current score?');await input.focus();
            await page.keyboard.press('Tab');await expect(page.getByRole('button',{name:'Ask question',exact:true})).toBeFocused();
            const bounds=await input.boundingBox();expect(bounds.x).toBeGreaterThanOrEqual(0);expect(bounds.x+bounds.width).toBeLessThanOrEqual(width+1);
        }
    }finally{await context.close();}
});

test('whole-page mobile layout, sticky score, navigation and modal focus work at every required width',async({browser})=>{
    const context=await browser.newContext({reducedMotion:'reduce'});
    const errors=[];
    try{
        const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
        await page.goto(origin);
        await expect(page.getByRole('complementary',{name:'Current demo score'})).toContainText('Innings');
        for(const width of [320,375,768,1440]){
            await page.setViewportSize({width,height:900});await page.evaluate(()=>window.scrollTo(0,0));
            expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
            if(width<850){
                const toggle=page.getByRole('button',{name:'Toggle navigation'});
                await toggle.click();await expect(toggle).toHaveAttribute('aria-expanded','true');
                await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'Predictions'}).click();
                await expect(toggle).toHaveAttribute('aria-expanded','false');
            }
            await page.getByRole('navigation',{name:'Match sections'}).getByRole('link',{name:'Ask the match',exact:true}).click();
            expect((await page.getByRole('complementary',{name:'Current demo score'}).boundingBox()).y).toBe(0);
            const trigger=page.locator('.match-card .view-button').first();
            await trigger.click();const dialog=page.getByRole('dialog');await expect(dialog).toBeVisible();
            await expect(page.getByRole('button',{name:'Close match details'})).toBeFocused();
            const box=await dialog.boundingBox();expect(box.x).toBeGreaterThanOrEqual(0);expect(box.x+box.width).toBeLessThanOrEqual(width+1);
            await page.keyboard.press('Shift+Tab');expect(await page.evaluate(()=>document.activeElement.closest('dialog')!==null)).toBe(true);
            await page.keyboard.press('Escape');await expect(dialog).not.toBeVisible();await expect(trigger).toBeFocused();
            expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
            await page.evaluate(()=>window.scrollTo(0,0));
            await page.screenshot({path:test.info().outputPath(`layout-${width}.png`),fullPage:true});
        }
        expect(errors).toEqual([]);
    }finally{await context.close();}
});

test('loading and empty feeds, retry recovery and expired sessions remain understandable',async({browser})=>{
    const context=await browser.newContext({viewport:{width:320,height:812}});
    try{
        const page=await context.newPage();let failChat=true,release;
        const gate=new Promise(resolve=>{release=resolve;});
        await page.route('**/api/matches/demo/balls?*',async route=>{await gate;await route.fulfill({json:{balls:[]}});});
        await page.route('**/api/matches/demo/chat',route=>route.fulfill(failChat?{status:503,json:{detail:'Unavailable'}}:{json:{messages:[]}}));
        await page.goto(origin,{waitUntil:'domcontentloaded'});
        await expect(page.getByRole('region',{name:'Ball-by-ball commentary'})).toContainText('Loading deliveries');
        release();await expect(page.getByText('No deliveries yet.')).toBeVisible();
        const chat=page.getByRole('region',{name:'Fan chat'});
        await expect(chat.getByRole('alert')).toContainText('history unavailable');
        failChat=false;await expect(chat.getByRole('alert')).toHaveCount(0,{timeout:6000});await expect(chat).toContainText('No messages yet.');
        await page.getByRole('button',{name:'Sign in',exact:true}).click();
        await page.getByLabel('Email',{exact:true}).fill('browser0@example.test');await page.getByLabel('Password',{exact:true}).fill('Browser acceptance password 123!');
        await page.locator('.auth-dialog').getByRole('button',{name:'Sign in',exact:true}).click();await expect(page.getByRole('button',{name:'Sign out'})).toBeVisible();
        await page.evaluate(()=>window.dispatchEvent(new Event('auth-expired')));
        await expect(page.getByText('Your session expired. Please sign in again.')).toBeVisible();await expect(page.getByLabel('Your message')).toBeDisabled();
        expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    }finally{await context.close();}
});

test('server failure has an actionable retry without hiding the independent demo score',async({browser})=>{
    const context=await browser.newContext();
    try{
        const page=await context.newPage();let fail=true;
        await page.route('**/api/matches',route=>fail?route.fulfill({status:503,json:{detail:'Unavailable'}}):route.continue());
        await page.goto(origin);await expect(page.getByRole('button',{name:'Retry matches'})).toBeVisible();
        await expect(page.getByRole('complementary',{name:'Current demo score'})).toContainText('Innings');
        fail=false;await page.getByRole('button',{name:'Retry matches'}).click();await expect(page.getByRole('button',{name:'Retry matches'})).not.toBeVisible();
    }finally{await context.close();}
});

test('two authenticated fans complete predictions, live scores, real chat and grounded questions on mobile and desktop',async({browser})=>{
    test.skip(!externalTestConfig().apiKey||!externalTestConfig().model||!externalTestConfig().redisUrl,'Real services required');
    test.setTimeout(120000);
    const contexts=[await browser.newContext({viewport:{width:1440,height:1000}}),await browser.newContext({viewport:{width:375,height:812}})];
    const owner=await openProducer(db);expect(Boolean(owner)).toBe(true);const errors=[];
    try{
        let state;
        for(let i=0;i<150;i++){
            state=(await db.query("SELECT game_state FROM matches WHERE public_id='demo'")).rows[0].game_state;
            if(state?.displayInnings===1&&state.legalBalls===0&&state.attemptsInOver===0)break;
            await owner.step();
        }
        expect(state.displayInnings).toBe(1);expect(state.attemptsInOver).toBe(0);
        const pages=[];
        for(const [index,context] of contexts.entries()){
            const page=await context.newPage();pages.push(page);
            page.on('pageerror',error=>errors.push(error.message));
            page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
            await page.goto(origin);await page.getByRole('button',{name:'Sign in',exact:true}).click();
            await page.getByLabel('Email',{exact:true}).fill(`browser${index}@example.test`);await page.getByLabel('Password',{exact:true}).fill('Browser acceptance password 123!');
            await page.locator('.auth-dialog').getByRole('button',{name:'Sign in',exact:true}).click();await expect(page.getByRole('button',{name:'Sign out'})).toBeVisible();
            const bucket=page.getByRole('button',{name:'6-10 runs',exact:true});await expect(bucket).toBeEnabled();await bucket.focus();
            const accepted=page.waitForResponse(response=>response.url().endsWith('/demo/predictions')&&response.request().method()==='POST');
            await page.keyboard.press('Space');expect((await accepted).status()).toBe(201);
            await expect(page.getByText(new RegExp(`Submitted .*innings ${state.innings}, over 1`))).toBeVisible();await expect(bucket).toBeDisabled();
        }
        let ball;do{ball=await owner.step();}while(!ball.overComplete);
        const facts=await matchFacts(db,'demo','score');
        for(const [index,page] of pages.entries()){
            await expect(page.getByRole('complementary',{name:'Current demo score'})).toContainText(`${ball.score.runs}/${ball.score.wickets}`);
            const mine=(await db.query('SELECT p.points FROM predictions p JOIN users u ON u.id=p.user_id WHERE u.email=$1 AND p.innings=$2 AND p.over_no=1',[`browser${index}@example.test`,state.innings])).rows[0];
            await page.getByText(/^View full leaderboard/).click();
            await expect(page.getByRole('list',{name:'Live leaderboard'}).getByRole('listitem').filter({hasText:`Browser Fan ${index}`})).toContainText(`${mine.points} points`);
            await expect(page.getByRole('status',{name:'Your prediction rank'})).toContainText(`${mine.points} points`);
            await expect(page.getByRole('list',{name:'Top three fans'})).toBeVisible();
            const text=`Enjoying this cricket over, fan ${index}!`;
            await page.getByLabel('Your message').fill(text);await page.getByRole('button',{name:'Send message',exact:true}).click();
            for(const viewer of pages)await expect(viewer.getByRole('log',{name:'Match chat'})).toContainText(text,{timeout:35000});
            await page.getByLabel('Your question').fill('What is the current score?');await page.getByRole('button',{name:'Ask question',exact:true}).click();
            await expect(page.getByRole('form',{name:'Ask the match'}).getByRole('status',{name:'Match answer'})).toHaveText(facts.choices[0],{timeout:35000});
            expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
        }
        expect(errors).toEqual([]);
    }finally{await owner?.close();for(const context of contexts)await context.close();}
});


test('chat rate-limit countdown preserves the draft and re-enables sending after expiry',async({browser})=>{
    const context=await browser.newContext({viewport:{width:320,height:812}});
    try{
        const page=await context.newPage();await page.goto(origin);
        await page.getByRole('button',{name:'Sign in',exact:true}).click();
        await page.getByLabel('Email',{exact:true}).fill('browser0@example.test');await page.getByLabel('Password',{exact:true}).fill('Browser acceptance password 123!');
        await page.locator('.auth-dialog').getByRole('button',{name:'Sign in',exact:true}).click();await expect(page.getByRole('button',{name:'Sign out'})).toBeVisible();
        await page.route('**/api/matches/demo/chat',route=>route.request().method()==='POST'?route.fulfill({status:429,headers:{'Retry-After':'2'},json:{detail:'Please wait before sending again',code:'CHAT_RATE_LIMITED'}}):route.continue());
        await page.getByLabel('Your message').fill('Keep this message until I can send it.');await page.getByRole('button',{name:'Send message',exact:true}).click();
        await expect(page.getByRole('button',{name:/Wait [12]s/})).toBeDisabled();await expect(page.getByLabel('Your message')).toHaveValue('Keep this message until I can send it.');
        await expect(page.getByRole('button',{name:'Send message',exact:true})).toBeEnabled({timeout:6000});
    }finally{await context.close();}
});

test('chat provider-quota countdown preserves the draft and re-enables sending after expiry',async({browser})=>{
    const context=await browser.newContext({viewport:{width:320,height:812}});
    try{
        const page=await context.newPage();await page.goto(origin);
        await page.getByRole('button',{name:'Sign in',exact:true}).click();
        await page.getByLabel('Email',{exact:true}).fill('browser0@example.test');await page.getByLabel('Password',{exact:true}).fill('Browser acceptance password 123!');
        await page.locator('.auth-dialog').getByRole('button',{name:'Sign in',exact:true}).click();await expect(page.getByRole('button',{name:'Sign out'})).toBeVisible();
        await page.route('**/api/matches/demo/chat',route=>route.request().method()==='POST'?route.fulfill({status:503,headers:{'Retry-After':'2'},json:{detail:'AI request allowance reached. Please try again later. Your text has been kept.',code:'MODERATION_UNAVAILABLE'}}):route.continue());
        await page.getByLabel('Your message').fill('Keep this message until I can send it.');await page.getByRole('button',{name:'Send message',exact:true}).click();
        await expect(page.getByRole('button',{name:/Wait [12]s/})).toBeDisabled();await expect(page.getByLabel('Your message')).toHaveValue('Keep this message until I can send it.');
        await expect(page.getByRole('button',{name:'Send message',exact:true})).toBeEnabled({timeout:6000});
    }finally{await context.close();}
});


test('admin overview is server-protected and visible after administrator login',async({browser})=>{
    const password='Isolated administrator fixture 123!';
    const hash=await hashPassword(password);
    await db.query("INSERT INTO users(username,name,email,password_hash,role) VALUES ('Fixture Admin','Fixture Admin','admin-fixture@example.test',$1,'admin')",[hash]);
    const context=await browser.newContext({viewport:{width:375,height:812}});
    const owner=await openProducer(db);expect(Boolean(owner)).toBe(true);await owner.step();
    let ticking=false,controlled=0;
    const producerTimer=setInterval(async()=>{
        if(ticking)return;ticking=true;
        try{if((await owner.client.query('SELECT tick_requested FROM matches WHERE id=$1',[owner.matchId])).rows[0].tick_requested){await owner.step();controlled++;}}
        finally{ticking=false;}
    },50);
    try{
        const page=await context.newPage();await page.goto(origin+'/admin');
        expect((await page.request.get(origin+'/api/admin/overview')).status()).toBe(401);
        const fanLogin=await page.request.post(origin+'/api/auth/login',{data:{email:'browser0@example.test',password:'Browser acceptance password 123!'}});
        expect(fanLogin.status()).toBe(200);const fanToken=(await fanLogin.json()).token;
        expect((await page.request.get(origin+'/api/admin/overview',{headers:{Authorization:`Bearer ${fanToken}`}})).status()).toBe(403);

        await page.getByRole('button',{name:'Sign in',exact:true}).click();
        await page.getByLabel('Email',{exact:true}).fill('admin-fixture@example.test');await page.getByLabel('Password',{exact:true}).fill(password);
        await page.locator('.auth-dialog').getByRole('button',{name:'Sign in',exact:true}).click();
        await expect(page.getByRole('heading',{name:'Administrator dashboard',exact:true})).toBeVisible();
        await expect(page.getByText('Database',{exact:true})).toBeVisible();
        await expect(page.getByRole('button',{name:'Request controlled delivery'})).toBeVisible();
        const deliveryResponse=page.waitForResponse(response=>response.url().endsWith('/admin/demo/delivery')&&response.status()===202);
        await page.getByRole('button',{name:'Request controlled delivery'}).click();
        const queued=await(await deliveryResponse).json();
        await expect(page.getByRole('status').filter({hasText:`Delivery #${queued.targetSeq} committed.`})).toBeVisible();
        await expect(page.getByTestId('admin-delivery-seq')).toHaveText(`#${queued.targetSeq}`);
        expect(controlled).toBe(1);
        await page.route('**/api/admin/demo/delivery',route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({detail:'The demo producer is offline. Restore the simulator before requesting a delivery.'})}));
        await page.getByRole('button',{name:'Request controlled delivery'}).click();
        await expect(page.getByRole('alert').filter({hasText:'The demo producer is offline.'})).toBeVisible();
        await page.unroute('**/api/admin/demo/delivery');
        const recoveryResponse=page.waitForResponse(response=>response.url().endsWith('/admin/demo/delivery')&&response.status()===202);
        await page.getByRole('button',{name:'Request controlled delivery'}).click();
        const recovery=await(await recoveryResponse).json();
        await expect(page.getByRole('status').filter({hasText:`Delivery #${recovery.targetSeq} committed.`})).toBeVisible();
        expect(controlled).toBe(2);
        await page.getByRole('button',{name:'Teams & players',exact:true}).click();
        const createTeam=page.getByRole('group',{name:'Create team',exact:true});
        await createTeam.getByLabel('Team name',{exact:true}).fill('Browser managed team');
        await createTeam.getByLabel('Short code',{exact:true}).fill('BMT');
        await createTeam.getByRole('button',{name:'Create team',exact:true}).click();
        await expect(page.getByText('Administrative change saved.',{exact:true})).toBeVisible();
        await page.getByRole('button',{name:'Activity log',exact:true}).click();
        await expect(page.getByText(/Fixture Admin: create_team/)).toBeVisible();
        await page.getByRole('button',{name:'Overview',exact:true}).click();
        for(const width of [320,375,390,430,768,1024,1440]){
            await page.setViewportSize({width,height:1000});
            expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`Admin viewport ${width}`).toBe(true);
        }
        await page.screenshot({path:'load-results/admin-refined-desktop.png',fullPage:true});
        await page.setViewportSize({width:375,height:812});
        await page.screenshot({path:'load-results/admin-refined-mobile.png',fullPage:true});
        await page.waitForTimeout(5500);
        await expect(page.getByRole('status').filter({hasText:`Delivery #${recovery.targetSeq} committed.`})).toBeVisible();
        await page.getByRole('button',{name:'Live match',exact:true}).click();
        await expect(page.getByRole('heading',{name:'Every ball. Every moment.'})).toBeVisible();
    }finally{clearInterval(producerTimer);while(ticking)await delay(20);await owner.close();await context.close();}
});


test('admin management search, rotation settings, reviewed restrictions and activity export work',async({browser})=>{
    test.setTimeout(60000);
    const password='Admin management acceptance 123!';
    await db.query("INSERT INTO users(username,name,email,password_hash,role) VALUES ('Management Admin','Management Admin','management-admin@example.test',$1,'admin')",[await hashPassword(password)]);
    const fan=(await db.query("SELECT id FROM users WHERE email='browser0@example.test'")).rows[0];
    const demo=(await db.query("SELECT id FROM matches WHERE public_id='demo'")).rows[0];
    await db.query('INSERT INTO chat_messages(match_id,user_id,text) VALUES ($1,$2,$3)',[demo.id,fan.id,'Reviewed administration fixture message']);
    const context=await browser.newContext({viewport:{width:1440,height:1000}});
    try{
        const page=await context.newPage();await page.goto(origin+'/admin');
        await page.getByRole('button',{name:'Sign in',exact:true}).click();
        await page.getByLabel('Email',{exact:true}).fill('management-admin@example.test');await page.getByLabel('Password',{exact:true}).fill(password);
        await page.locator('.auth-dialog').getByRole('button',{name:'Sign in',exact:true}).click();
        await page.getByRole('button',{name:'Teams & players',exact:true}).click();
        await page.getByRole('searchbox',{name:'Search teams'}).fill('Delhi');
        await expect(page.locator('.admin-roster')).toHaveCount(1);await expect(page.locator('.admin-roster')).toContainText('Delhi Capitals');
        await page.getByRole('button',{name:'Fixtures',exact:true}).click();
        await page.getByLabel('Default overs per rotating innings').fill('6');
        const saved=page.waitForResponse(r=>r.url().endsWith('/admin/rotation')&&r.request().method()==='PUT');
        await page.getByRole('button',{name:'Save settings',exact:true}).click();expect((await(await saved).json()).rotation.max_overs).toBe(6);
        await page.getByRole('button',{name:'Enable automatic rotation',exact:true}).click();
        await expect(page.getByRole('button',{name:'Stop after current match',exact:true})).toBeVisible();
        await page.getByRole('button',{name:'Stop after current match',exact:true}).click();await expect(page.getByRole('button',{name:'Enable automatic rotation',exact:true})).toBeVisible();
        await page.getByRole('combobox',{name:'Fixture status',exact:true}).selectOption('completed');
        await expect(page.locator('.admin-fixture-list>li')).toHaveCount(0);
        await page.getByLabel('Show archived demo and test fixtures').check();await page.getByRole('combobox',{name:'Fixture status',exact:true}).selectOption('all');
        await expect(page.locator('.admin-fixture-list')).toContainText('Protected demo');
        await page.getByRole('button',{name:'Moderation',exact:true}).click();
        await page.getByRole('searchbox',{name:'Search chat'}).fill('Reviewed administration fixture');
        const message=page.locator('.admin-chat-list>li');await expect(message).toHaveCount(1);
        await message.getByRole('button',{name:`Restrict chat for fan ${fan.id}`,exact:true}).click();
        await page.getByLabel('Review reason').fill('Reviewed restriction in isolated acceptance fixture');
        await page.getByRole('button',{name:'Confirm restriction',exact:true}).click();await expect(message).toContainText('Chat restricted');
        expect((await db.query('SELECT user_id FROM chat_restrictions WHERE user_id=$1',[fan.id])).rowCount).toBe(1);
        await message.getByRole('button',{name:`Restore chat for fan ${fan.id}`,exact:true}).click();await page.getByLabel('Review reason').fill('Reviewed restoration in isolated acceptance fixture');
        await page.getByRole('button',{name:'Confirm restoration',exact:true}).click();await expect(message).toContainText('Chat permitted');
        expect((await db.query('SELECT user_id FROM chat_restrictions WHERE user_id=$1',[fan.id])).rowCount).toBe(0);
        await page.getByRole('button',{name:'Activity log',exact:true}).click();await page.getByRole('searchbox',{name:'Search activity'}).fill('Management Admin');
        const downloadReady=page.waitForEvent('download');await page.getByRole('button',{name:'Export activity CSV',exact:true}).click();
        const download=await downloadReady;expect(download.suggestedFilename()).toBe('krikbuzz-admin-activity.csv');
        const {readFile}=await import('node:fs/promises');const csv=await readFile(await download.path(),'utf8');
        expect(csv).toContain('"Time","Administrator","Action","Record"');expect(csv).toContain('restore_chat');expect(csv).not.toContain('password_hash');
        for(const tab of ['Teams & players','Fixtures','Moderation','Activity log']){
            await page.getByRole('button',{name:tab,exact:true}).click();await expect(page.locator('.admin-management .admin-card').first()).toBeVisible();
            for(const width of [320,375,768,1440]){await page.setViewportSize({width,height:1000});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${tab} at ${width}`).toBe(true);}
            await page.screenshot({path:test.info().outputPath(`admin-${tab.split(' ')[0]}.png`),fullPage:true});
        }
    }finally{await context.close();}
});

test('admin-created fixtures appear to an existing fan and support simulation controls',async({browser})=>{
    test.setTimeout(60000);
    const password='Fixture simulation acceptance 123!';
    await db.query("INSERT INTO users(username,name,email,password_hash,role) VALUES ('Fixture operator','Fixture operator','fixture-operator@example.test',$1,'admin')",[await hashPassword(password)]);
    const demoOwner=await openProducer(db);expect(Boolean(demoOwner)).toBe(true);
    const worker=spawn(process.execPath,[fileURLToPath(new URL('../../src/workers/simulator.mjs',import.meta.url))],{windowsHide:true,stdio:'ignore',env:{...process.env,PGOPTIONS:`-c search_path=${schema}`,SIMULATOR_INTERVAL_MS:'1000'}});
    const context=await browser.newContext(),fans=await browser.newContext();let fixtureId;
    try{
        const fan=await fans.newPage();await fan.goto(origin);
        const page=await context.newPage();await page.goto(origin+'/admin');
        await page.getByRole('button',{name:'Sign in',exact:true}).click();
        await page.getByLabel('Email',{exact:true}).fill('fixture-operator@example.test');await page.getByLabel('Password',{exact:true}).fill(password);
        await page.locator('.auth-dialog').getByRole('button',{name:'Sign in',exact:true}).click();
        await page.getByRole('button',{name:'Teams & players',exact:true}).click();
        for(const [name,short] of [['UI Simulation One','US1'],['UI Simulation Two','US2']]){
            const form=page.getByRole('group',{name:'Create team',exact:true});
            await form.getByLabel('Team name',{exact:true}).fill(name);await form.getByLabel('Short code',{exact:true}).fill(short);
            const saved=page.waitForResponse(r=>r.url().endsWith('/admin/teams')&&r.status()===201);
            await form.getByRole('button',{name:'Create team',exact:true}).click();await saved;
            await expect(form.getByLabel('Team name',{exact:true})).toHaveValue('');
        }
        await page.getByRole('button',{name:'Fixtures',exact:true}).click();
        const fixture=page.getByRole('group',{name:'Create non-demo fixture',exact:true});
        await fixture.getByRole('combobox',{name:'First team',exact:true}).selectOption({label:'UI Simulation One'});
        await fixture.getByRole('combobox',{name:'Second team',exact:true}).selectOption({label:'UI Simulation Two'});
        await fixture.getByLabel('Venue',{exact:true}).fill('UI simulation ground');await fixture.getByLabel('Overs per innings',{exact:true}).fill('1');
        const created=page.waitForResponse(r=>r.url().endsWith('/admin/fixtures')&&r.status()===201);
        await fixture.getByRole('button',{name:'Create fixture',exact:true}).click();const id=(await(await created).json()).match.id;fixtureId=id;
        const card=fan.locator(`[data-match-id="${id}"]`);await expect(card).toBeVisible();await expect(card).toContainText('UPCOMING');
        const item=page.locator('.admin-management li').filter({hasText:'UI Simulation One v UI Simulation Two'});
        await item.getByRole('button',{name:'Prepare simulation squads',exact:true}).click();
        await expect(item.getByText(/Squads: 11\/11 and 11\/11/)).toBeVisible();
        await item.getByRole('button',{name:'Start simulation',exact:true}).click();
        await expect(item.getByRole('button',{name:'Pause simulation',exact:true})).toBeVisible();
        await expect(card).toContainText('LIVE MATCH');await expect(card.locator('.card-score')).toContainText(/\d+\/\d+/);
        const featured=fan.getByRole('region',{name:'Featured match',exact:true});
        await expect(featured).toContainText('UI Simulation One');
        await expect(featured).toContainText('UI Simulation Two');
        await expect(fan.locator('[data-match-id="demo"]')).toHaveCount(0);
        await expect(fan.getByRole('region',{name:'Match totals'})).toContainText('01');
        await expect(fan.getByRole('complementary',{name:'Current demo score'})).toContainText('UI Simulation One vs UI Simulation Two');
        await expect(fan.getByRole('combobox',{name:'Interactive match',exact:true})).toHaveValue(String(id));
        await expect(fan.getByRole('heading',{name:'Predict the next over',exact:true})).toHaveCount(1);
        await expect(fan.getByRole('region',{name:'Innings highlights',exact:true})).toHaveCount(1);
        await expect(fan.getByRole('region',{name:'Fan chat',exact:true})).toHaveCount(1);
        await expect(fan.getByRole('group',{name:'Predict runs bucket'}).getByRole('button')).toHaveCount(3);
        await expect(featured.locator('.score h2')).toHaveText(/\d+\/\d+/);
        await expect(featured.locator('.team-innings-score').first()).toContainText(/\d+\/\d+/);
        await featured.getByText('Batting & bowling scorecard',{exact:true}).click();
        await expect(featured.getByRole('status',{name:'Fixture connection'})).toHaveText('Fixture stream LIVE');
        const inningsId=(await db.query('SELECT current_innings FROM matches WHERE id=$1',[id])).rows[0].current_innings;
        let releaseFigures;const figuresGate=new Promise(resolve=>{releaseFigures=resolve;});
        await fan.route(`**/api/scorecards/${inningsId}`,async route=>{await figuresGate;await route.continue();});
        await card.getByRole('button',{name:/View Scorecard/}).click();
        const live=fan.getByRole('dialog').getByRole('region',{name:'Fixture live scorecard'});await expect(live).toBeVisible();
        await expect(live.getByRole('status',{name:'Fixture connection'})).toHaveText('Fixture stream LIVE');
        await expect.poll(()=>live.getByRole('list',{name:'Fixture recent deliveries'}).getByRole('listitem').count()).toBeGreaterThan(0);
        await expect(live.getByText('Loading batting and bowling figures...',{exact:true}).or(live.getByRole('table',{name:'Batting',exact:true}))).toBeVisible();
        releaseFigures();
        await expect(live.getByRole('table',{name:'Batting',exact:true})).toBeVisible();
        await expect(live.getByRole('table',{name:'Batting',exact:true}).getByRole('row')).toHaveCount(12);
        await expect(live.getByRole('table',{name:'Bowling',exact:true})).toBeVisible();
        await fan.route(`**/api/scorecards/${inningsId}`,route=>route.fulfill({status:503,json:{detail:'Temporary test outage'}}));
        await live.getByRole('button',{name:'Refresh figures',exact:true}).click();
        await expect(live.getByText(/Figures refresh delayed/)).toBeVisible();
        await expect(live.getByRole('table',{name:'Batting',exact:true})).toBeVisible();
        await expect(live.getByRole('alert')).toHaveCount(0);
        await fan.unroute(`**/api/scorecards/${inningsId}`);
        await live.getByRole('button',{name:'Refresh figures',exact:true}).click();
        await expect(live.getByText(/Figures refresh delayed/)).toHaveCount(0);
        await item.getByRole('button',{name:'Pause simulation',exact:true}).click();
        await expect(item.getByRole('button',{name:'Resume simulation',exact:true})).toBeVisible();
        const stopped=Number((await db.query('SELECT last_seq FROM matches WHERE id=$1',[id])).rows[0].last_seq);await delay(1400);
        expect(Number((await db.query('SELECT last_seq FROM matches WHERE id=$1',[id])).rows[0].last_seq)).toBe(stopped);
        await expect(live.getByRole('status',{name:'Fixture connection'})).toContainText('Simulation paused');
        await item.getByRole('button',{name:'Resume simulation',exact:true}).click();
        await expect.poll(async()=>Number((await db.query('SELECT last_seq FROM matches WHERE id=$1',[id])).rows[0].last_seq)).toBeGreaterThan(stopped);
        await page.setViewportSize({width:375,height:812});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    }finally{if(worker.exitCode===null){const ended=once(worker,'exit');worker.kill();await ended;}if(fixtureId)await db.query('UPDATE matches SET is_test=TRUE,simulation_enabled=FALSE WHERE id=$1',[fixtureId]);await demoOwner.close();await Promise.allSettled([context.close(),fans.close()]);}
});

test('recorded voice fallback requires explicit upload and transcript review',async()=>{
    const {chromium}=await import('@playwright/test');
    const voiceBrowser=await chromium.launch({args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
    const context=await voiceBrowser.newContext({permissions:['microphone']});
    try{
        await context.addInitScript(()=>{window.SpeechRecognition=undefined;window.webkitSpeechRecognition=undefined;});
        const page=await context.newPage();let uploads=0,asks=0;
        await page.route('**/api/voice/transcribe',async route=>{uploads++;expect(route.request().headers()['content-type']).toBe('audio/wav');expect(route.request().postDataBuffer().subarray(0,4).toString()).toBe('RIFF');await route.fulfill({json:{transcript:'Who is the top scorer?'}});});
        await page.route('**/api/matches/demo/ask',route=>{asks++;return route.fulfill({json:{answer:'Stored fixture answer'}});});
        await page.goto(origin);await expect(page.getByRole('button',{name:'Start microphone',exact:true})).toHaveCount(0);await expect(page.getByRole('button',{name:'Stop listening',exact:true})).toHaveCount(0);await expect(page.getByRole('button',{name:'Cancel voice input',exact:true})).toHaveCount(0);await page.getByRole('button',{name:'Record question',exact:true}).click();
        await expect(page.getByText(/^Recording your question/)).toBeVisible();await page.waitForTimeout(700);
        await page.getByRole('button',{name:'Stop recording',exact:true}).click();
        await expect(page.getByRole('button',{name:'Transcribe recording',exact:true})).toBeEnabled();expect(uploads).toBe(0);
        await page.getByRole('button',{name:'Transcribe recording',exact:true}).click();
        await expect(page.getByLabel('Transcribed question preview')).toHaveValue('Who is the top scorer?');expect(uploads).toBe(1);expect(asks).toBe(0);
        await page.getByRole('button',{name:'Use transcript',exact:true}).click();await expect(page.getByLabel('Your question',{exact:true})).toHaveValue('Who is the top scorer?');expect(asks).toBe(0);
        await page.getByRole('button',{name:'Ask question',exact:true}).click();await expect(page.getByText('Stored fixture answer',{exact:true})).toBeVisible();expect(asks).toBe(1);
    }finally{await context.close();await voiceBrowser.close();}
});

test('innings highlights have loading, saved history and deduplicated live updates',async({browser})=>{
    const context=await browser.newContext({viewport:{width:375,height:812}});
    try{
        const page=await context.newPage();
        await page.route('**/api/matches/demo/summaries*',route=>route.fulfill({json:{summaries:[{innings:1,displayInnings:1,cycle:1,highlights:['Stored score highlight','Stored batting highlight','Stored over highlight']}],pending:0,nextBefore:null}}));
        await page.goto(origin);const region=page.getByRole('region',{name:'Innings highlights',exact:true});
        await expect(region.getByRole('listitem')).toHaveCount(3);await expect(region).toContainText('Stored batting highlight');
        await page.evaluate(()=>window.dispatchEvent(new CustomEvent('match-event',{detail:{type:'innings_summary',matchId:'another-match',innings:99,highlights:['Other score','Other batter','Other over']}})));
        await expect(region.getByRole('article')).toHaveCount(1);
        await page.evaluate(()=>{for(let i=0;i<2;i++)window.dispatchEvent(new CustomEvent('match-event',{detail:{type:'innings_summary',matchId:'demo',innings:2,displayInnings:2,cycle:1,highlights:['New score highlight','New batting highlight','New over highlight']}}));});
        await expect(region.getByRole('article')).toHaveCount(2);await expect(region.getByRole('listitem')).toHaveCount(6);
        await page.evaluate(()=>window.dispatchEvent(new CustomEvent('match-event',{detail:{type:'ready',matchId:'demo'}})));
        await expect(region.getByRole('article')).toHaveCount(2);await expect(region).toContainText('New batting highlight');
        await expect(region.getByRole('button',{name:'Older summaries',exact:true})).toBeDisabled();
        expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    }finally{await context.close();}
});


test('recaps show explicit previous-match context, refresh to current facts and upgrade to AI',async({browser})=>{
    const context=await browser.newContext({viewport:{width:375,height:812}});
    try{
        const page=await context.newPage();let current=false;
        const requestedMatch={matchId:'demo',team1:'Delhi Capitals',team2:'Rajasthan Royals',status:'live'};
        await page.route('**/api/matches/demo/summaries*',route=>route.fulfill({json:{
            summaries:[{inningsId:current?501:401,innings:1,displayInnings:1,matchId:current?'demo':'previous',source:current?'scorecard':'ai',highlights:current?['Current scorecard score','Current scorecard batter','Current scorecard bowler']:['Previous score highlight','Previous batter highlight','Previous over highlight']}],pending:current?1:0,nextBefore:null,requestedMatch,
            context:current?{...requestedMatch,previousMatch:false}:{matchId:'previous',team1:'Previous One',team2:'Previous Two',previousMatch:true}
        }}));
        await page.goto(origin);const region=page.getByRole('region',{name:'Innings highlights',exact:true});
        await expect(region.getByRole('status',{name:'Recap match'})).toContainText('Previous completed match');
        await expect(region).toContainText('Previous One vs Previous Two');await expect(region).toContainText('Previous batter highlight');
        current=true;await region.getByRole('button',{name:'Latest summaries',exact:true}).click();
        await expect(region.getByRole('status',{name:'Recap match'})).toContainText('Current match');await expect(region).toContainText('Scorecard recap');await expect(region).toContainText('Current scorecard batter');
        await expect(region).not.toContainText('Previous batter highlight');
        await page.evaluate(()=>window.dispatchEvent(new CustomEvent('match-event',{detail:{type:'innings_summary',matchId:'demo',inningsId:501,innings:1,source:'ai',highlights:['AI current score','AI current batter','AI current bowler']}})));
        await expect(region.getByRole('article')).toHaveCount(1);await expect(region).toContainText('AI current batter');await expect(region.getByRole('article')).toContainText('AI recap');
        await expect(region.getByRole('article')).not.toContainText('Current scorecard batter');
        expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    }finally{await context.close();}
});

test('prediction standings show top fans once and expand the full ranking',async({browser})=>{
    const context=await browser.newContext({viewport:{width:375,height:812}});
    try{
        const page=await context.newPage();
        await page.route('**/api/matches/demo/leaderboard',route=>route.fulfill({json:{entries:[{user_id:1,name:'Fan One',rank:1,points:10},{user_id:2,name:'Fan Two',rank:2,points:3}]}}));
        await page.goto(origin);const panel=page.getByRole('region',{name:'Predict the next over',exact:true});
        await expect(panel.getByRole('list',{name:'Top three fans'}).getByRole('listitem')).toHaveCount(2);
        await expect(panel.getByRole('list',{name:'Live leaderboard'})).toHaveCount(0);
        await panel.getByText('View full leaderboard (2 fans)',{exact:true}).click();
        await expect(panel.getByRole('list',{name:'Live leaderboard'}).getByRole('listitem')).toHaveCount(2);
        await panel.getByRole('button',{name:'Sign in to predict',exact:true}).click();await expect(page.locator('.auth-dialog')).toBeVisible();
        expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    }finally{await context.close();}
});

test('wicket notification permission requires explicit opt-in and disable removes the browser subscription',async({browser})=>{
    const context=await browser.newContext({viewport:{width:320,height:812}});
    try{
        await context.addInitScript(()=>{
            window.pushPermissionCalls=0;window.pushSubscribeCalls=0;let subscription=null;
            Object.defineProperty(Notification,'requestPermission',{value:async()=>{window.pushPermissionCalls++;return 'granted';}});
            const manager={getSubscription:async()=>subscription,subscribe:async()=>{window.pushSubscribeCalls++;subscription={toJSON:()=>({endpoint:'https://fcm.googleapis.com/fcm/send/browser-fixture',keys:{auth:'fixture',p256dh:'fixture'}}),unsubscribe:async()=>{subscription=null;return true;}};return subscription;}};
            window.deviceTests=[];
            Object.defineProperty(navigator.serviceWorker,'getRegistration',{value:async()=>({active:{state:'activated'},pushManager:manager,showNotification:async(title,options)=>window.deviceTests.push({title,options})})});
        });
        const page=await context.newPage();let removed=false;
        await page.route('**/api/matches/demo/push/config',route=>route.fulfill({json:{enabled:true,publicKey:Buffer.alloc(65,4).toString('base64url')}}));
        await page.route('**/api/matches/demo/push/subscriptions**',route=>{
            if(route.request().method()==='DELETE'){removed=true;return route.fulfill({status:204});}
            if(route.request().method()==='GET')return route.fulfill({json:{active:false}});
            return route.fulfill({status:201,json:{id:'00000000-0000-4000-a000-000000000001'}});
        });
        await page.goto(origin);const region=page.getByRole('region',{name:'Wicket notifications',exact:true});
        await region.getByRole('button',{name:'Send test notification',exact:true}).click();
        await expect(region.getByRole('status',{name:'Device notification test'})).toContainText('does not confirm background wicket delivery');
        expect(await page.evaluate(()=>window.deviceTests.length)).toBe(1);
        await page.evaluate(()=>{window.pushPermissionCalls=0;});
        await expect(region.getByRole('button',{name:'Enable wicket notifications'})).toBeDisabled();
        expect(await page.evaluate(()=>window.pushPermissionCalls)).toBe(0);
        await page.getByRole('button',{name:'Sign in',exact:true}).click();await page.getByLabel('Email',{exact:true}).fill('browser0@example.test');await page.getByLabel('Password',{exact:true}).fill('Browser acceptance password 123!');await page.locator('.auth-dialog').getByRole('button',{name:'Sign in',exact:true}).click();
        await expect(region.getByRole('button',{name:'Enable wicket notifications'})).toBeEnabled();
        expect(await page.evaluate(()=>window.pushPermissionCalls)).toBe(0);
        await region.getByRole('button',{name:'Enable wicket notifications'}).click();
        await expect(region.getByRole('status',{name:'Notification preference'})).toHaveText('This browser is subscribed.');
        expect(await page.evaluate(()=>({permissions:window.pushPermissionCalls,subscriptions:window.pushSubscribeCalls}))).toEqual({permissions:1,subscriptions:1});
        await page.getByRole('button',{name:'Sign out',exact:true}).click();
        await region.getByRole('button',{name:'Sign in to enable alerts',exact:true}).click();
        await expect(page.locator('.auth-dialog')).toBeVisible();
        await page.getByLabel('Email',{exact:true}).fill('browser0@example.test');await page.getByLabel('Password',{exact:true}).fill('Browser acceptance password 123!');await page.locator('.auth-dialog').getByRole('button',{name:'Sign in',exact:true}).click();
        await expect(region.getByRole('status',{name:'Notification preference'})).toHaveText('Notifications are off.');
        await region.getByRole('button',{name:'Enable wicket notifications'}).click();
        await expect(region.getByRole('status',{name:'Notification preference'})).toHaveText('This browser is subscribed.');
        await region.getByRole('button',{name:'Disable wicket notifications'}).click();
        await expect(region.getByRole('status',{name:'Notification preference'})).toHaveText('Notifications are off.');expect(removed).toBe(true);
        expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    }finally{await context.close();}
});


test('failed browser push setup shows recovery and in-app alerts receive only future committed wickets',async({browser})=>{
    const context=await browser.newContext({viewport:{width:375,height:812}});const owner=await openProducer(db);expect(Boolean(owner)).toBe(true);
    try{
        await context.addInitScript(()=>{
            window.pushServiceAvailable=false;window.pushSubscribeCalls=0;let subscription=null;
            Object.defineProperty(navigator,'brave',{value:{isBrave:async()=>true}});
            Object.defineProperty(Notification,'requestPermission',{value:async()=> 'granted'});
            const manager={getSubscription:async()=>subscription,subscribe:async()=>{
                window.pushSubscribeCalls++;if(!window.pushServiceAvailable)throw new DOMException('Registration failed - push service error','AbortError');
                subscription={toJSON:()=>({endpoint:'https://fcm.googleapis.com/fcm/send/recovery-fixture',keys:{auth:'fixture',p256dh:'fixture'}}),unsubscribe:async()=>{subscription=null;return true;}};return subscription;
            }};
            Object.defineProperty(navigator.serviceWorker,'getRegistration',{value:async()=>({active:{state:'activated'},pushManager:manager,showNotification:async()=>{}})});
        });
        const page=await context.newPage();let subscriptionsPosted=0;
        await page.route('**/api/matches/demo/push/config',route=>route.fulfill({json:{enabled:true,publicKey:Buffer.alloc(65,4).toString('base64url')}}));
        await page.route('**/api/matches/demo/push/subscriptions**',route=>{
            if(route.request().method()==='POST'){subscriptionsPosted++;return route.fulfill({status:201,json:{id:'00000000-0000-4000-a000-000000000002'}});}
            return route.fulfill({json:{active:false}});
        });
        await page.goto(origin);await page.getByRole('button',{name:'Sign in',exact:true}).click();
        await page.getByLabel('Email',{exact:true}).fill('browser0@example.test');await page.getByLabel('Password',{exact:true}).fill('Browser acceptance password 123!');await page.locator('.auth-dialog').getByRole('button',{name:'Sign in',exact:true}).click();
        const region=page.getByRole('region',{name:'Wicket notifications',exact:true});
        await region.getByRole('button',{name:'Enable wicket notifications',exact:true}).click();
        await expect(region.getByRole('alert')).toContainText('Your browser could not connect to its push service');
        await expect(region.getByRole('alert')).toContainText('Use Google services for push messaging');
        await expect(region.getByRole('button',{name:'Retry alert setup',exact:true})).toBeEnabled();
        expect(subscriptionsPosted).toBe(0);expect(await page.evaluate(()=>window.pushSubscribeCalls)).toBe(2);
        await region.getByRole('button',{name:'Enable in-app wicket alerts',exact:true}).click();
        await expect(region.getByRole('status',{name:'Notification preference'})).toHaveText('In-app alerts are on while this page is open.');
        const baseline=Number((await db.query("SELECT last_seq FROM matches WHERE public_id='demo'")).rows[0].last_seq);
        await page.evaluate(seq=>window.dispatchEvent(new CustomEvent('match-ball',{detail:{matchId:'demo',seq,wicket:true,striker:'Old replay wicket',score:{runs:1,wickets:1,overs:'0.1'}}})),baseline);
        await expect(page.getByRole('alert',{name:'Wicket alert',exact:true})).toHaveCount(0);
        let ball;for(let i=0;i<150;i++){ball=await owner.step();if(ball.wicket)break;}
        expect(ball.wicket).toBe(true);expect(ball.seq).toBeGreaterThan(baseline);
        await expect(page.getByRole('alert',{name:'Wicket alert',exact:true})).toContainText(ball.striker);
        await expect(page.getByRole('alert',{name:'Wicket alert',exact:true})).toContainText(`${ball.score.runs}/${ball.score.wickets}`);
        expect(subscriptionsPosted).toBe(0);await expect(region.getByText('Background alerts enabled',{exact:true})).toHaveCount(0);
        await page.getByRole('button',{name:'Dismiss wicket alert',exact:true}).click();
        await page.evaluate(()=>{window.pushServiceAvailable=true;});
        await region.getByRole('button',{name:'Enable wicket notifications',exact:true}).click();
        await expect(region.getByRole('status',{name:'Notification preference'})).toHaveText('This browser is subscribed.');expect(subscriptionsPosted).toBe(1);
        await region.getByRole('button',{name:'Disable in-app wicket alerts',exact:true}).click();
        expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    }finally{await owner.close();await context.close();}
});


test('next-up fixture controls queue, cancel and start automatically without rotation',async({browser})=>{
    test.setTimeout(60000);
    const password='Queue operator acceptance 123!';
    await db.query("INSERT INTO users(username,name,email,password_hash,role) VALUES ('Queue operator','Queue operator','queue-operator@example.test',$1,'admin')",[await hashPassword(password)]);
    const teams=(await db.query("SELECT team1_id,team2_id FROM matches WHERE public_id='demo'")).rows[0];
    const ids=[];
    for(const venue of ['Paused current fixture','Next-up chosen fixture'])ids.push((await db.query('INSERT INTO matches(team1_id,team2_id,max_overs,venue) VALUES ($1,$2,1,$3) RETURNING id',[teams.team1_id,teams.team2_id,venue])).rows[0].id);
    const [current,next]=ids;
    await inTransaction(db,async client=>{await controlFixtureSimulation(client,current,'start');await controlFixtureSimulation(client,current,'pause');});
    const admin=await browser.newContext({viewport:{width:375,height:900}}),fans=await browser.newContext();let worker;
    try{
        const fan=await fans.newPage();await fan.goto(origin);
        const page=await admin.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.name));await page.goto(origin+'/admin');
        await page.getByRole('button',{name:'Sign in',exact:true}).click();
        await page.getByLabel('Email',{exact:true}).fill('queue-operator@example.test');await page.getByLabel('Password',{exact:true}).fill(password);
        await page.locator('.auth-dialog').getByRole('button',{name:'Sign in',exact:true}).click();await page.getByRole('button',{name:'Fixtures',exact:true}).click();
        const controls=page.getByLabel(`Simulation controls for fixture ${next}`);
        await expect(controls.getByText('Squads ready',{exact:true})).toBeVisible();await expect(controls.getByRole('button',{name:'Prepare simulation squads',exact:true})).toHaveCount(0);
        await expect(controls.getByRole('button',{name:'Queue next',exact:true})).toBeEnabled();
        let releaseQueue,holdQueue=true;const queueGate=new Promise(resolve=>{releaseQueue=resolve;});
        await page.route(`**/api/admin/fixtures/${next}/simulation`,async route=>{if(holdQueue){holdQueue=false;await queueGate;}await route.continue();});
        await controls.getByRole('button',{name:'Queue next',exact:true}).click();
        try{await expect(controls.getByRole('button',{name:/^Updating fixture/})).toBeDisabled();}finally{releaseQueue();}
        await expect(controls.getByText('Queued #1',{exact:true})).toBeVisible();
        expect((await db.query('SELECT simulation_queued_at FROM matches WHERE id=$1',[next])).rows[0].simulation_queued_at).not.toBeNull();
        expect((await db.query('SELECT enabled FROM match_rotation')).rows[0].enabled).toBe(false);
        for(const width of [320,375,1440]){await page.setViewportSize({width,height:900});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);}
        const axe=await new AxeBuilder({page}).include('.admin-fixture-controls').withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();expect(axe.violations).toEqual([]);
        await page.screenshot({path:test.info().outputPath('next-up-queued.png'),fullPage:true});
        await controls.getByRole('button',{name:'Cancel queue',exact:true}).click();await expect(controls.getByRole('button',{name:'Queue next',exact:true})).toBeEnabled();
        expect((await db.query('SELECT simulation_queued_at FROM matches WHERE id=$1',[next])).rows[0].simulation_queued_at).toBeNull();
        await controls.getByRole('button',{name:'Queue next',exact:true}).click();await expect(controls.getByText('Queued #1',{exact:true})).toBeVisible();
        await inTransaction(db,client=>controlFixtureSimulation(client,current,'start'));
        const owner=await openProducer(db,current);expect(Boolean(owner)).toBe(true);
        try{let steps=0;while((await db.query('SELECT status FROM matches WHERE id=$1',[current])).rows[0].status!=='completed'){expect(++steps).toBeLessThan(100);await owner.step();}}finally{await owner.close();}
        worker=spawn(process.execPath,[fileURLToPath(new URL('../../src/workers/simulator.mjs',import.meta.url))],{windowsHide:true,stdio:'ignore',env:{...process.env,PGOPTIONS:`-c search_path=${schema}`,SIMULATOR_INTERVAL_MS:'1000'}});
        await expect(controls.getByRole('button',{name:'Pause simulation',exact:true})).toBeVisible({timeout:15000});
        const card=fan.locator(`[data-match-id="${next}"]`);await expect(card).toContainText('LIVE MATCH');await expect(card.locator('.card-score')).toContainText(/\d+\/\d+/);
        await controls.getByRole('button',{name:'Pause simulation',exact:true}).click();await expect(controls.getByRole('button',{name:'Resume simulation',exact:true})).toBeVisible();
        const paused=Number((await db.query('SELECT last_seq FROM matches WHERE id=$1',[next])).rows[0].last_seq);await delay(1400);expect(Number((await db.query('SELECT last_seq FROM matches WHERE id=$1',[next])).rows[0].last_seq)).toBe(paused);
        await controls.getByRole('button',{name:'Resume simulation',exact:true}).click();await expect.poll(async()=>Number((await db.query('SELECT last_seq FROM matches WHERE id=$1',[next])).rows[0].last_seq)).toBeGreaterThan(paused);
        expect(errors).toEqual([]);
    }finally{if(worker?.exitCode===null){const ended=once(worker,'exit');worker.kill();await ended;}await db.query('UPDATE matches SET is_test=TRUE,simulation_enabled=FALSE,simulation_queued_at=NULL WHERE id=ANY($1::int[])',[ids]);await admin.close();await fans.close();}
});


test('database outage loads an honest public shell, preserves saved scores and recovers',async({browser})=>{
    const owner=await openProducer(db);expect(Boolean(owner)).toBe(true);try{await owner.step();}finally{await owner.close();}
    const context=await browser.newContext({viewport:{width:375,height:900}});
    try{
        const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.name));let unavailable=true;
        await page.route('**/api/**',route=>unavailable?route.fulfill({status:503,headers:{'Retry-After':'60'},json:{detail:'Live match data is temporarily unavailable.',code:'DATABASE_UNAVAILABLE'}}):route.continue());
        await page.goto(origin);
        const notice=page.getByRole('region',{name:'Match service status'}).or(page.getByRole('status').filter({hasText:'Live match data is temporarily unavailable'}));
        await expect(page.getByRole('heading',{name:'Live match data is temporarily unavailable',exact:true})).toBeVisible();
        await expect(page.getByRole('button',{name:'Check connection',exact:true})).toBeEnabled();
        await expect(page.getByRole('region',{name:'Featured match'}).locator('.score h2')).toHaveCount(0);
        unavailable=false;await page.getByRole('button',{name:'Check connection',exact:true}).click();
        await expect(page.getByRole('heading',{name:'Live match data is temporarily unavailable',exact:true})).toHaveCount(0);
        await expect(page.getByRole('region',{name:'Featured match'}).locator('.score h2')).toHaveText(/\d+\/\d+/);
        await expect.poll(()=>page.evaluate(()=>Boolean(localStorage.getItem('krikbuzz.public.demo.v1')))).toBe(true);
        unavailable=true;await page.evaluate(()=>window.dispatchEvent(new Event('fixtures-changed')));
        await expect(page.getByRole('heading',{name:'Live match data is temporarily unavailable',exact:true})).toBeVisible();
        await expect(page.getByRole('complementary',{name:'Current demo score'})).toContainText('Saved score',{ignoreCase:true,timeout:10000});
        expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
        expect(errors).toEqual([]);expect(await notice.count()).toBeGreaterThan(0);
    }finally{await context.close();}
});
