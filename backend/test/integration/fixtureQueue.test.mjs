import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import pg from 'pg';
import pool from '../../src/config/db.mjs';
import {applyMigrations,inTransaction} from '../../src/services/migrations.mjs';
import {seedDemo} from '../../src/services/seedDemo.mjs';
import {openProducer} from '../../src/services/demoProducer.mjs';
import {advanceMatchRotation} from '../../src/services/matchRotation.mjs';
import {createAdminRouter} from '../../src/routes/adminRoutes.mjs';
import {createHttpApp,installErrorHandlers} from '../../src/http.mjs';
import {createAuth} from '../../src/auth/auth.mjs';
import {createTokenService} from '../../src/auth/security.mjs';

test.after(()=>pool.end());
async function fixture(t){
    const schema=`queue_test_${randomBytes(12).toString('hex')}`;await pool.query(`CREATE SCHEMA ${schema}`);
    const db=new pg.Pool({host:process.env.DB_HOST,port:Number(process.env.DB_PORT)||5432,database:process.env.DB_NAME,user:process.env.DB_USER,password:process.env.DB_PASSWORD,options:`-c search_path=${schema}`,max:8});
    let server,worker;
    t.after(async()=>{if(worker?.exitCode===null){const ended=once(worker,'exit');worker.kill();await ended;}if(server)await new Promise(resolve=>server.close(resolve));await db.end();await pool.query(`DROP SCHEMA ${schema} CASCADE`);});
    await inTransaction(db,applyMigrations);await db.query("SELECT setval(pg_get_serial_sequence('matches','id'),$1,false)",[950000000+Math.floor(Math.random()*10000000)]);
    const seeded=await inTransaction(db,seedDemo),demo=(await db.query('SELECT * FROM matches WHERE id=$1',[seeded.id])).rows[0];
    const tokens=createTokenService({secret:randomBytes(48).toString('hex')}),identities={};
    for(const role of ['admin','fan']){const row=(await db.query('INSERT INTO users(username,name,email,password_hash,role) VALUES ($1,$1,$2,$3,$1) RETURNING id',[role,`${role}@queue.test`,'isolated-only'])).rows[0];identities[role]=await tokens.issue(row);}
    const app=createHttpApp();app.use('/api/admin',createAdminRouter(db,createAuth({db,tokens})));installErrorHandlers(app);
    server=app.listen(0,'127.0.0.1');await once(server,'listening');
    async function request(id,action,role='admin'){
        const r=await fetch(`http://127.0.0.1:${server.address().port}/api/admin/fixtures/${id}/simulation`,{method:'POST',headers:{'Content-Type':'application/json',...(role?{Authorization:`Bearer ${identities[role]}`}:{})},body:JSON.stringify({action})});return {status:r.status,body:await r.json()};
    }
    async function create(venue='Queue fixture',first=demo.team1_id){return (await db.query('INSERT INTO matches(team1_id,team2_id,max_overs,venue) VALUES ($1,$2,1,$3) RETURNING id',[first,demo.team2_id,venue])).rows[0].id;}
    async function complete(id){const owner=await openProducer(db,id);assert.ok(owner);try{let steps=0;while((await db.query('SELECT status FROM matches WHERE id=$1',[id])).rows[0].status!=='completed'){assert.ok(++steps<100);await owner.step();}}finally{await owner.close();}}
    async function records(){const r=await fetch(`http://127.0.0.1:${server.address().port}/api/admin/records`,{headers:{Authorization:`Bearer ${identities.admin}`}});assert.equal(r.status,200);return r.json();}
    return {db,demo,request,create,complete,records,async restartWorker(){worker=spawn(process.execPath,[fileURLToPath(new URL('../../src/workers/simulator.mjs',import.meta.url))],{windowsHide:true,stdio:'ignore',env:{...process.env,PGOPTIONS:`-c search_path=${schema}`,SIMULATOR_INTERVAL_MS:'1000'}});}};
}

