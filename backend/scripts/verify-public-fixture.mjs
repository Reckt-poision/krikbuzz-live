import {readFileSync,writeFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {parse} from 'dotenv';
import pg from 'pg';
import {chromium,expect} from '@playwright/test';
import {databaseOptions} from '../src/config/databaseOptions.mjs';

const origin='https://krikbuzz-live-arena.vercel.app',tag=`Q${randomBytes(3).toString('hex')}`;
const report={origin,status:'RUNNING',mode:'real public fixture lifecycle; test records preserved',tag};
const browser=await chromium.launch(),context=await browser.newContext(),fans=await browser.newContext();
let token,matchId,teamIds=[];
async function api(path,data){const r=await fetch(origin+'/api/'+path,{method:data?'POST':'GET',headers:{...(data?{'Content-Type':'application/json'}:{}),...(token?{Authorization:`Bearer ${token}`}:{})},...(data?{body:JSON.stringify(data)}:{}),signal:AbortSignal.timeout(15000)});if(!r.ok)throw new Error(`PUBLIC_FIXTURE_HTTP_${r.status}`);return r.json();}
try{
    const saved=JSON.parse(readFileSync(new URL('../../.vercel/admin-access.json',import.meta.url),'utf8'));
    const admin=await context.newPage(),fan=await fans.newPage();await fan.goto(origin);await admin.goto(origin+'/admin');
    await admin.getByRole('button',{name:'Sign in',exact:true}).click();await admin.getByLabel('Email',{exact:true}).fill(saved.email);await admin.getByLabel('Password',{exact:true}).fill(saved.password);
    const authenticated=admin.waitForResponse(r=>r.url().endsWith('/auth/login')&&r.status()===200);
    await admin.locator('.auth-dialog').getByRole('button',{name:'Sign in',exact:true}).click();token=(await(await authenticated).json()).token;
    for(const suffix of ['A','B'])teamIds.push((await api('admin/teams',{name:`Verification ${tag} ${suffix}`,short_name:tag+suffix})).team.id);
    matchId=(await api('admin/fixtures',{team1_id:teamIds[0],team2_id:teamIds[1],venue:`Verification ${tag}`,max_overs:1})).match.id;
    report.matchId=matchId;
    const card=fan.locator(`[data-match-id="${matchId}"]`);await expect(card).toBeVisible({timeout:15000});await expect(card).toContainText('UPCOMING');report.existingFanSawNewFixture=true;
    await admin.getByRole('button',{name:'Fixtures',exact:true}).click();
    const item=admin.locator('.admin-management li').filter({hasText:`Verification ${tag} A v Verification ${tag} B`});
    await item.getByRole('button',{name:'Prepare simulation squads',exact:true}).click();await expect(item.getByText(/Squads: 11\/11 and 11\/11/)).toBeVisible();report.squadsPrepared=true;
    await item.getByRole('button',{name:'Start simulation',exact:true}).click();await expect(item.getByRole('button',{name:'Pause simulation',exact:true})).toBeVisible();await expect(card).toContainText('LIVE MATCH',{timeout:15000});
    await card.getByRole('button',{name:/View Scorecard/}).click();const live=fan.getByRole('dialog').getByRole('region',{name:'Fixture live scorecard'});await expect(live).toBeVisible();await expect(live.getByRole('status',{name:'Fixture connection'})).toHaveText('Fixture stream LIVE',{timeout:15000});
    await expect.poll(()=>live.getByRole('list',{name:'Fixture recent deliveries'}).getByRole('listitem').count()).toBeGreaterThan(0);report.liveScoreAndStreamVisible=true;
    await expect(live.getByRole('table',{name:'Batting',exact:true})).toBeVisible();
    await expect(live.getByRole('table',{name:'Batting',exact:true}).getByRole('row')).toHaveCount(12);
    await expect(live.getByRole('table',{name:'Bowling',exact:true})).toBeVisible();report.playerScorecardVisible=true;
    await item.getByRole('button',{name:'Pause simulation',exact:true}).click();await expect(item.getByRole('button',{name:'Resume simulation',exact:true})).toBeVisible();
    const paused=Number((await api(`matches/${matchId}`)).match.last_seq);await delay(2500);report.pausePreservedSeq=Number((await api(`matches/${matchId}`)).match.last_seq)===paused;
    await item.getByRole('button',{name:'Resume simulation',exact:true}).click();
    const deadline=Date.now()+80000;let snapshot;
    do{snapshot=await api(`matches/${matchId}`);if(snapshot.match.status==='completed')break;await delay(1000);}while(Date.now()<deadline);
    report.finished=snapshot.match.status==='completed';report.lastSeq=snapshot.match.last_seq;report.resumed=Number(snapshot.match.last_seq)>paused;
    const result=await api(`matches/${matchId}/result`);report.resultAvailable=result.result_available===true;report.inningsCount=result.innings?.length;
    const balls=(await api(`matches/${matchId}/balls?since=0`)).balls;report.orderedExactlyOnce=balls.length===report.lastSeq&&balls.every((ball,i)=>ball.seq===i+1&&ball.matchId===String(matchId));
    await admin.setViewportSize({width:375,height:812});report.noMobileOverflow=await admin.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
    await admin.screenshot({path:fileURLToPath(new URL('../load-results/public-fixture-controls.png',import.meta.url)),fullPage:true});
    report.status=report.finished&&report.resultAvailable&&report.inningsCount===2&&report.orderedExactlyOnce&&report.pausePreservedSeq&&report.resumed&&report.noMobileOverflow?'PASSED':'FAILED';if(report.status!=='PASSED')process.exitCode=1;
}catch(error){report.status='FAILED';report.category=/^[A-Z0-9_]+$/.test(error.message)?error.message:error.name;process.exitCode=1;}
finally{
    // Hide only this newly-created verification fixture; retain all its records.
    if(matchId){let db;try{
        db=new pg.Pool({...databaseOptions(parse(readFileSync(new URL('../../.vercel/production.env',import.meta.url)))),max:1});
        const result=await db.query('UPDATE matches SET is_test=TRUE,simulation_enabled=FALSE WHERE id=$1 AND team1_id=$2 AND team2_id=$3 AND venue=$4 RETURNING id',[matchId,...teamIds,`Verification ${tag}`]);
        report.verificationFixtureHidden=result.rowCount===1;
    }catch{report.cleanup='VERIFICATION_FIXTURE_FLAG_PENDING';process.exitCode=1;}finally{await db?.end();}}
    await Promise.allSettled([context.close(),fans.close()]);await browser.close();report.finishedAt=new Date().toISOString();
    writeFileSync(new URL('../../docs/final-public-fixture-report.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
}
