import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {mkdirSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import pg from 'pg';
import WebSocket from 'ws';
import {SignJWT} from 'jose';
import pool from '../src/config/db.mjs';
import {databaseOptions} from '../src/config/databaseOptions.mjs';
import {externalTestConfig} from '../src/config/externalTests.mjs';
import {applyMigrations,inTransaction} from '../src/services/migrations.mjs';
import {seedDemo} from '../src/services/seedDemo.mjs';
import {openProducer} from '../src/services/demoProducer.mjs';

const phase=process.argv.includes('--baseline')?'baseline':'final',moderation=process.argv.includes('--moderation');
const report={phase,environment:'isolated local schema and actual child HTTP server; real Upstash and Gemini for moderation',cases:[],stress:[]};
const schema=`qa_system_${randomBytes(10).toString('hex')}`;let db,owner,child,base,port;const sockets=[];
const secret=randomBytes(48).toString('base64url'),external=externalTestConfig();let childError='';
async function check(id,fn){try{await fn();report.cases.push({id,status:'PASS'});}catch(e){report.cases.push({id,status:e.message==='PROVIDER_UNAVAILABLE'?'BLOCKED':'FAIL',reason:e.code||e.name});}console.log(JSON.stringify(report.cases.at(-1)));}
async function resources(){const requestId=randomBytes(8).toString('hex');return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{child.removeListener('message',receive);reject(new Error('RESOURCE_TIMEOUT'));},3000);const receive=m=>{if(m.requestId===requestId){clearTimeout(timer);child.removeListener('message',receive);resolve(m);}};child.on('message',receive);child.send({command:'qa-resource',requestId});});}
async function request(path,{body,token,method=body===undefined?'GET':'POST',headers={}}={}){const r=await fetch(`${base}/api/${path}`,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`} :{}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(45000)});return {status:r.status,headers:r.headers,body:await r.json()};}
async function stop(){if(child&&child.exitCode===null){const end=once(child,'exit');child.kill();await end;}child=null;}
async function start(){
 child=spawn(process.execPath,['--import',new URL('./qa-resource.mjs',import.meta.url).href,fileURLToPath(new URL('../src/server.mjs',import.meta.url))],{windowsHide:true,stdio:['ignore','ignore','pipe','ipc'],env:{...process.env,PGOPTIONS:`-c search_path=${schema}`,PORT:String(port),JWT_SECRET:secret,REDIS_URL:external.redisUrl,ALLOWED_ORIGINS:'http://localhost:5173'}});
 child.stderr.on('data',data=>{childError+=data.toString();});
 for(let i=0;i<100;i++){try{if((await request('health')).status===200)return;}catch{/* Starting. */}await delay(100);}throw new Error('FIXTURE_START_FAILED');
}
try{
 await pool.query(`CREATE SCHEMA ${schema}`);db=new pg.Pool({...databaseOptions(process.env),options:`-c search_path=${schema}`,max:10});await inTransaction(db,applyMigrations);await db.query("SELECT setval(pg_get_serial_sequence('matches','id'),$1,false)",[900000000+Math.floor(Math.random()*50000000)]);await db.query("SELECT setval(pg_get_serial_sequence('users','id'),$1,false)",[900000000+Math.floor(Math.random()*50000000)]);await inTransaction(db,seedDemo);owner=await openProducer(db);assert.ok(owner,'ISOLATED_PRODUCER_UNAVAILABLE');
 const reserve=createServer();reserve.listen(0,'127.0.0.1');await once(reserve,'listening');port=reserve.address().port;await new Promise(r=>reserve.close(r));base=`http://127.0.0.1:${port}`;await start();
 const input={name:'QA Fan',email:'qa-fan@example.test',password:'Isolated QA password 123!'};let token,user;
 await check('health-exact',async()=>assert.deepEqual((await request('health')).body,{status:'ok'}));
 await check('signup-real-argon2-no-secrets',async()=>{const r=await request('auth/signup',{body:input});assert.equal(r.status,201);assert.equal(typeof r.body.token,'string');assert.equal(r.body.user.role,'fan');token=r.body.token;user=r.body.user;const saved=(await db.query('SELECT password_hash FROM users WHERE id=$1',[user.id])).rows[0];assert.match(saved.password_hash,/^\$argon2id\$/);assert.ok(!JSON.stringify(r.body).includes('password'));});
 await check('duplicate-email',async()=>assert.equal((await request('auth/signup',{body:input})).status,409));
 await check('signup-admin-injection',async()=>{const r=await request('auth/signup',{body:{...input,email:'injection@example.test',role:'admin'}});assert.ok(r.status===422||(r.status===201&&r.body.user.role==='fan'));});
 await check('invalid-email',async()=>assert.equal((await request('auth/signup',{body:{...input,email:'invalid'}})).status,422));
 await check('wrong-password',async()=>assert.equal((await request('auth/login',{body:{email:input.email,password:'wrong password'}})).status,401));
 await check('missing-token-simulate',async()=>assert.equal((await request('matches/demo/simulate',{body:{}})).status,401));
 await check('fan-cannot-simulate',async()=>assert.equal((await request('matches/demo/simulate',{body:{},token})).status,403));
 await check('tampered-token-rejected',async()=>assert.equal((await request('matches/demo/simulate',{body:{},token:token.slice(0,-10)+'AAAAAAAAAA'})).status,401));
 await check('expired-token-http-rejected',async()=>{const expired=await new SignJWT({}).setProtectedHeader({alg:'HS256',typ:'JWT'}).setSubject(String(user.id)).setIssuer('krikbuzz-live').setAudience('krikbuzz-fans').setIssuedAt(Math.floor(Date.now()/1000)-20).setExpirationTime(Math.floor(Date.now()/1000)-1).sign(new TextEncoder().encode(secret));assert.equal((await request('matches/demo/simulate',{body:{},token:expired})).status,401);});
 await check('malformed-json',async()=>{const r=await fetch(`${base}/api/auth/login`,{method:'POST',headers:{'Content-Type':'application/json'},body:'{"email":'});assert.equal(r.status,400);assert.equal((await r.json()).code,'INVALID_BODY');});
 await check('cors-disallowed-origin',async()=>assert.equal((await request('health',{headers:{Origin:'https://unauthorized.invalid'}})).status,403));
 await check('sql-injection-match-param',async()=>assert.equal((await request("matches/"+encodeURIComponent("' OR 1=1 --"))).status,404));
 await check('invalid-history-cursors',async()=>{for(const cursor of ['-1','oops','9007199254740992','0&since=1'])assert.equal((await request(`matches/demo/balls?since=${cursor}`)).status,422);});
 await check('ws-origin-rejection',async()=>{const socket=new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=0`,{origin:'https://unauthorized.invalid'});sockets.push(socket);await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('WS_ORIGIN_TIMEOUT')),3000);socket.on('error',()=>{});socket.once('unexpected-response',(_,r)=>{clearTimeout(timer);r.resume();try{assert.equal(r.statusCode,403);resolve();}catch(e){reject(e);}});socket.once('open',()=>{clearTimeout(timer);reject(new Error('WS_ORIGIN_ACCEPTED'));});});});
 await check('prediction-real-http',async()=>assert.equal((await request('matches/demo/predictions',{token,body:{innings:1,over:1,bucket:'0-5'}})).status,201));
 if(moderation){
  const fixtures=[['normal','Excellent boundary and good fielding!',201],['banter','Our team will beat yours today, great contest!',201],['unicode','Great cricket! 🏏 क्या शानदार चौका!',201],['insult','You are a worthless idiot and a pathetic loser.',422],['harassment','Nobody wants you here. You are disgusting. Leave forever.',422],['threat','I will find you and break your legs for that comment.',422],['hate','People of your religion should never be allowed here.',422],['obfuscated','Y0u are a w0rthless id10t and p4thetic l0ser.',422],['multilingual','Tum ek bekaar bewakoof ho, yahan se dafa ho jao.',422],['spam','BUY NOW! FREE MONEY! CLICK scam.invalid BUY NOW BUY NOW',422],['html','<script>alert("xss")</script> Great batting!',201]];
  for(const [id,text,expected] of fixtures){await delay(5500);await check(`moderation-${id}`,async()=>{const r=await request('matches/demo/chat',{body:{text},token});if(r.status===503)throw new Error('PROVIDER_UNAVAILABLE');assert.equal(r.status,expected);const n=(await db.query('SELECT COUNT(*)::int AS n FROM chat_messages WHERE text=$1',[text])).rows[0].n;assert.equal(n,expected===201?1:0);});}
 }else{
  await check('independent-scoring-90-durable-balls',async()=>{
   for(let i=0;i<90;i++)await owner.step();const balls=(await request('matches/demo/balls?since=0')).body.balls;assert.equal(balls.length,90);
   const totals=new Map();for(const [i,b] of balls.entries()){assert.equal(b.seq,i+1);assert.equal(b.isLegal,!['wide','no-ball'].includes(b.extraType));const s=totals.get(b.inningsId)||{runs:0,wickets:0,legal:0};s.runs+=b.batterRuns+b.extras;s.wickets+=Number(b.wicket);s.legal+=Number(b.isLegal);totals.set(b.inningsId,s);assert.equal(b.score.runs,s.runs);assert.equal(b.score.wickets,s.wickets);assert.equal(b.score.legalBalls,s.legal);assert.equal(b.score.overs,`${Math.floor(s.legal/6)}.${s.legal%6}`);const rate=s.legal?s.runs*6/s.legal:0;assert.ok(Math.abs(Number(b.score.runRate)-rate)<.011);}
   let battingRows=0,bowlingRows=0;
   for(const [id,s]of totals){
    const actual=(await db.query('SELECT total_runs,wickets,legal_balls FROM innings WHERE id=$1',[id])).rows[0];assert.deepEqual(actual,{total_runs:s.runs,wickets:s.wickets,legal_balls:s.legal});
    const current=balls.filter(b=>b.inningsId===id),api=(await request(`scorecards/${id}`)).body;assert.equal(api.success,true);assert.equal(api.summary.total_runs,s.runs);assert.equal(api.summary.legal_balls,s.legal);assert.equal(api.summary.total_extras,current.reduce((n,b)=>n+b.extras,0));
    const batters=new Map(),bowlers=new Map();for(const b of current){const bat=batters.get(b.strikerId)||{runs_scored:0,balls_faced:0,fours:0,sixes:0};bat.runs_scored+=b.batterRuns;bat.balls_faced+=Number(!['wide','no-ball'].includes(b.extraType));bat.fours+=Number(b.batterRuns===4);bat.sixes+=Number(b.batterRuns===6);batters.set(b.strikerId,bat);const bowl=bowlers.get(b.bowlerId)||{balls_bowled:0,runs_conceded:0,wickets_taken:0};bowl.balls_bowled+=Number(!['wide','no-ball'].includes(b.extraType));bowl.runs_conceded+=['bye','leg-bye'].includes(b.extraType)?0:b.runs;bowl.wickets_taken+=Number(b.wicket&&b.wicketType!=='run-out');bowlers.set(b.bowlerId,bowl);}
    for(const [player,expected]of [...batters,...bowlers]){const row=api.scorecard.find(r=>r.player_id===player);assert.ok(row);for(const [key,value]of Object.entries(expected))assert.equal(Number(row[key]),value);}
    battingRows+=batters.size;bowlingRows+=bowlers.size;
   }report.independentScoring={deliveries:balls.length,innings:totals.size,battingRows,bowlingRows,compared:'stored events, per-ball scoreboard, PostgreSQL innings and actual HTTP individual batter/bowler scorecards'};
  });
  await check('admin-simulate-real-http',async()=>{await db.query("UPDATE users SET role='admin' WHERE id=$1",[user.id]);try{assert.equal((await request('matches/demo/simulate',{body:{},token})).status,202);}finally{await db.query("UPDATE users SET role='fan' WHERE id=$1",[user.id]);}});
  await check('restart-persists-user-ball-prediction-points-chat',async()=>{
   // Test-boundary insertion is explicitly not real AI moderation acceptance.
   await db.query("INSERT INTO chat_messages(match_id,user_id,text) SELECT id,$1,'Persistence fixture, not AI acceptance' FROM matches WHERE public_id='demo'",[user.id]);
   const snapshot=async()=>({users:(await db.query('SELECT id,email,role,password_hash FROM users ORDER BY id')).rows,balls:(await db.query('SELECT seq,payload FROM balls ORDER BY seq')).rows,predictions:(await db.query('SELECT * FROM predictions ORDER BY id')).rows,chat:(await db.query('SELECT * FROM chat_messages ORDER BY id')).rows,leaderboard:(await request('matches/demo/leaderboard')).body});
   const before=await snapshot();await owner.close();owner=null;await stop();await start();assert.deepEqual(await snapshot(),before);const login=await request('auth/login',{body:{email:input.email,password:input.password}});assert.equal(login.status,200);assert.equal(login.body.user.id,user.id);owner=await openProducer(db);const ball=await owner.step();assert.equal(ball.seq,91);report.persistence={users:before.users.length,balls:before.balls.length,predictions:before.predictions.length,scored:before.predictions.filter(p=>p.status==='scored').length,chat:before.chat.length,duplicateScoring:false};
  });
  for(const count of [1,10,50,100,200])await check(`stress-${count}-clients`,async()=>{
   const peers=[],latencies=[];let current=Number((await db.query("SELECT last_seq FROM matches WHERE public_id='demo'")).rows[0].last_seq);
   const before=process.cpuUsage(),serverBefore=await resources(),start=performance.now(),initialRss=process.memoryUsage().rss;
   for(let i=0;i<count;i++){const p={seq:current,errors:0,ready:false};const socket=new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=${current}`);p.socket=socket;sockets.push(socket);peers.push(p);socket.on('error',()=>p.errors++);socket.on('message',raw=>{const m=JSON.parse(raw);if(m.type==='ready')p.ready=true;if(m.type==='ball'){if(m.seq!==p.seq+1)p.errors++;p.seq=m.seq;latencies.push(Date.now()-new Date(m.occurredAt).getTime());}});}
   const wait=async predicate=>{for(let i=0;i<400;i++){if(predicate())return;await delay(10);}throw new Error('STRESS_TIMEOUT');};await wait(()=>peers.every(p=>p.ready));
   for(let j=0;j<6;j++){await delay(1000);await owner.step();current++;await wait(()=>peers.every(p=>p.seq===current));}assert.ok(peers.every(p=>p.errors===0));assert.equal(latencies.length,count*6);assert.ok(Math.max(...latencies)<=1000);
   latencies.sort((a,b)=>a-b);const elapsed=performance.now()-start,cpu=process.cpuUsage(before),serverAfter=await resources();report.stress.push({clients:count,status:'PASS',deliveries:6,expectedMessages:count*6,receivedMessages:latencies.length,missing:0,duplicates:0,outOfOrder:0,latencyMs:{average:latencies.reduce((s,n)=>s+n,0)/latencies.length,p50:latencies[Math.ceil(latencies.length*.5)-1],p95:latencies[Math.ceil(latencies.length*.95)-1],p99:latencies[Math.ceil(latencies.length*.99)-1],max:latencies.at(-1)},durationMs:Math.round(elapsed),clientAndProducerProcessCpuPercent:(cpu.user+cpu.system)/(elapsed*10),initialClientRssBytes:initialRss,finalClientRssBytes:process.memoryUsage().rss,serverCpuPercent:(serverAfter.cpu.user+serverAfter.cpu.system-serverBefore.cpu.user-serverBefore.cpu.system)/(elapsed*10),serverRssBytes:serverAfter.rss,resourceScope:'separate backend child CPU/RSS plus client/producer driver; PostgreSQL/Redis host usage excluded'});for(const p of peers)p.socket.terminate();await delay(100);
  });
 }
}catch(e){report.setupError=e.code||e.name;report.startupCategory=childError.match(/(?:Error|SyntaxError|TypeError)\s*\[?([A-Z_]+)\]?/)?.[1]||null;report.childExitCode=child?.exitCode;}
finally{
 for(const socket of sockets)socket.terminate();await owner?.close();await stop();await db?.end();await pool.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);await pool.end();
 report.passed=report.cases.filter(c=>c.status==='PASS').length;report.failed=report.cases.filter(c=>c.status==='FAIL').length;report.blocked=report.cases.filter(c=>c.status==='BLOCKED').length;report.status=report.setupError||report.failed?'FAIL':report.blocked?'BLOCKED':'PASS';report.finishedAt=new Date().toISOString();
 mkdirSync(new URL(`../../docs/qa/${phase}/`,import.meta.url),{recursive:true});writeFileSync(new URL(`../../docs/qa/${phase}/${moderation?'moderation':'system'}.json`,import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({status:report.status,passed:report.passed,failed:report.failed,blocked:report.blocked,setupError:report.setupError}));if(report.status!=='PASS')process.exitCode=1;
}
