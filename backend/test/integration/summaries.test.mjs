import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import pg from 'pg';
import WebSocket from 'ws';
import pool from '../../src/config/db.mjs';
import {applyMigrations,inTransaction} from '../../src/services/migrations.mjs';
import {seedDemo} from '../../src/services/seedDemo.mjs';
import {openProducer} from '../../src/services/demoProducer.mjs';
import {runInningsSummaryJob,enqueueCompletedSummaries} from '../../src/services/inningsSummary.mjs';
import {renderSummary} from '../../src/domain/summaryText.mjs';
import {fakeSummary} from '../fixtures/summary.mjs';
import {createHttpApp,installErrorHandlers} from '../../src/http.mjs';
import {createSummaryRouter} from '../../src/routes/summaryRoutes.mjs';
import {createRealtimeHub} from '../../src/services/realtime.mjs';
import {createGemini} from '../../src/services/gemini.mjs';
import {externalTestConfig} from '../../src/config/externalTests.mjs';
import {controlFixtureSimulation} from '../../src/services/fixtureSimulation.mjs';

test.after(()=>pool.end());
async function fixture(t){
    const schema=`summary_test_${randomBytes(12).toString('hex')}`;await pool.query(`CREATE SCHEMA ${schema}`);
    const db=new pg.Pool({host:process.env.DB_HOST,port:Number(process.env.DB_PORT)||5432,database:process.env.DB_NAME,user:process.env.DB_USER,password:process.env.DB_PASSWORD,options:`-c search_path=${schema}`,max:8});
    let owner,hub,server,socket;
    t.after(async()=>{socket?.terminate();await hub?.close();if(server)await new Promise(resolve=>server.close(resolve));await owner?.close();await db.end();await pool.query(`DROP SCHEMA ${schema} CASCADE`);});
    await inTransaction(db,applyMigrations);await db.query("SELECT setval(pg_get_serial_sequence('matches','id'),$1,false)",[200000000+Math.floor(Math.random()*100000000)]);await inTransaction(db,seedDemo);owner=await openProducer(db);assert.ok(owner);
    const messages=[];
    return {db,owner,messages,async finish(){for(let i=0;i<100;i++){const ball=await owner.step();if(ball.inningsComplete)return ball;}throw new Error('Fixture innings did not end');},async serve(){
        const app=createHttpApp();app.use('/api/matches',createSummaryRouter(db));installErrorHandlers(app);server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));hub=createRealtimeHub({server,db,reconcileMs:50});
        socket=new WebSocket(`ws://127.0.0.1:${server.address().port}/ws?matchId=demo&since=0`);socket.on('message',data=>messages.push(JSON.parse(data)));socket.on('error',()=>{});
        const deadline=Date.now()+3000;while(!messages.some(m=>m.type==='ready')&&Date.now()<deadline)await delay(10);assert.ok(messages.some(m=>m.type==='ready'));
        return `http://127.0.0.1:${server.address().port}/api/matches`;
    }};
}

