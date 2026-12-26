import {readFileSync,writeFileSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import WebSocket from 'ws';
import {parse} from 'dotenv';
import pg from 'pg';
import {databaseOptions} from '../src/config/databaseOptions.mjs';
import {createMatchStream} from '../../frontend/src/services/matchStream.mjs';
const origin='https://krikbuzz-live-arena.vercel.app',report={origin,mode:'managed publisher restart; production client and SQL fallback',status:'RUNNING'};
let stream,db;const accepted=[],states=[];
async function cli(command){return new Promise((resolve,reject)=>{const child=process.platform==='win32'?spawn('cmd.exe',['/d','/s','/c',`npm exec --offline --package=vercel -- vercel ${command}`],{windowsHide:true,stdio:['ignore','pipe','pipe']}):spawn('sh',['-c',`npm exec --offline --package=vercel -- vercel ${command}`],{stdio:['ignore','pipe','pipe']});let output='';child.stdout.on('data',d=>{output+=d;});child.stderr.on('data',()=>{});child.on('error',()=>reject(new Error('CLI_FAILED')));child.on('exit',code=>{if(code!==0)return reject(new Error('CLI_FAILED'));try{resolve(JSON.parse(output));}catch{reject(new Error('CLI_RESULT_INVALID'));}});});}
async function until(check,ms=60000){const deadline=Date.now()+ms;while(Date.now()<deadline){if(await check())return;await delay(200);}throw new Error('RESTART_ACCEPTANCE_TIMEOUT');}
const snapshot=()=>fetch(origin+'/api/matches/demo',{signal:AbortSignal.timeout(10000)}).then(r=>r.json());
try{
 const linked=JSON.parse(readFileSync(new URL('../../.vercel/project.json',import.meta.url)));if(linked.projectName!=='krikbuzz-live-arena')throw new Error('PROJECT_GUARD_FAILED');
 const initial=await snapshot();report.startSeq=Number(initial.match.last_seq);
 class PublicSocket extends WebSocket{constructor(url){super(url,{origin});}}
 stream=createMatchStream({url:origin.replace('https:','wss:')+'/ws',matchId:'demo',initialSeq:report.startSeq,WebSocketImpl:PublicSocket,onBall:b=>accepted.push(b),onStatus:s=>states.push(s)});
 await until(()=>accepted.length>=2);
 const listing=await cli('daemons list --project krikbuzz-live-arena --json --scope hacthon1');const publisher=listing.daemons.find(d=>d.name==='publisher');const old=publisher?.instances?.items?.find(i=>i.alive);if(!old||!/^dmni_[a-z0-9]+$/.test(old.id))throw new Error('PUBLISHER_NOT_READY');
 db=new pg.Pool({...databaseOptions(parse(readFileSync(new URL('../../.vercel/production.env',import.meta.url)))),max:1,connectionTimeoutMillis:10000});
 const oldProcess=(await db.query("SELECT instance_id FROM worker_heartbeats WHERE kind='publisher' AND last_seen_at>clock_timestamp()-INTERVAL '20 seconds' ORDER BY last_seen_at DESC LIMIT 1")).rows[0];if(!oldProcess)throw new Error('PUBLISHER_HEARTBEAT_NOT_DEPLOYED');
 const previousIds=(await db.query("SELECT instance_id FROM worker_heartbeats WHERE kind='publisher'")).rows.map(row=>row.instance_id);
 report.beforeRestartSeq=Number((await snapshot()).match.last_seq);await cli(`daemons instances restart ${old.id} --project krikbuzz-live-arena --json --scope hacthon1`);report.restartRequested=true;
 await until(async()=>{const fresh=(await db.query("SELECT instance_id FROM worker_heartbeats WHERE kind='publisher' AND NOT(instance_id=ANY($1::uuid[])) AND last_seen_at>clock_timestamp()-INTERVAL '20 seconds' LIMIT 1",[previousIds])).rows[0];if(fresh){report.newPublisherReady=true;report.publisherProcessChanged=true;return true;}return false;},120000);
 await until(()=>accepted.at(-1)?.seq>=report.beforeRestartSeq+6);
 const final=await snapshot();report.afterRestartSeq=Number(final.match.last_seq);report.producerHealthy=final.producer.healthy;
 report.exactContiguous=accepted.every((ball,index)=>ball.seq===report.startSeq+index+1);report.acceptedDeliveries=accepted.length;report.maxGenerationGapMs=Math.max(...accepted.slice(1).map((ball,index)=>Date.parse(ball.occurredAt)-Date.parse(accepted[index].occurredAt)));
 await until(async()=>{const row=(await db.query("SELECT COUNT(*) FILTER(WHERE published_at IS NULL)::int AS pending,COUNT(*)::int AS total FROM outbox WHERE event_type='ball' AND ball_seq BETWEEN $1 AND $2",[report.beforeRestartSeq,accepted.at(-1).seq])).rows[0];report.ballNotificationsPublished=row.total;return row.pending===0;},30000);
 report.streamStates=[...new Set(states)];report.status=report.newPublisherReady&&report.exactContiguous&&report.producerHealthy&&report.afterRestartSeq>report.beforeRestartSeq?'PASSED':'FAILED';if(report.status!=='PASSED')process.exitCode=1;
}catch(error){report.status='FAILED';report.category=/^[A-Z0-9_]+$/.test(error.message)?error.message:'REDACTED';process.exitCode=1;}
finally{stream?.close();await db?.end();report.finishedAt=new Date().toISOString();writeFileSync(new URL('../../docs/final-public-restart-report.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));}
