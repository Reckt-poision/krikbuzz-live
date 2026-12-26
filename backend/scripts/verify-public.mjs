import WebSocket from 'ws';
import {writeFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
const origin='https://krikbuzz-live-arena.vercel.app';
const transportOnly=process.argv.includes('--transport-only');
const numberOfBalls=Number(process.argv.find(arg=>arg.startsWith('--balls='))?.slice(8)||100);
if(!Number.isInteger(numberOfBalls)||numberOfBalls<5||numberOfBalls>100)throw new Error('Invalid diagnostic ball count');
const report={environment:'public Vercel HTTPS/WSS from owner Windows host in India',origin,clients:50,newBalls:numberOfBalls,status:'RUNNING',clockAssumption:'Vercel service and simulator clocks synchronized; web/client clock offset bounded by HTTP round trip'};
const hubIds=new Set();
const peers=[],closeCodes={},timers=new Set(),balls=new Map(),samples=[];let stopping=false,outage=false,pulse;
async function get(path){const r=await fetch(origin+path,{signal:AbortSignal.timeout(15000)});if(!r.ok)throw new Error(`PUBLIC_HTTP_${r.status}`);return r.json();}
function later(fn,ms){const timer=setTimeout(()=>{timers.delete(timer);fn();},ms);timers.add(timer);}
try{
 for(let i=0;i<30;i++){if((await get('/api/realtime')).serverTime)break;if(i===29)throw new Error('PUBLIC_CLOCK_NOT_DEPLOYED');await delay(4000);}
 let clock;
 for(let i=0;i<7;i++){const sent=Date.now(),state=await get('/api/realtime'),received=Date.now();const remote=Date.parse(state.serverTime);if(!Number.isFinite(remote))throw new Error('PUBLIC_CLOCK_INVALID');const next={roundTripMs:received-sent,minOffsetMs:remote-received,maxOffsetMs:remote-sent};if(!clock||next.roundTripMs<clock.roundTripMs)clock=next;}
 report.clock=clock;const start=await get('/api/matches/demo');report.startSeq=Number(start.match.last_seq);report.targetSeq=report.startSeq+numberOfBalls;
 function connect(peer){
  if(stopping||peer.paused)return;peer.ready=false;peer.sessions++;
  const ws=new WebSocket(origin.replace('https:','wss:')+`/ws?matchId=demo&since=${peer.cursor}`,{origin,handshakeTimeout:15000});peer.socket=ws;
  ws.on('error',()=>{peer.errors++;});ws.on('unexpected-response',(_,response)=>{peer.failure=`WS_HTTP_${response.statusCode}`;response.resume();ws.terminate();});
  ws.on('close',code=>{closeCodes[code]=(closeCodes[code]||0)+1;if(!stopping&&!peer.paused&&peer.cursor<report.targetSeq)later(()=>connect(peer),500);});
  ws.on('message',raw=>{
   let message;try{message=JSON.parse(raw);}catch{peer.failure='INVALID_JSON';return;}
   if(message.type==='pong'&&Number.isFinite(message.maxServerFanoutMs))report.maxServerFanoutMs=Math.max(report.maxServerFanoutMs||0,message.maxServerFanoutMs);
   if(message.type==='ready'){peer.ready=true;if(message.hubInstanceId)hubIds.add(message.hubInstanceId);return;}
   if(message.type!=='ball'||message.seq>report.targetSeq)return;
   if(message.seq!==peer.cursor+1){peer.failure=message.seq<=peer.cursor?'DUPLICATE_BALL':'MISSING_BALL';return;}
   peer.cursor=message.seq;peer.accepted.push(message.seq);balls.set(message.seq,message);
   if(peer.ready)samples.push({raw:Date.now()-Date.parse(message.occurredAt),upper:Date.now()+clock.maxOffsetMs-Date.parse(message.occurredAt)});
   else peer.replayed++;
   if(peer.index===0&&numberOfBalls>=60&&message.seq>=report.startSeq+30&&!outage){
    outage=true;report.offlineSeconds=30;
    for(const p of peers.slice(10,20)){p.paused=true;p.pausedAtSeq=p.cursor;p.socket.terminate();later(()=>{p.paused=false;connect(p);},30000);}
   }
  });
 }
 for(let index=0;index<50;index++)peers.push({index,cursor:report.startSeq,accepted:[],ready:false,paused:false,sessions:0,replayed:0,errors:0});
 for(const peer of peers)connect(peer);
 report.applicationHeartbeatMs=250;
 pulse=setInterval(()=>{for(const peer of peers)if(!peer.paused&&peer.socket?.readyState===WebSocket.OPEN)peer.socket.send(JSON.stringify({type:'ping'}));},250);
 const deadline=Date.now()+Math.max(60000,numberOfBalls*3000);
 while(!peers.every(peer=>peer.cursor===report.targetSeq)){
  const failed=peers.find(p=>p.failure);if(failed)throw new Error(failed.failure);
  if(Date.now()>deadline)throw new Error('PUBLIC_LOAD_TIMEOUT');await delay(100);
 }
 for(const peer of peers)if(peer.accepted.length!==numberOfBalls||peer.accepted.some((seq,index)=>seq!==report.startSeq+index+1))throw new Error('PUBLIC_EXACT_REPLAY_FAILED');
 const expected=(await get(`/api/matches/demo/balls?since=${report.startSeq}&limit=200`)).balls.filter(ball=>ball.seq<=report.targetSeq);
 if(expected.length!==numberOfBalls||expected.some((ball,index)=>ball.seq!==report.startSeq+index+1))throw new Error('PUBLIC_STORED_HISTORY_MISMATCH');
 const ordered=[...balls.values()].sort((a,b)=>a.seq-b.seq),gaps=ordered.slice(1).map((ball,index)=>Date.parse(ball.occurredAt)-Date.parse(ordered[index].occurredAt));
 report.distinctPublicHubInstances=hubIds.size;report.exactClientDeliveries=peers.reduce((sum,p)=>sum+p.accepted.length,0);report.reconnectingClients=peers.filter(p=>p.sessions>1).length;report.replayedDeliveries=peers.reduce((sum,p)=>sum+p.replayed,0);report.maxInterBallGapMs=Math.max(...gaps);
 const sorted=samples.map(sample=>sample.upper).sort((a,b)=>a-b);
 report.latencyMs={samples:samples.length,rawMax:Math.max(...samples.map(s=>s.raw)),conservativeUpperMax:sorted.at(-1),conservativeP95:sorted[Math.floor(sorted.length*.95)]};
 stopping=true;for(const peer of peers)peer.socket.terminate();for(const timer of timers)clearTimeout(timer);
 const before=Number((await get('/api/matches/demo')).match.last_seq);await delay(7000);const after=await get('/api/matches/demo');report.deliveriesAfterAllTestClientsClosed=Number(after.match.last_seq)-before;
 report.producerHealthy=after.producer.healthy;report.connectionsAfterTest=(await get('/api/realtime')).activeConnections;
 const aiDeadline=Date.now()+180000;let natural=[];
 if(!transportOnly)do{natural=(await get(`/api/matches/demo/commentary?since=${report.startSeq}&limit=200`)).commentary.filter(line=>line.ballSeq<=report.targetSeq&&line.generationMode==='natural');if(natural.length===numberOfBalls)break;await delay(5000);}while(Date.now()<aiDeadline);
 report.naturalCommentary=natural.length;report.summaryCount=(await get('/api/matches/demo/summaries')).summaries.length;
 report.transportStatus=report.exactClientDeliveries===50*numberOfBalls&&report.latencyMs.conservativeUpperMax<=1000&&report.maxInterBallGapMs<=3000&&report.deliveriesAfterAllTestClientsClosed>=3?'PASSED':'FAILED';
 report.aiAcceptance=transportOnly?'NOT_RUN_PROVIDER_DAILY_QUOTA':natural.length===numberOfBalls?'PASSED':'FAILED';
 report.status=report.transportStatus==='PASSED'?(transportOnly?'TRANSPORT_PASSED_AI_BLOCKED':natural.length===numberOfBalls?'PASSED':'ACCEPTANCE_GATES_FAILED'):'ACCEPTANCE_GATES_FAILED';
 if(report.transportStatus!=='PASSED'||(!transportOnly&&report.aiAcceptance!=='PASSED'))process.exitCode=1;
}catch(error){report.status='FAILED';report.category=/^[A-Z0-9_]+$/.test(error.message)?error.message:'REDACTED';process.exitCode=1;}
finally{report.closeCodes=closeCodes;report.distinctPublicHubInstances=hubIds.size;report.readyClients=peers.filter(p=>p.ready).length;report.peerErrors=peers.reduce((n,p)=>n+p.errors,0);clearInterval(pulse);report.finalCursorRange={min:Math.min(...peers.map(p=>p.cursor)),max:Math.max(...peers.map(p=>p.cursor))};stopping=true;for(const timer of timers)clearTimeout(timer);for(const peer of peers)peer.socket?.terminate();report.finishedAt=new Date().toISOString();writeFileSync(new URL('../../docs/final-public-load-report.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));}
