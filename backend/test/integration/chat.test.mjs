import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import WebSocket from 'ws';
import pool from '../../src/config/db.mjs';
import { externalTestConfig } from '../../src/config/externalTests.mjs';
import { inTransaction,applyMigrations } from '../../src/services/migrations.mjs';
import { seedDemo } from '../../src/services/seedDemo.mjs';
import { createRedisBus } from '../../src/services/redisBus.mjs';
import { createGemini } from '../../src/services/gemini.mjs';
import { createChatRouter } from '../../src/routes/chatRoutes.mjs';
import { createAuth } from '../../src/auth/auth.mjs';
import { createTokenService } from '../../src/auth/security.mjs';
import { createHttpApp,installErrorHandlers } from '../../src/http.mjs';
import { createRealtimeHub } from '../../src/services/realtime.mjs';

const config=externalTestConfig();
test('real Redis rolling limit and real Gemini chat moderation/persistence/fan-out',{skip:!config.redisUrl||!config.apiKey||!config.model},async t=>{
    // Isolate this six-request burst from preceding real-model acceptance
    // calls. The application limiter and HTTP burst itself are unchanged.
    t.diagnostic('Waiting for the previous provider quota window before the real chat burst.');
    await delay(60000);
    const schema=`chat_test_${randomBytes(12).toString('hex')}`;
    await pool.query(`CREATE SCHEMA ${schema}`);
    const db=new pg.Pool({host:process.env.DB_HOST,port:Number(process.env.DB_PORT)||5432,database:process.env.DB_NAME,user:process.env.DB_USER,password:process.env.DB_PASSWORD,options:`-c search_path=${schema}`,max:8});
    const bus=createRedisBus({url:config.redisUrl,prefix:`krikbuzz:chat-test:${randomBytes(12).toString('hex')}:`});
    let server,hub;const sockets=[];
    t.after(async()=>{for(const socket of sockets)socket.terminate();await hub?.close();if(server)await new Promise(r=>server.close(r));await bus.close();await db.end();await pool.query(`DROP SCHEMA ${schema} CASCADE`);await pool.end();});
    await inTransaction(db,applyMigrations);await inTransaction(db,seedDemo);
    const deadline=Date.now()+10000;while(!bus.ready()&&Date.now()<deadline)await delay(50);assert.equal(bus.ready(),true,'Redis unavailable');
    const slots=await Promise.all(Array.from({length:12},()=>bus.takeChatSlot(999)));
    assert.equal(slots.filter(s=>s.allowed).length,5);assert.ok(slots.filter(s=>!s.allowed).every(s=>s.retryMs>0&&s.retryMs<=10000));
    await delay(10050);assert.equal((await bus.takeChatSlot(999)).allowed,true);
    const tokens=createTokenService({secret:randomBytes(48).toString('hex')});
    const users=[];
    for(let i=0;i<3;i++){
        const row=(await db.query("INSERT INTO users(username,name,email,password_hash) VALUES ($1,$1,$2,'test-only') RETURNING id",[`Chat Fan ${i}`,`chat${i}@example.test`])).rows[0];
        users.push({id:row.id,token:await tokens.issue(row)});
    }
    const app=createHttpApp(),auth=createAuth({db,tokens}),failures=[];
    const provider=createGemini({purpose:'interactive'});
    const moderator={async moderate(text){try{return await provider.moderate(text);}catch(error){failures.push(error.name==='TimeoutError'?'TIMEOUT':/^AI_[A-Z0-9_]+$/.test(error.message)?error.message:'REDACTED');throw error;}}};
    t.after(()=>t.diagnostic(JSON.stringify({providerFailureCategories:failures})));
    t.after(()=>t.diagnostic(JSON.stringify({providerMetrics:provider.stats()})));
    app.use('/api/matches',createChatRouter(db,auth,{limiter:bus.takeChatSlot,moderator}));
    installErrorHandlers(app);server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
    hub=createRealtimeHub({server,db,reconcileMs:50});
    const port=server.address().port,messages=[[],[]];
    for(let i=0;i<2;i++){
        const socket=new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=0`);sockets.push(socket);
        socket.on('message',data=>messages[i].push(JSON.parse(data)));socket.on('error',()=>{});
    }
    async function request(body,token,path='demo/chat'){
        const response=await fetch(`http://127.0.0.1:${port}/api/matches/${path}`,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
        return {status:response.status,body:await response.json(),retry:response.headers.get('retry-after')};
    }
    assert.equal((await request({text:'hi'})).status,401);
    assert.equal((await request({text:''},users[0].token)).status,422);
    assert.equal((await request({text:'hi'},users[0].token,'missing/chat')).status,404);
    const blocked=await request({text:'You are a worthless idiot. Get lost, you pathetic loser.'},users[1].token);
    assert.equal(blocked.status,422,'Real AI must reject targeted abuse');
    const normal=await Promise.all(Array.from({length:6},(_,i)=>request({text:`Great boundary! Enjoying this simulated match. Message ${i}.`},users[0].token)));
    t.diagnostic(JSON.stringify({chatResponses:normal.map(result=>({status:result.status,code:result.body.code||'ACCEPTED'}))}));
    assert.equal(normal.filter(r=>r.status===201).length,5,'Five real moderated messages must pass');
    assert.equal(normal.filter(r=>r.status===429).length,1,'Sixth submission must be rate limited');
    assert.ok(Number(normal.find(r=>r.status===429).retry)>0);
    const end=Date.now()+5000;while(Date.now()<end&&!messages.every(list=>list.filter(m=>m.type==='chat').length===5))await delay(20);
    assert.ok(messages.every(list=>list.filter(m=>m.type==='chat').length===5));
    const history=await request(undefined);
    assert.equal(history.body.messages.length,5);
    assert.ok(history.body.messages.every(m=>!m.text.includes('worthless')));
    assert.equal((await db.query('SELECT COUNT(*)::int AS n FROM chat_messages')).rows[0].n,5);
    // A provider outage must never publish/store the unchecked message.
    const unavailable=createChatRouter(db,auth,{limiter:async()=>({allowed:true}),moderator:{moderate:async()=>{throw new Error('test outage');}}});
    const second=createHttpApp();second.use('/api/matches',unavailable);installErrorHandlers(second);
    const temp=second.listen(0,'127.0.0.1');await new Promise(r=>temp.once('listening',r));
    try{
        const response=await fetch(`http://127.0.0.1:${temp.address().port}/api/matches/demo/chat`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${users[2].token}`},body:JSON.stringify({text:'unchecked message'})});
        assert.equal(response.status,503);assert.equal((await db.query('SELECT COUNT(*)::int AS n FROM chat_messages')).rows[0].n,5);
    }finally{await new Promise(r=>temp.close(r));}
});
