import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import pg from 'pg';
import pool from '../../src/config/db.mjs';
import {inTransaction,applyMigrations} from '../../src/services/migrations.mjs';
import {seedDemo} from '../../src/services/seedDemo.mjs';
import {openProducer} from '../../src/services/demoProducer.mjs';
import {createTokenService} from '../../src/auth/security.mjs';
import {createAuth} from '../../src/auth/auth.mjs';
import {createHttpApp,installErrorHandlers} from '../../src/http.mjs';
import {createChatRouter} from '../../src/routes/chatRoutes.mjs';

// Fault injection is limited to external boundaries; PostgreSQL and the real
// scoring transaction prove that moderation never holds the delivery lock.
test('chat failures stay private and slow moderation never blocks a committed ball',async t=>{
    const schema=`chat_isolation_${randomBytes(12).toString('hex')}`;
    await pool.query(`CREATE SCHEMA ${schema}`);
    const db=new pg.Pool({host:process.env.DB_HOST,port:Number(process.env.DB_PORT)||5432,database:process.env.DB_NAME,user:process.env.DB_USER,password:process.env.DB_PASSWORD,options:`-c search_path=${schema}`,max:8});
    let owner,server;
    t.after(async()=>{if(server)await new Promise(r=>server.close(r));await owner?.close();await db.end();await pool.query(`DROP SCHEMA ${schema} CASCADE`);await pool.end();});
    await inTransaction(db,applyMigrations);
    await db.query("SELECT setval(pg_get_serial_sequence('matches','id'),$1,false)",[400000000+Math.floor(Math.random()*100000000)]);
    const demo=await inTransaction(db,seedDemo);owner=await openProducer(db);assert.ok(owner);
    const user=(await db.query("INSERT INTO users(username,name,email,password_hash) VALUES ('Test Fan','Test Fan','isolation@example.test','test-only') RETURNING id")).rows[0];
    const tokens=createTokenService({secret:randomBytes(48).toString('hex')}),token=await tokens.issue(user),auth=createAuth({db,tokens});
    let mode='down',limit='allow',calls=0,release,entered;
    const gate=new Promise(resolve=>{release=resolve;});
    const started=new Promise(resolve=>{entered=resolve;});
    const moderator={async moderate(){calls++;if(mode==='slow'){entered();await gate;return {allowed:true};}if(mode==='down')throw new Error('simulated provider outage');if(mode==='invalid')return {allowed:'yes'};return {allowed:mode==='approved'};}};
    const limiter=async()=>{if(limit==='down')throw new Error('simulated Redis outage');return {allowed:limit==='allow',retryMs:9500};};
    const app=createHttpApp();app.use('/api/matches',createChatRouter(db,auth,{limiter,moderator}));installErrorHandlers(app);
    server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
    const base=`http://127.0.0.1:${server.address().port}/api/matches`;
    async function request(text='test message',path='demo/chat',credential=token){
        const response=await fetch(`${base}/${path}`,{method:'POST',headers:{'Content-Type':'application/json',...(credential?{Authorization:`Bearer ${credential}`}:{})},body:JSON.stringify({text})});
        return {status:response.status,body:await response.json(),retry:response.headers.get('retry-after')};
    }
    assert.equal((await request('test','demo/chat',null)).status,401);
    assert.equal((await request('')).status,422);
    assert.equal((await request('test','missing/chat')).status,404);
    assert.equal((await request()).status,503);
    mode='invalid';assert.equal((await request()).status,503);
    mode='blocked';assert.equal((await request('blocked text')).status,422);
    assert.equal((await db.query('SELECT COUNT(*)::int AS n FROM chat_messages')).rows[0].n,0);
    assert.equal((await db.query("SELECT COUNT(*)::int AS n FROM match_events WHERE payload->>'type'='chat'")).rows[0].n,0);
    limit='deny';const before=calls;const rateLimited=await request();assert.equal(rateLimited.status,429);assert.equal(rateLimited.retry,'10');assert.equal(calls,before);
    limit='down';assert.equal((await request()).status,503);assert.equal(calls,before);
    limit='allow';mode='slow';const pending=request('Approved after a delay');await started;
    let timeout;
    try {
        const ball=await Promise.race([owner.step(),new Promise((_,reject)=>{timeout=setTimeout(()=>reject(new Error('Scoring blocked behind moderation')),2000);})]);
        assert.equal(ball.seq,1);
    }finally{clearTimeout(timeout);release();}
    assert.equal((await pending).status,201);
    mode='approved';
    await db.query("ALTER TABLE outbox ADD CONSTRAINT injected_chat_failure CHECK(event_type<>'chat') NOT VALID");
    assert.equal((await request('must roll back')).status,500);
    await db.query('ALTER TABLE outbox DROP CONSTRAINT injected_chat_failure');
    assert.equal((await db.query('SELECT COUNT(*)::int AS n FROM chat_messages')).rows[0].n,1);
    const history=await (await fetch(`${base}/demo/chat`)).json();assert.equal(history.messages.length,1);assert.equal(history.messages[0].text,'Approved after a delay');
    await db.query("INSERT INTO matches(team1_id,team2_id,public_id) SELECT team1_id,team2_id,'other' FROM matches WHERE id=$1",[demo.id]);
    assert.deepEqual(await (await fetch(`${base}/other/chat`)).json(),{messages:[]});
});
