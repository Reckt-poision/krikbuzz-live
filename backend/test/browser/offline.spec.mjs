import {test,expect} from '@playwright/test';
import {randomBytes} from 'node:crypto';
import {spawn,spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import {writeFile,mkdir} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import pg from 'pg';
import '../../src/config/db.mjs';
import {databaseOptions} from '../../src/config/databaseOptions.mjs';
import {inTransaction,applyMigrations} from '../../src/services/migrations.mjs';
import {seedDemo} from '../../src/services/seedDemo.mjs';
import {openProducer} from '../../src/services/demoProducer.mjs';
import {hashPassword} from '../../src/auth/security.mjs';
import {controlFixtureSimulation} from '../../src/services/fixtureSimulation.mjs';

let schema,db,owner,server;
// Playwright may reuse a worker across files whose afterAll closes its pool.
// This fixture owns its connection pool independently of other browser suites.
const pool=new pg.Pool(databaseOptions(process.env));
const port=16600,origin=`http://127.0.0.1:${port}`;
test.beforeAll(async()=>{
    const build=spawnSync(process.execPath,[fileURLToPath(new URL('../../../frontend/node_modules/vite/bin/vite.js',import.meta.url)),'build'],{cwd:fileURLToPath(new URL('../../../frontend/',import.meta.url)),windowsHide:true,stdio:'ignore'});
    expect(build.status,'Production PWA build must succeed').toBe(0);
    const {createServer}=await import('node:net');const probe=createServer();probe.listen(port,'127.0.0.1');await once(probe,'listening');await new Promise(resolve=>probe.close(resolve));
    schema=`offline_test_${randomBytes(12).toString('hex')}`;await pool.query(`CREATE SCHEMA ${schema}`);
    db=new pg.Pool({host:process.env.DB_HOST,port:Number(process.env.DB_PORT)||5432,database:process.env.DB_NAME,user:process.env.DB_USER,password:process.env.DB_PASSWORD,options:`-c search_path=${schema}`});
    await inTransaction(db,applyMigrations);
    await db.query("SELECT setval(pg_get_serial_sequence('matches','id'),$1,false)",[500000000+Math.floor(Math.random()*100000000)]);
    await inTransaction(db,seedDemo);owner=await openProducer(db);expect(Boolean(owner)).toBe(true);
    for(let i=0;i<12;i++)await owner.step();
    await db.query("INSERT INTO users(username,name,email,password_hash) VALUES ('Offline fan','Offline fan','offline-fan@example.test',$1)",[await hashPassword('Offline fixture password 123!')]);
    server=spawn(process.execPath,[fileURLToPath(new URL('../../src/server.mjs',import.meta.url))],{windowsHide:true,stdio:'ignore',env:{...process.env,PGOPTIONS:`-c search_path=${schema}`,PORT:String(port),ALLOWED_ORIGINS:origin,JWT_SECRET:randomBytes(48).toString('hex'),FRONTEND_DIST:fileURLToPath(new URL('../../../frontend/dist/',import.meta.url))}});
    for(let i=0;i<100;i++){try{if((await fetch(`${origin}/api/health`)).ok)return;}catch{/* Starting. */}await delay(100);}
    throw new Error('Isolated production API did not start');
});
test.afterAll(async()=>{
    if(server?.exitCode===null&&server.signalCode===null){const exited=once(server,'exit');server.kill();await exited;}
    await owner?.close();await db?.end();if(schema)await pool.query(`DROP SCHEMA ${schema} CASCADE`);await pool.end();
});

test('production PWA reloads saved public scorecard offline and replays every missed delivery',async({browser})=>{
    const context=await browser.newContext({viewport:{width:375,height:812}});
    try{
        const page=await context.newPage();
        await context.addInitScript(()=>{window.offlineAccepted=[];window.addEventListener('match-ball',event=>window.offlineAccepted.push(event.detail.seq));});
        await page.goto(origin);
        await expect(page.getByText('WebSocket LIVE',{exact:true})).toBeVisible();
        await page.waitForFunction(()=>navigator.serviceWorker.controller&&JSON.parse(localStorage.getItem('krikbuzz.public.demo.v1'))?.scorecard?.scorecard?.length>0);
        const initial=await page.evaluate(()=>JSON.parse(localStorage.getItem('krikbuzz.public.demo.v1')));
        expect(initial.match.last_seq).toBe(12);
        const login=page.waitForResponse(response=>response.url().endsWith('/auth/login')&&response.status()===200);
        await page.getByRole('button',{name:'Sign in',exact:true}).click();
        await page.getByLabel('Email',{exact:true}).fill('offline-fan@example.test');await page.getByLabel('Password',{exact:true}).fill('Offline fixture password 123!');
        await page.locator('.auth-dialog').getByRole('button',{name:'Sign in',exact:true}).click();const token=(await (await login).json()).token;
        await expect(page.getByRole('button',{name:'Sign out',exact:true})).toBeVisible();
        const privacy=await page.evaluate(async token=>{
            const keys=[];let privateContent=false;
            for(const name of await caches.keys())for(const request of await (await caches.open(name)).keys()){
                keys.push(new URL(request.url).pathname);const response=await (await caches.open(name)).match(request);const text=await response.text();if(text.includes(token)||text.includes('offline-fan@example.test'))privateContent=true;
            }
            const localValues=Object.values(localStorage).join(' ');return {keys,privateContent,localPrivate:localValues.includes(token)||localValues.includes('offline-fan@example.test')};
        },token);
        expect(privacy.keys.some(key=>key.startsWith('/api/'))).toBe(false);expect(privacy.privateContent).toBe(false);expect(privacy.localPrivate).toBe(false);
        const session=await context.newCDPSession(page);const installability=await session.send('Page.getInstallabilityErrors');
        await context.setOffline(true);
        await expect(page.getByText('Saved score · Not live',{exact:true})).toBeVisible();
        for(let i=0;i<5;i++)await owner.step();
        await page.reload();
        const savedCard=page.getByRole('region',{name:'Saved public scorecard',exact:true});await expect(savedCard).toBeVisible();
        await expect(savedCard).toContainText(`${initial.scorecard.summary.total_runs}/${initial.scorecard.summary.wickets}`);
        await expect(page.getByText('Saved score · Not live',{exact:true})).toBeVisible();
        await expect(page.getByLabel('Your question',{exact:true})).toBeDisabled();
        await expect(page.getByRole('button',{name:'Ask question',exact:true})).toBeDisabled();
        await expect(page.getByRole('list',{name:'Ball commentary'}).getByRole('listitem')).toHaveCount(12);
        expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
        await context.setOffline(false);
        await expect(page.getByText('WebSocket LIVE',{exact:true})).toBeVisible({timeout:10000});
        await expect.poll(()=>page.evaluate(()=>window.offlineAccepted.length)).toBe(5);
        expect(await page.evaluate(()=>window.offlineAccepted)).toEqual([13,14,15,16,17]);
        await expect(page.getByRole('region',{name:'Saved public scorecard',exact:true})).toHaveCount(0);
        await page.waitForFunction(()=>JSON.parse(localStorage.getItem('krikbuzz.public.demo.v1'))?.match?.last_seq===17);
        const final=await page.evaluate(()=>JSON.parse(localStorage.getItem('krikbuzz.public.demo.v1')));
        const stored=(await db.query("SELECT game_state FROM matches WHERE public_id='demo'")).rows[0].game_state;
        expect(final.match.score.runs).toBe(stored.runs);expect(final.match.score.wickets).toBe(stored.wickets);
        const report={status:'VERIFIED native production-build offline/recovery',environment:'isolated local Chromium + PostgreSQL; not public/mobile-device acceptance',cachedSeq:12,recoveredSequences:[13,14,15,16,17],duplicates:0,missing:0,publicScorecardVisible:true,recentDeliveriesVisible:12,privateCacheEntries:0,installabilityErrors:installability.installabilityErrors,finishedAt:new Date().toISOString()};
        await mkdir(new URL('../../load-results/',import.meta.url),{recursive:true});await writeFile(new URL('../../load-results/offline-pwa.json',import.meta.url),JSON.stringify(report,null,2));
    }finally{await context.close();}
});


test('custom match questions use selected data and its scorecard reloads offline',async({browser})=>{
    const fixture=(await db.query("INSERT INTO matches(team1_id,team2_id,venue,max_overs) SELECT team1_id,team2_id,'Offline custom fixture',5 FROM matches WHERE public_id='demo' RETURNING id")).rows[0];
    await inTransaction(db,client=>controlFixtureSimulation(client,fixture.id,'start'));
    const customOwner=await openProducer(db,fixture.id);expect(Boolean(customOwner)).toBe(true);
    const context=await browser.newContext({viewport:{width:390,height:844}});
    try{
        for(let i=0;i<8;i++)await customOwner.step();
        const page=await context.newPage();await page.goto(origin);
        await page.waitForFunction(()=>navigator.serviceWorker.controller);
        const card=page.locator(`[data-match-id="${fixture.id}"]`);await expect(card).toBeVisible();
        await card.getByRole('button',{name:/View Scorecard/}).click();
        let live=page.getByRole('dialog').getByRole('region',{name:'Fixture live scorecard'});
        await expect(live.getByRole('table',{name:'Batting',exact:true})).toBeVisible();
        await page.waitForFunction(id=>JSON.parse(localStorage.getItem('krikbuzz.public.fixtures.v1')||'[]').some(entry=>entry.match.id===String(id)),fixture.id);
        await page.getByRole('button',{name:'Close match details',exact:true}).click();
        await page.getByRole('combobox',{name:'Interactive match',exact:true}).selectOption(String(fixture.id));
        let asked=false;await page.route(`**/api/matches/${fixture.id}/ask`,route=>{asked=true;return route.fulfill({json:{answer:'Selected custom fixture answer'}});});
        await page.getByLabel('Transcribed question preview').fill('What is the score?');await page.getByRole('button',{name:'Use transcript',exact:true}).click();
        await page.getByRole('button',{name:'Ask question',exact:true}).click();await expect(page.getByRole('status',{name:'Match answer'})).toHaveText('Selected custom fixture answer');expect(asked).toBe(true);
        await context.setOffline(true);await page.reload();
        const savedCard=page.locator(`[data-match-id="${fixture.id}"]`);await expect(savedCard).toContainText('SAVED SCORE');
        await savedCard.getByRole('button',{name:/View Scorecard/}).click();
        live=page.getByRole('dialog').getByRole('region',{name:'Fixture live scorecard'});
        await expect(live.getByRole('status',{name:'Fixture connection'})).toContainText('Saved public scorecard, not live');
        await expect(live.getByRole('table',{name:'Batting',exact:true})).toBeVisible();await expect(live.getByRole('button',{name:'Refresh figures',exact:true})).toBeDisabled();
        for(let i=0;i<3;i++)await customOwner.step();
        await context.setOffline(false);
        await expect(live.getByRole('status',{name:'Fixture connection'})).toHaveText('Fixture stream LIVE',{timeout:15000});
        await expect(live.getByRole('list',{name:'Fixture recent deliveries'})).toContainText('#11');
        expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    }finally{await customOwner.close();await context.close();}
});

test('production service worker deduplicates wicket push receipts and opens the live match',async({browser})=>{
    const context=await browser.newContext({permissions:['notifications']});
    try{
        const page=await context.newPage();await page.goto(origin);
        await page.waitForFunction(()=>navigator.serviceWorker.controller);
        const worker=context.serviceWorkers()[0];expect(Boolean(worker)).toBe(true);
        const accepted=await worker.evaluate(async()=>{
            const shown=[];let opened=0;const original=self.registration.showNotification.bind(self.registration);
            self.registration.showNotification=async(title,options)=>{shown.push({title,...options});};
            self.clients.matchAll=async()=>[];self.clients.openWindow=async url=>{if(url==='/')opened++;};
            // Deliver real PushEvent objects through the installed worker handler.
            async function push(eventId){
                const e=new PushEvent('push',{data:JSON.stringify({eventId,body:'Stored batter is out. Score 12/1 after 1.0 overs.'})});
                let done;Object.defineProperty(e,'waitUntil',{value:p=>{done=p;}});self.dispatchEvent(e);await done;
            }
            await push('wicket-8-20');await push('wicket-8-20');await push('wicket-8-19');
            const click=new Event('notificationclick');Object.defineProperty(click,'notification',{value:{close(){},data:{url:'https://untrusted.example'}}});
            let clicked;Object.defineProperty(click,'waitUntil',{value:p=>{clicked=p;}});self.dispatchEvent(click);await clicked;
            self.registration.showNotification=original;
            return {shown,opened};
        });
        expect(accepted.shown).toHaveLength(2);
        expect(accepted.shown.map(n=>n.tag)).toEqual(['wicket-8-20','wicket-8-19']);
        expect(accepted.shown.every(n=>n.silent!==true&&n.data.url==='/')).toBe(true);expect(accepted.opened).toBe(1);
        // A later delivery checks durable receipts before showing the same event.
        const duplicate=await worker.evaluate(async()=>{
            let count=0;self.registration.showNotification=async()=>{count++;};
            const e=new PushEvent('push',{data:JSON.stringify({eventId:'wicket-8-20',body:'Duplicate'})});
            let done;Object.defineProperty(e,'waitUntil',{value:p=>{done=p;}});self.dispatchEvent(e);await done;return count;
        });expect(duplicate).toBe(0);
    }finally{await context.close();}
});
