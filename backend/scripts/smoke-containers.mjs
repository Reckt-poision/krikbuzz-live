import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import WebSocket from 'ws';

const project=process.env.CONTAINER_TEST_PROJECT;
assert.match(project||'',/^krikbuzz-ci-[0-9]+$/,'Use a dedicated CI Compose project');
const root=fileURLToPath(new URL('../../',import.meta.url));
const command=promisify(execFile);
const overlay=process.env.CONTAINER_TEST_OVERLAY||'compose.ci.yaml';
assert.ok(['compose.ci.yaml','compose.vercel-ci.yaml'].includes(overlay));
const composeArgs=['compose','--project-name',project,'-f','compose.yaml','-f',overlay];
const api=`http://127.0.0.1:${process.env.API_PORT||5000}`;
const web=`http://127.0.0.1:${process.env.WEB_PORT||5173}`;
const sockets=[];
async function compose(...args){return (await command('docker',[...composeArgs,...args],{cwd:root,timeout:120000,maxBuffer:1024*1024})).stdout;}
async function until(check,message,timeout=45000){
  const deadline=Date.now()+timeout;
  while(Date.now()<deadline){if(await check())return;await delay(250);}
  throw new Error(message);
}
async function json(path){const response=await fetch(`${api}${path}`,{signal:AbortSignal.timeout(3000)});assert.equal(response.status,200);return response.json();}
async function healthy(){try{return (await json('/api/health')).status==='ok';}catch{return false;}}
async function databaseSeq(){
  const result=await compose('exec','-T','db','psql','-U',process.env.POSTGRES_USER||'krikbuzz','-d',process.env.POSTGRES_DB||'krikbuzz','-Atc',"SELECT last_seq FROM matches WHERE public_id='demo'");
  const seq=Number(result.trim());assert.ok(Number.isSafeInteger(seq));return seq;
}
function subscribe(since,origin=api){
  const state={lastSeq:since,balls:[],ready:false,readySeq:null,error:null};
  const socket=new WebSocket(`${origin.replace('http:','ws:')}/ws?matchId=demo&since=${since}`,{origin});
  state.socket=socket;sockets.push(socket);
  socket.on('error',()=>{state.error='WEBSOCKET_ERROR';});
  socket.on('message',raw=>{
    try{
      const message=JSON.parse(raw);
      if(message.type==='ball'){
        assert.equal(message.seq,state.lastSeq+1,'Container stream must remain contiguous');
        state.lastSeq=message.seq;state.balls.push(message.seq);
      }else if(message.type==='ready'){
        assert.equal(message.lastSeq,state.lastSeq,'Replay must finish before ready');
        state.readySeq=message.lastSeq;state.ready=true;
      }
    }catch{state.error='ORDERED_REPLAY_FAILED';}
  });return state;
}
async function waitReady(state){await until(()=>{assert.equal(state.error,null);return state.ready;},'WEBSOCKET_NOT_READY');}

try{
  await until(healthy,'CONTAINER_API_NOT_READY');
  const first=await json('/api/matches/demo');
  await until(async()=>Number((await json('/api/matches/demo')).match.last_seq)>=first.match.last_seq+3,'VIEWER_INDEPENDENT_PRODUCER_FAILED');
  const snapshot=await json('/api/matches/demo');
  assert.equal(snapshot.producer.healthy,true);
  const html=await fetch(api).then(response=>{assert.equal(response.status,200);return response.text();});
  assert.match(html,/id="root"/,'Production image must serve the built frontend');
  const assets=[...html.matchAll(/(?:src|href)="(\/assets\/[^\"]+)"/g)].map(match=>match[1]);
  assert.ok(assets.length>=2,'Built JS and CSS assets must be linked');
  for(const asset of assets){const response=await fetch(`${api}${asset}`);assert.equal(response.status,200);assert.ok(!response.headers.get('content-type')?.includes('text/html'));}
  const proxied=await fetch(`${web}/api/health`);assert.equal(proxied.status,200);assert.deepEqual(await proxied.json(),{status:'ok'});
  const original=subscribe(snapshot.match.last_seq);await waitReady(original);
  const proxiedSocket=subscribe(original.lastSeq,web);await waitReady(proxiedSocket);proxiedSocket.socket.terminate();
  await until(()=>{assert.equal(original.error,null);return original.balls.length>=2;},'CONTAINER_LIVE_DELIVERY_FAILED');
  const cursor=original.lastSeq;original.socket.terminate();
  await compose('stop','api');
  await until(async()=>await databaseSeq()>=cursor+3,'PRODUCER_STOPPED_WITH_API');
  const offlineSeq=await databaseSeq();
  await compose('start','api');await until(healthy,'API_RESTART_FAILED');
  const recovered=subscribe(cursor);await waitReady(recovered);assert.equal(recovered.error,null);
  assert.ok(recovered.readySeq>=offlineSeq,'Reconnect must recover deliveries committed while the API was stopped');
  const stored=(await json(`/api/matches/demo/balls?since=${cursor}`)).balls.map(ball=>ball.seq).filter(seq=>seq<=recovered.readySeq);
  assert.deepEqual(recovered.balls.filter(seq=>seq<=recovered.readySeq),stored,'Container reconnect must exactly match persisted history');
  const services=(await compose('ps','--services','--status','running')).trim().split(/\r?\n/).sort();
  assert.deepEqual(services,['ai','api','db','frontend','publisher','redis','simulator']);
  console.log(JSON.stringify({status:'VERIFIED_CONTAINER_SMOKE',environment:'isolated GitHub runner; not public deployment',overlay,services:services.length,productionAssets:assets.length,viewerIndependentBalls:3,liveBalls:original.balls.length,apiOfflineBalls:offlineSeq-cursor,replayedBalls:stored.length,realAI:false}));
}finally{for(const socket of sockets)socket.terminate();}