test('authorized next-up requests persist in FIFO order, respect pauses and restart with rotation disabled',{timeout:20000},async t=>{
    const f=await fixture(t),{db,request}=f;
    const active=await f.create('Current fixture');assert.equal((await request(active,'start')).status,200);
    // A manual selection must also work for a valid team excluded by the random
    // pairing name filter (the owner screenshot used one of these squads).
    const verification=(await db.query("INSERT INTO teams(name,short_name) VALUES ('Verification selected squad','VQS') RETURNING id")).rows[0].id;
    for(let i=0;i<11;i++)await db.query('INSERT INTO players(team_id,name,role) VALUES ($1,$2,$3)',[verification,`Selected player ${i}`,i<6?'batter':'bowler']);
    const first=await f.create('Chosen fixture',verification),second=await f.create('Second request');
    assert.equal((await request(first,'queue',null)).status,401);assert.equal((await request(first,'queue','fan')).status,403);
    const repeated=await Promise.all(Array.from({length:6},()=>request(first,'queue')));assert.ok(repeated.every(r=>r.status===200&&r.body.match.queued===true));
    assert.equal(new Set(repeated.map(r=>r.body.match.simulation_queued_at)).size,1,'Duplicate requests retain one durable queue position');
    assert.equal((await request(second,'queue')).status,200);
    await db.query("INSERT INTO matches(team1_id,team2_id,status,venue) SELECT $1,$2,'completed','Archived result' FROM generate_series(1,110)",[f.demo.team1_id,f.demo.team2_id]);
    const records=await f.records();assert.ok(records.matches.some(m=>m.id===active),'The active fixture must not fall out of the directory behind newer results');
    assert.equal(records.matches.find(m=>m.id===first).simulation_queue_position,1);assert.equal(records.matches.find(m=>m.id===second).simulation_queue_position,2);
    assert.equal(await advanceMatchRotation(db),null,'Current match is preserved');
    assert.equal((await request(active,'pause')).status,200);assert.equal(await advanceMatchRotation(db),null,'Paused match is never bypassed');
    assert.equal((await request(second,'unqueue')).status,200);assert.equal((await request(second,'unqueue')).status,200);
    assert.equal((await request(second,'queue')).status,200);assert.equal((await request(active,'start')).status,200);
    await f.complete(active);const finished=(await db.query('SELECT * FROM matches WHERE id=$1',[active])).rows[0];
    assert.equal((await db.query('SELECT enabled FROM match_rotation')).rows[0].enabled,false);
    await db.query('UPDATE match_rotation SET enabled=TRUE WHERE id=1');
    const starts=await Promise.all([advanceMatchRotation(db),advanceMatchRotation(db)]);assert.deepEqual(starts.filter(Boolean),[first]);
    await db.query('UPDATE match_rotation SET enabled=FALSE WHERE id=1');
    assert.deepEqual((await db.query('SELECT * FROM matches WHERE id=$1',[active])).rows[0],finished,'The completed result is unchanged');
    assert.equal((await db.query('SELECT simulation_queued_at FROM matches WHERE id=$1',[first])).rows[0].simulation_queued_at,null);
    assert.equal((await request(first,'unqueue')).status,409,'Cancellation cannot stop a fixture already started');
    await f.complete(first);
    await f.restartWorker();let advanced=false;const deadline=Date.now()+8000;
    while(Date.now()<deadline){const row=(await db.query('SELECT status,last_seq,simulation_queued_at FROM matches WHERE id=$1',[second])).rows[0];if(row.status==='live'&&Number(row.last_seq)>0&&row.simulation_queued_at===null){advanced=true;break;}await delay(100);}
    assert.equal(advanced,true,'A fresh simulator resumes the durable queue even with automatic rotation disabled');
    assert.equal((await db.query("SELECT COUNT(*)::int AS n FROM matches WHERE public_id IS DISTINCT FROM 'demo' AND NOT is_test AND status='live'")).rows[0].n,1);
});

test('an idle ready fixture starts immediately once and invalid fixtures never enter the queue',async t=>{
    const f=await fixture(t),{db,request}=f,id=await f.create();
    const attempts=await Promise.all(Array.from({length:4},()=>request(id,'queue')));assert.ok(attempts.every(r=>r.status===200&&r.body.match.status==='live'));
    const before=(await db.query('SELECT rng_state,last_seq FROM matches WHERE id=$1',[id])).rows[0];await request(id,'queue');
    assert.deepEqual((await db.query('SELECT rng_state,last_seq FROM matches WHERE id=$1',[id])).rows[0],before,'Repeated clicks cannot reroll or reset scoring');
    const empty=(await db.query("INSERT INTO teams(name,short_name) VALUES ('Empty squad','EQS') RETURNING id")).rows[0].id;
    const invalid=await f.create('Missing players',empty);assert.equal((await request(invalid,'queue')).status,409);
    assert.equal((await db.query('SELECT simulation_queued_at FROM matches WHERE id=$1',[invalid])).rows[0].simulation_queued_at,null);
    assert.equal((await request(invalid,'erase')).status,422);assert.equal((await request(f.demo.id,'queue')).status,409);
});
