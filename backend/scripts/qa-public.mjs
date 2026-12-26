import WebSocket from 'ws';
import {writeFileSync,mkdirSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
const phase=process.argv.includes('--baseline')?'baseline':process.argv.includes('--migration')?'migration':'final',origin=process.argv.find(value=>value.startsWith('--origin='))?.slice('--origin='.length)||'https://krikbuzz-live-arena.vercel.app',wakeControl=process.argv.includes('--http-wake-control');
const parsedOrigin=new URL(origin);if(parsedOrigin.protocol!=='https:'||parsedOrigin.origin!==origin||parsedOrigin.username||parsedOrigin.password)throw new Error('HTTPS_ORIGIN_REQUIRED');
const report={phase,environment:'production read-only HTTPS/WSS',origin,clients:50,status:'RUNNING',profile:wakeControl?'external HTTP wake diagnostic control':'passive evaluator sockets; no application heartbeat or external wake',startedAt:new Date().toISOString()},peers=[];
const get=async path=>{const r=await fetch(origin+'/api/'+path,{signal:AbortSignal.timeout(15000)});if(!r.ok)throw new Error(`HTTP_${r.status}`);return r.json();};
let failure,wakeTimer,wakePending=false;
try{
 const offsets=[];for(let i=0;i<5;i++){const a=Date.now(),r=await get('realtime'),b=Date.now();offsets.push({offset:new Date(r.serverTime).getTime()-(a+b)/2,uncertainty:(b-a)/2});}
 const clock=offsets.sort((a,b)=>a.uncertainty-b.uncertainty)[0];report.clock={method:'lowest-RTT server midpoint; upper latency includes half-RTT uncertainty',...clock};
 report.healthExact=JSON.stringify(await get('health'))==='{"status":"ok"}';
 const initial=(await get('matches/demo')).match;report.startSeq=initial.last_seq;report.demoExists=initial.id==='demo';report.demoListed=(await get('matches')).some(m=>m.id==='demo');
 let latest=initial.last_seq,stopping=false,reconnectAt=null,reconnects=0,lastInnings=null,lastOver=null;const rounds=[];const samples=[],gaps=[];let previousAt;
 function connect(peer){
  peer.offline=false;peer.ready=false;const since=peer.seqs.at(-1)||report.startSeq;
  const socket=new WebSocket(origin.replace('https:','wss:')+`/ws?matchId=demo&since=${since}`,{origin});peer.socket=socket;
  socket.on('error',()=>peer.errors++);socket.on('unexpected-response',(_,r)=>{peer.errors++;r.resume();});
  socket.on('close',()=>{if(!stopping&&!peer.offline)peer.unexpectedCloses++;});
  socket.on('message',raw=>{try{const m=JSON.parse(raw);if(m.type==='ready'){if(m.lastSeq!==(peer.seqs.at(-1)||report.startSeq))peer.orderErrors++;peer.ready=true;peer.readyAfter=m.lastSeq;return;}if(m.type!=='ball')return;
   if(!Number.isSafeInteger(m.seq)||m.seq!==(peer.seqs.at(-1)||report.startSeq)+1){if(peer.seqs.includes(m.seq))peer.duplicates++;else peer.orderErrors++;}
   peer.seqs.push(m.seq);if(peer.ready)peer.latencies.push({seq:m.seq,upper:Date.now()+clock.offset-new Date(m.occurredAt).getTime()+clock.uncertainty});
   if(peer.index===49){latest=m.seq;const occurred=new Date(m.occurredAt).getTime();if(previousAt)gaps.push(occurred-previousAt);previousAt=occurred;
    if(m.inningsComplete)lastInnings=m.seq;
    if(m.overComplete)lastOver=m.seq;
   }
  }catch{peer.errors++;}});
 }
 for(let index=0;index<50;index++){const peer={index,seqs:[],latencies:[],errors:0,duplicates:0,orderErrors:0,unexpectedCloses:0};peers.push(peer);connect(peer);}
 let deadline=Date.now()+20000;while(Date.now()<deadline&&!peers.every(p=>p.ready))await delay(50);report.allConnected=peers.every(p=>p.ready);if(!report.allConnected)throw new Error('FIFTY_CLIENTS_NOT_READY');
 const start=performance.now();let checkpoint=0;
 if(wakeControl)wakeTimer=setInterval(()=>{if(wakePending)return;wakePending=true;get('realtime').catch(()=>{report.wakeFailures=(report.wakeFailures||0)+1;}).finally(()=>{wakePending=false;});},500);
 while(performance.now()-start<120000){
  if(reconnectAt>0&&latest>=reconnectAt){rounds.at(-1).reconnectedAtSeq=latest;rounds.at(-1).missedDeliveries=latest-rounds.at(-1).disconnectedAtSeq;for(const p of peers.slice(0,10))connect(p);reconnects++;reconnectAt=null;}
  if(reconnectAt===null&&peers.slice(0,10).every(p=>p.ready)){
   const kind=!rounds.length&&latest-report.startSeq>=10?'ordinary':rounds.length&&lastInnings===latest&&!rounds.some(r=>r.kind==='innings')?'innings':rounds.length&&lastOver===latest&&!rounds.some(r=>r.kind==='over')?'over':null;
   if(kind){rounds.push({kind,clients:10,disconnectedAtSeq:latest});for(const p of peers.slice(0,10)){p.offline=true;p.ready=false;p.socket.terminate();}reconnectAt=latest+5;}
  }
  if(performance.now()-start>checkpoint){checkpoint+=30000;console.log(JSON.stringify({stage:'PUBLIC_MONITOR',phase,elapsedSeconds:Math.floor((performance.now()-start)/1000),newDemoBalls:latest-report.startSeq}));}
  await delay(100);
 }
 if(reconnectAt>0){for(const p of peers.slice(0,10))connect(p);}
 const end=(await get('matches/demo')).match;report.endSeq=end.last_seq;report.monitorDurationMs=Math.round(performance.now()-start);
 deadline=Date.now()+10000;while(Date.now()<deadline&&!peers.every(p=>p.seqs.at(-1)>=end.last_seq||end.last_seq===report.startSeq))await delay(50);
 stopping=true;const canonical=(await get(`matches/demo/balls?since=${report.startSeq}&limit=200`)).balls.filter(b=>b.seq<=end.last_seq).map(b=>b.seq);
 report.generatedDeliveries=canonical.length;report.expectedMessages=50*canonical.length;report.receivedMessages=peers.reduce((sum,p)=>sum+p.seqs.filter(s=>s<=end.last_seq).length,0);
 report.missingMessages=peers.reduce((sum,p)=>sum+canonical.filter(s=>!p.seqs.includes(s)).length,0);report.duplicateMessages=peers.reduce((s,p)=>s+p.duplicates,0);report.outOfOrder=peers.reduce((s,p)=>s+p.orderErrors,0);
 report.unexpectedDisconnections=peers.reduce((s,p)=>s+p.unexpectedCloses,0);report.reconnectionRounds=reconnects;report.reconnectionEvidence=rounds;report.socketErrors=peers.reduce((s,p)=>s+p.errors,0);
 for(const peer of peers)samples.push(...peer.latencies.filter(s=>s.seq<=end.last_seq).map(s=>s.upper));samples.sort((a,b)=>a-b);
 const pct=p=>samples.length?samples[Math.min(samples.length-1,Math.ceil(samples.length*p)-1)]:null;
 report.latencyUpperMs={samples:samples.length,average:samples.length?samples.reduce((a,b)=>a+b,0)/samples.length:null,p50:pct(.5),p95:pct(.95),p99:pct(.99),maximum:samples.at(-1)??null};
 report.maxInterBallGapMs=gaps.length?Math.max(...gaps):null;report.deliverySuccessPercent=report.expectedMessages?report.receivedMessages/report.expectedMessages*100:null;
 report.status=canonical.length>=35&&report.missingMessages===0&&report.duplicateMessages===0&&report.outOfOrder===0&&report.socketErrors===0&&report.unexpectedDisconnections===0&&report.latencyUpperMs.maximum<=1000&&report.maxInterBallGapMs<=3000&&rounds.length===3&&rounds.every(r=>r.missedDeliveries>=5)?'PASS':'FAIL';
 if(!canonical.length)report.reason='DEMO_DID_NOT_ADVANCE';
}catch(e){failure=e;report.status='FAIL';report.reason=/^[A-Z0-9_]+$/.test(e.message)?e.message:e.name;}
finally{clearInterval(wakeTimer);for(const p of peers){p.offline=true;p.socket?.terminate();}report.finishedAt=new Date().toISOString();mkdirSync(new URL(`../../docs/qa/${phase}/`,import.meta.url),{recursive:true});writeFileSync(new URL(`../../docs/qa/${phase}/${wakeControl?'public-wake-control':'public'}.json`,import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));if(failure||report.status!=='PASS')process.exitCode=1;}
