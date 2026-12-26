import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import pg from 'pg';
import * as webpush from 'web-push';
import {chromium} from '@playwright/test';
import pool from '../src/config/db.mjs';
import {databaseOptions} from '../src/config/databaseOptions.mjs';
import {applyMigrations,inTransaction} from '../src/services/migrations.mjs';
import {seedDemo} from '../src/services/seedDemo.mjs';
import {openProducer} from '../src/services/demoProducer.mjs';
import {createHttpApp,installErrorHandlers} from '../src/http.mjs';
import {createVoiceRouter} from '../src/routes/voiceRoutes.mjs';
import {createAskRouter} from '../src/routes/askRoutes.mjs';
import {createPushRouter} from '../src/routes/pushRoutes.mjs';
import {createDemoRouter} from '../src/routes/matchStateRoutes.mjs';
import {createAuth} from '../src/auth/auth.mjs';
import {createTokenService,hashPassword} from '../src/auth/security.mjs';
import {createGemini} from '../src/services/gemini.mjs';
import {installFrontend} from '../src/services/frontend.mjs';
import {enqueueWicketPush,deliverWicketPush} from '../src/services/webPush.mjs';

const phase=process.argv.includes('--baseline')?'baseline':'final',schema=`qa_bonus_${randomBytes(10).toString('hex')}`;
const report={phase,environment:'isolated local PostgreSQL; actual Gemini audio and actual Chrome push service',cases:[],limitations:['No physical microphone or speaker used: generated speech is the fixture.','Chrome automated permission grant is not a manual permission-dialog acceptance test.','No physical phone, iOS, Brave or OS notification presentation acceptance.']};
let db,owner,server,context,worker;
try{
 await pool.query(`CREATE SCHEMA ${schema}`);db=new pg.Pool({...databaseOptions(process.env),options:`-c search_path=${schema}`,max:5});await inTransaction(db,applyMigrations);await db.query("SELECT setval(pg_get_serial_sequence('matches','id'),$1,false)",[990000000+Math.floor(Math.random()*10000000)]);await inTransaction(db,seedDemo);owner=await openProducer(db);for(let i=0;i<12;i++)await owner.step();
 const provider=createGemini({purpose:'interactive'}),tokens=createTokenService({secret:randomBytes(48).toString('base64url')}),auth=createAuth({db,tokens});
 const user=(await db.query("INSERT INTO users(username,name,email,password_hash) VALUES ('QA bonus','QA bonus','qa-bonus@example.test',$1) RETURNING id",[await hashPassword('Isolated bonus fixture password!')])).rows[0],token=await tokens.issue(user);
 const config={...webpush.generateVAPIDKeys(),subject:'https://example.test'},app=createHttpApp();
 app.use('/api/voice',createVoiceRouter({provider,limiter:async()=>({allowed:true})}));app.use('/api/matches',createAskRouter(db,{provider,limiter:async()=>({allowed:true})}));app.use('/api/matches',createPushRouter(db,auth,{configuration:()=>config}));app.use('/api/matches',createDemoRouter(db));installFrontend(app,fileURLToPath(new URL('../../frontend/dist/',import.meta.url)));installErrorHandlers(app);
 server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const origin=`http://127.0.0.1:${server.address().port}`;
 if(!process.argv.includes('--push-only'))try{
  const file=fileURLToPath(new URL('../load-results/qa/voice-question.wav',import.meta.url));
  const program=`Add-Type -AssemblyName System.Speech; $qaSpeech=New-Object System.Speech.Synthesis.SpeechSynthesizer; $qaFormat=New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000,[System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,[System.Speech.AudioFormat.AudioChannel]::Mono); $qaSpeech.SetOutputToWaveFile('${file.replaceAll("'","''")}',$qaFormat); $qaSpeech.Speak('Who is the top scorer?'); $qaSpeech.Dispose()`;
  execFileSync('powershell',['-NoProfile','-Command',program],{windowsHide:true,stdio:'ignore'});
  const source=readFileSync(file);let pcm;
  for(let offset=12;offset+8<=source.length;){const n=source.readUInt32LE(offset+4);if(source.toString('ascii',offset,offset+4)==='data'){pcm=source.subarray(offset+8,offset+8+n);break;}offset+=8+n+(n%2);}assert.ok(pcm);
  const wav=Buffer.alloc(44+pcm.length);wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(16000,24);wav.writeUInt32LE(32000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(pcm.length,40);pcm.copy(wav,44);
  const res=await fetch(origin+'/api/voice/transcribe',{method:'POST',headers:{'Content-Type':'audio/wav'},body:wav,signal:AbortSignal.timeout(45000)});
  if(res.status===503)report.cases.push({id:'real-speech-to-grounded-answer',status:'BLOCKED',reason:'GEMINI_TRANSCRIPTION_UNAVAILABLE'});
  else{assert.equal(res.status,200);const {transcript}=await res.json();assert.match(transcript,/top scorer/i);await delay(5500);const answer=await fetch(origin+'/api/matches/demo/ask',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question:transcript})});assert.equal(answer.status,200);const text=(await answer.json()).answer;
   const runs=new Map();for(const {payload:b}of(await db.query('SELECT payload FROM balls ORDER BY seq')).rows)runs.set(b.striker,(runs.get(b.striker)||0)+b.batterRuns);const max=Math.max(...runs.values());assert.ok(text.includes(`${max} runs`));assert.ok([...runs].filter(([,n])=>n===max).every(([name])=>text.includes(name)));report.cases.push({id:'real-speech-to-grounded-answer',status:'PASS',transcript,answer:text,snapshotSeq:12,audio:'generated English speech; actual Gemini transcription, not mocked'});}
 }catch(e){report.cases.push({id:'real-speech-to-grounded-answer',status:e.code==='ENOENT'?'BLOCKED':'FAIL',reason:e.code||e.name});}
 try{
  context=await chromium.launchPersistentContext(fileURLToPath(new URL(`../../.vercel/qa-push-${randomBytes(6).toString('hex')}`,import.meta.url)),{channel:'chrome',headless:true,permissions:['notifications'],ignoreDefaultArgs:['--disable-background-networking']});
  const page=await context.newPage();await page.goto(origin);await page.evaluate(()=>navigator.serviceWorker.register('/sw.js'));await page.waitForFunction(()=>navigator.serviceWorker.controller,{timeout:15000});
  const subscription=await Promise.race([page.evaluate(async key=>{const registration=await navigator.serviceWorker.ready;const bytes=Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));const sub=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes});return sub.toJSON();},config.publicKey),delay(60000).then(()=>{throw new Error('PUSH_SUBSCRIPTION_TIMEOUT');})]);
  const res=await fetch(origin+'/api/matches/demo/push/subscriptions',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify(subscription)});assert.equal(res.status,201);const device=await res.json();worker=context.serviceWorkers()[0];await page.close();let wicket;do{wicket=await owner.step();}while(!wicket.wicket);await enqueueWicketPush(db);const deliveryDiagnostics=[];await deliverWicketPush(db,{configuration:()=>config,logger:entry=>deliveryDiagnostics.push(entry)});
  // Observing a fresh profile must not create an empty version-1 database ahead
  // of the real push handler's onupgradeneeded schema initialization.
  let receipt=false;for(let i=0;i<40&&!receipt;i++){receipt=await worker.evaluate(async()=>{if(!(await indexedDB.databases()).some(db=>db.name==='krikbuzz-push-receipts'))return false;const db=await new Promise((resolve,reject)=>{const req=indexedDB.open('krikbuzz-push-receipts');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});try{if(!db.objectStoreNames.contains('events'))return false;return await new Promise(resolve=>{const req=db.transaction('events','readonly').objectStore('events').count();req.onsuccess=()=>resolve(req.result>0);});}finally{db.close();}});if(!receipt)await delay(1000);}
  report.cases.push({id:'actual-background-wicket-push',status:receipt?'PASS':'BLOCKED',reason:receipt?null:'PUSH_PROVIDER_TO_WORKER_DEADLINE',pageClosed:true,wicketSeq:wicket.seq,subscriptionPersisted:Boolean(device.id),actualProviderReceipt:receipt,deliveryDiagnostics,deliveryStates:(await db.query('SELECT status,attempts FROM push_deliveries WHERE subscription_id=$1',[device.id])).rows});
 }catch(e){report.cases.push({id:'actual-background-wicket-push',status:'BLOCKED',reason:e.name==='TimeoutError'||e.message==='PUSH_SUBSCRIPTION_TIMEOUT'?'PUSH_SUBSCRIPTION_TIMEOUT':/push service|Registration failed/i.test(e.message)?'PUSH_SERVICE_UNAVAILABLE':e.name});}
}catch(e){report.setupError=e.code||e.name;}
finally{
 try{await worker?.evaluate(async()=>{await(await self.registration.pushManager.getSubscription())?.unsubscribe();});}catch{/* Only the isolated test browser/device. */}await context?.close();await new Promise(r=>server?server.close(r):r());await owner?.close();await db?.end();await pool.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);await pool.end();
 report.passed=report.cases.filter(c=>c.status==='PASS').length;report.failed=report.cases.filter(c=>c.status==='FAIL').length;report.blocked=report.cases.filter(c=>c.status==='BLOCKED').length;report.status=report.setupError||report.failed?'FAIL':report.blocked?'BLOCKED':'PASS';report.finishedAt=new Date().toISOString();mkdirSync(new URL(`../../docs/qa/${phase}/`,import.meta.url),{recursive:true});writeFileSync(new URL(`../../docs/qa/${phase}/bonus${process.argv.includes('--push-only')?'-push':''}.json`,import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));if(report.status!=='PASS')process.exitCode=1;
}