test('innings summaries trigger automatically, fence leases, retry and broadcast exactly three highlights',async t=>{
    const f=await fixture(t),base=await f.serve();let calls=0;
    const provider={async json(instruction,data){calls++;return fakeSummary(data);}};
    const ended=await f.finish();assert.ok(ended.inningsComplete);
    assert.equal((await f.db.query("SELECT COUNT(*)::int AS n FROM ai_jobs WHERE job_type='innings_summary'")).rows[0].n,1);
    assert.equal(await enqueueCompletedSummaries(f.db),0);
    const results=await Promise.all([runInningsSummaryJob(f.db,provider),runInningsSummaryJob(f.db,provider)]);assert.equal(results.filter(Boolean).length,1);assert.equal(calls,1);
    const row=(await f.db.query('SELECT * FROM innings_summaries')).rows[0];assert.equal(row.highlights.length,3);
    assert.deepEqual(renderSummary({highlights:row.templates},row.facts).highlights,row.highlights);
    const deadline=Date.now()+3000;while(!f.messages.some(m=>m.type==='innings_summary')&&Date.now()<deadline)await delay(20);
    const event=f.messages.find(m=>m.type==='innings_summary');assert.equal(event.highlights.length,3);assert.equal(event.innings,1);
    await f.finish();let release,entered;
    const gate=new Promise(resolve=>{release=resolve;}),started=new Promise(resolve=>{entered=resolve;});
    const pending=runInningsSummaryJob(f.db,{async json(instruction,data){entered();await gate;return fakeSummary(data);}});await started;
    let timer;try{const ball=await Promise.race([f.owner.step(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Summary blocked scoring')),2000);})]);assert.ok(ball.seq>ended.seq);}finally{clearTimeout(timer);release();}
    assert.equal(await pending,true);
    await f.finish();let finishOld,oldEntered;
    const oldGate=new Promise(resolve=>{finishOld=resolve;}),oldStarted=new Promise(resolve=>{oldEntered=resolve;});
    const old=runInningsSummaryJob(f.db,{async json(instruction,data){oldEntered();await oldGate;const output=fakeSummary(data);output.highlights[0].template=output.highlights[0].template.replace('finished','ended');return output;}});await oldStarted;
    await f.db.query("UPDATE ai_jobs SET lease_until=clock_timestamp()-INTERVAL '1 second' WHERE job_type='innings_summary' AND status='processing'");
    assert.equal(await runInningsSummaryJob(f.db,provider),true);finishOld();assert.equal(await old,false);
    assert.equal((await f.db.query('SELECT COUNT(*)::int AS n FROM innings_summaries')).rows[0].n,3);
    assert.equal((await f.db.query("SELECT COUNT(*)::int AS n FROM match_events WHERE payload->>'type'='innings_summary'")).rows[0].n,3);
    await f.finish();await assert.rejects(runInningsSummaryJob(f.db,{async json(){return {highlights:[]};}}),/SUMMARY_RETRY/);
    assert.equal((await f.db.query('SELECT COUNT(*)::int AS n FROM innings_summaries')).rows[0].n,3);
    await f.db.query("UPDATE ai_jobs SET available_at=clock_timestamp() WHERE job_type='innings_summary' AND status='pending'");await runInningsSummaryJob(f.db,provider);
    const response=await fetch(`${base}/demo/summaries`);assert.equal(response.status,200);const body=await response.json();assert.equal(body.summaries.length,4);assert.ok(body.summaries.every(s=>s.highlights.length===3));assert.equal(body.pending,0);
    assert.deepEqual((await (await fetch(`${base}/demo/summaries?before=2`)).json()).summaries.map(s=>s.innings),[1]);
    assert.equal((await fetch(`${base}/missing/summaries`)).status,404);assert.equal((await fetch(`${base}/demo/summaries?before=-1`)).status,422);
});

test('completed scorecards appear immediately, previous-match context is explicit and AI upgrades replace factual recaps',async t=>{
    let secondOwner;t.after(()=>secondOwner?.close());
    const f=await fixture(t),base=await f.serve();
    const teams=(await f.db.query("SELECT team1_id,team2_id FROM matches WHERE public_id='demo'")).rows[0];
    async function custom(){const row=(await f.db.query("INSERT INTO matches(team1_id,team2_id,venue,max_overs) VALUES ($1,$2,'Recap fixture',1) RETURNING id",[teams.team1_id,teams.team2_id])).rows[0];await inTransaction(f.db,client=>controlFixtureSimulation(client,row.id,'start'));return row;}
    const first=await custom(),firstOwner=await openProducer(f.db,first.id);
    try{while((await f.db.query('SELECT status FROM matches WHERE id=$1',[first.id])).rows[0].status!=='completed')await firstOwner.step();}finally{await firstOwner.close();}
    const second=await custom();secondOwner=await openProducer(f.db,second.id);
    const read=async path=>(await fetch(base+path)).json();
    const immediate=await read(`/${first.id}/summaries`);assert.equal(immediate.summaries.length,2);assert.equal(immediate.pending,2);
    assert.ok(immediate.summaries.every(s=>s.source==='scorecard'&&s.highlights.length===3));
    assert.equal((await f.db.query('SELECT COUNT(*)::int AS n FROM innings_summaries')).rows[0].n,0,'Factual reads are not stored or presented as AI output');
    const rows=(await f.db.query('SELECT * FROM innings WHERE match_id=$1',[first.id])).rows;
    for(const summary of immediate.summaries){const innings=rows.find(i=>i.id===summary.inningsId);assert.ok(summary.highlights[0].includes(`${innings.total_runs}/${innings.wickets}`));}
    assert.equal((await read(`/${second.id}/summaries`)).summaries.length,0,'Default endpoint stays scoped to its requested match');
    const previous=await read(`/${second.id}/summaries?includePrevious=1`);assert.equal(previous.context.previousMatch,true);assert.equal(previous.context.matchId,String(first.id));assert.equal(previous.requestedMatch.matchId,String(second.id));assert.equal(previous.summaries.length,2);
    for(let i=0;i<2;i++)assert.equal(await runInningsSummaryJob(f.db,{async json(_instruction,data){return fakeSummary(data);}}),true);
    const upgraded=await read(`/${first.id}/summaries`);assert.equal(upgraded.summaries.length,2);assert.ok(upgraded.summaries.every(s=>s.source==='ai'));assert.equal(upgraded.pending,0);
    let ball;do{ball=await secondOwner.step();}while(!ball.inningsComplete);
    const current=await read(`/${second.id}/summaries?includePrevious=1`);assert.equal(current.context.previousMatch,false);assert.equal(current.context.matchId,String(second.id));assert.equal(current.summaries.length,1);assert.equal(current.summaries[0].source,'scorecard');
    assert.equal((await fetch(`${base}/${second.id}/summaries?includePrevious=invalid`)).status,422);
});

test('real Gemini generates exactly three source-grounded innings highlights',{skip:!externalTestConfig().apiKey||!externalTestConfig().model},async t=>{
    const f=await fixture(t);await f.finish();const provider=createGemini({timeoutMs:15000,totalTimeoutMs:40000});
    t.after(()=>t.diagnostic(JSON.stringify({summaryProvider:provider.stats()})));
    let complete=false;
    for(let i=0;i<3&&!complete;i++){
        try{complete=await runInningsSummaryJob(f.db,provider);}catch(error){t.diagnostic(JSON.stringify({summaryRetry:error.category}));if(!/^AI_UNGROUNDED_SUMMARY$/.test(error.category||''))throw error;await f.db.query("UPDATE ai_jobs SET available_at=clock_timestamp() WHERE job_type='innings_summary'");}
    }
    assert.equal(complete,true,'Real summary generation must complete');
    const row=(await f.db.query('SELECT highlights,templates,facts FROM innings_summaries')).rows[0];assert.equal(row.highlights.length,3);assert.deepEqual(renderSummary({highlights:row.templates},row.facts).highlights,row.highlights);
});
