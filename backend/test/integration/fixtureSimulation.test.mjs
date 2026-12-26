import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import pg from 'pg';
import WebSocket from 'ws';
import pool from '../../src/config/db.mjs';
import {applyMigrations,inTransaction} from '../../src/services/migrations.mjs';
import {seedDemo} from '../../src/services/seedDemo.mjs';
import {openProducer} from '../../src/services/demoProducer.mjs';
import {createAdminRouter} from '../../src/routes/adminRoutes.mjs';
import {createDemoRouter} from '../../src/routes/matchStateRoutes.mjs';
import {createHttpApp,installErrorHandlers} from '../../src/http.mjs';
import {createAuth} from '../../src/auth/auth.mjs';
import {createTokenService} from '../../src/auth/security.mjs';
import {createRealtimeHub} from '../../src/services/realtime.mjs';
import {calculateMatchResult} from '../../src/services/matchResult.mjs';

test.after(()=>pool.end());
test('custom fixtures prepare squads, run independently, pause/resume, replay and finish once',{timeout:30000},async t=>{
    const schema=`fixture_test_${randomBytes(12).toString('hex')}`;await pool.query(`CREATE SCHEMA ${schema}`);
    const db=new pg.Pool({host:process.env.DB_HOST,port:Number(process.env.DB_PORT)||5432,database:process.env.DB_NAME,user:process.env.DB_USER,password:process.env.DB_PASSWORD,options:`-c search_path=${schema}`,max:10});
    let worker,server,hub,demoOwner,owner;const sockets=[];
    async function stopWorker(){if(worker?.exitCode===null){const ended=once(worker,'exit');worker.kill();await ended;}worker=null;}
    t.after(async()=>{for(const ws of sockets)ws.terminate();await stopWorker();await hub?.close();if(server)await new Promise(resolve=>server.close(resolve));await owner?.close();await demoOwner?.close();await db.end();await pool.query(`DROP SCHEMA ${schema} CASCADE`);});
    await inTransaction(db,applyMigrations);await db.query("SELECT setval(pg_get_serial_sequence('matches','id'),$1,false)",[900000000+Math.floor(Math.random()*10000000)]);
    const demo=await inTransaction(db,seedDemo);demoOwner=await openProducer(db);assert.ok(demoOwner);
    const tokens=createTokenService({secret:randomBytes(48).toString('hex')}),identities={};
    for(const role of ['admin','fan']){const row=(await db.query('INSERT INTO users(username,name,email,password_hash,role) VALUES ($1,$1,$2,$3,$1) RETURNING id',[role,`${role}@fixture.test`,'isolated-test-only'])).rows[0];identities[role]=await tokens.issue(row);}
    const app=createHttpApp(),auth=createAuth({db,tokens});app.use('/api/admin',createAdminRouter(db,auth));app.use('/api/matches',createDemoRouter(db));installErrorHandlers(app);
    server=app.listen(0,'127.0.0.1');await once(server,'listening');hub=createRealtimeHub({server,db,reconcileMs:100});
    const origin=`http://127.0.0.1:${server.address().port}`;
    async function request(path,data,role='admin'){const r=await fetch(origin+'/api/'+path,{method:data?'POST':'GET',headers:{'Content-Type':'application/json',...(role?{Authorization:`Bearer ${identities[role]}`}:{})},...(data?{body:JSON.stringify(data)}:{})});return {status:r.status,body:await r.json()};}
    const teamIds=[];for(let i=0;i<2;i++){const r=await request('admin/teams',{name:`Fixture team ${i}`,short_name:`FX${i}`});teamIds.push(r.body.team.id);}
    const created=await request('admin/fixtures',{team1_id:teamIds[0],team2_id:teamIds[1],venue:'Fixture ground',max_overs:1});assert.equal(created.status,201);
    const id=created.body.match.id,path=`admin/fixtures/${id}/simulation`;
    assert.equal((await request(path,{action:'start'},null)).status,401);assert.equal((await request(path,{action:'start'},'fan')).status,403);
    assert.equal((await request(path,{action:'start'})).status,409,'Missing squads must produce an actionable failure');
    assert.equal((await request(path,{action:'erase'})).status,422);
    const prep=await Promise.all([request(path,{action:'prepare'}),request(path,{action:'prepare'})]);
    assert.ok(prep.every(r=>r.status===200));assert.equal(prep.reduce((n,r)=>n+r.body.match.preparedPlayers,0),22);
    assert.equal((await db.query('SELECT COUNT(*)::int AS n FROM players WHERE team_id=ANY($1)',[teamIds])).rows[0].n,22);
    const extra=(await request('admin/teams',{name:'Partial squad',short_name:'PART'})).body.team.id;
    for(let i=0;i<3;i++)assert.equal((await request('admin/players',{team_id:extra,name:`Existing player ${i}`,role:'batter'})).status,201);
    const established=(await db.query('SELECT team2_id FROM matches WHERE id=$1',[demo.id])).rows[0].team2_id;
    const existingPlayers=(await db.query('SELECT * FROM players WHERE team_id=$1 ORDER BY id',[established])).rows;
    const mixed=(await request('admin/fixtures',{team1_id:extra,team2_id:established,venue:'Mixed squad ground',max_overs:1})).body.match.id;
    const preparedMixed=await request(`admin/fixtures/${mixed}/simulation`,{action:'prepare'});
    assert.equal(preparedMixed.status,200);assert.equal(preparedMixed.body.match.preparedPlayers,8);
    assert.deepEqual((await db.query('SELECT * FROM players WHERE team_id=$1 ORDER BY id',[established])).rows,existingPlayers,'A complete established squad must be reused without modification');
    await db.query('UPDATE matches SET rng_state=-1 WHERE id=$1',[id]);
    assert.equal((await request(path,{action:'start'})).status,200);
    const initialSeed=(await db.query('SELECT rng_state FROM matches WHERE id=$1',[id])).rows[0].rng_state;
    assert.ok(Number(initialSeed)>=0&&Number(initialSeed)<0x100000000,'First start replaces the shared default with a fresh 32-bit seed');
    assert.ok((await Promise.all([request(path,{action:'start'}),request(path,{action:'start'})])).every(r=>r.status===200));
    assert.equal((await db.query('SELECT rng_state FROM matches WHERE id=$1',[id])).rows[0].rng_state,initialSeed,'Repeated starts must not reroll the match');
    const second=await request('admin/fixtures',{team1_id:demo.team1_id||1,team2_id:demo.team2_id||2,venue:'Parallel ground',max_overs:1});
    assert.equal(second.status,201);assert.equal((await request(`admin/fixtures/${second.body.match.id}/simulation`,{action:'start'})).status,409,'Only one fixture can be live');
    function connect(matchId,since=0){const ws=new WebSocket(origin.replace('http:','ws:')+`/ws?matchId=${matchId}&since=${since}`);sockets.push(ws);const balls=[];ws.on('message',raw=>{const m=JSON.parse(raw);if(m.type==='ball')balls.push(m);});ws.on('error',()=>{});return balls;}
    const received=connect(id),demoReceived=connect('demo');
    worker=spawn(process.execPath,[fileURLToPath(new URL('../../src/workers/simulator.mjs',import.meta.url))],{windowsHide:true,stdio:'ignore',env:{...process.env,PGOPTIONS:`-c search_path=${schema}`,SIMULATOR_INTERVAL_MS:'1000'}});
    async function until(predicate){const deadline=Date.now()+8000;while(Date.now()<deadline){if(await predicate())return;await delay(50);}assert.fail('Fixture progression timed out');}
    const row=async matchId=>(await db.query('SELECT * FROM matches WHERE id=$1',[matchId])).rows[0];
    await until(async()=>Number((await row(id)).last_seq)>=2);
    assert.equal(Number((await row(second.body.match.id)).last_seq),0);
    assert.equal((await request('admin/overview')).body.activeMatch.id,id,'Overview follows the same active custom match');
    assert.equal((await request('admin/demo/delivery',{match_id:second.body.match.id})).status,409,'A stale dashboard must not advance another match');
    const controlled=await request('admin/demo/delivery',{match_id:id});
    assert.equal(controlled.status,202);assert.equal(controlled.body.matchId,id);
    await until(async()=>Number((await row(id)).last_seq)>=controlled.body.targetSeq);
    assert.equal((await request(path,{action:'pause'})).status,200);
    const paused=Number((await row(id)).last_seq);await delay(1400);assert.equal(Number((await row(id)).last_seq),paused);
    assert.equal((await request('admin/demo/delivery',{match_id:id})).status,503,'Paused fixtures cannot queue a hidden delivery');
    const pausedState=await row(id);
    assert.equal((await request(path,{action:'start'})).status,200);
    // Resumption writes no ball itself and must preserve its RNG/scoring state.
    const resumed=await row(id);if(Number(resumed.last_seq)===paused){assert.equal(resumed.rng_state,pausedState.rng_state);assert.deepEqual(resumed.game_state,pausedState.game_state);}
    await until(async()=>Number((await row(id)).last_seq)>paused);
    await stopWorker();owner=await openProducer(db,id);assert.ok(owner);assert.equal(await openProducer(db,id),null);
    let match=await row(id);while(match.status!=='completed'){await owner.step();match=await row(id);}
    const finalSeq=Number(match.last_seq);assert.equal(match.simulation_enabled,false);assert.equal(await owner.step(),null);
    const innings=(await db.query('SELECT * FROM innings WHERE match_id=$1 ORDER BY innings_number',[id])).rows;assert.equal(innings.length,2);
    const result=calculateMatchResult(match,innings);assert.equal(result.available,true);assert.equal(match.winner_team_id,result.winner_team_id);
    assert.equal((await request(path,{action:'start'})).status,409,'Completed match history cannot restart');
    await until(()=>received.length===finalSeq);assert.deepEqual(received.map(ball=>ball.seq),Array.from({length:finalSeq},(_,i)=>i+1));assert.ok(received.every(ball=>ball.matchId===String(id)));
    const replay=connect(id,1);await until(()=>replay.length===finalSeq-1);assert.deepEqual(replay.map(ball=>ball.seq),Array.from({length:finalSeq-1},(_,i)=>i+2));
    assert.equal(demoReceived.length,0);assert.equal(Number((await row(demo.id)).last_seq),0,'Demo history must remain unchanged');
    assert.equal((await db.query('SELECT COUNT(*)::int AS n FROM balls WHERE match_id=$1',[id])).rows[0].n,finalSeq);
    assert.equal((await db.query('SELECT COUNT(*)::int AS n FROM outbox WHERE match_id=$1 AND event_type=\'ball\'',[id])).rows[0].n,finalSeq);
});
