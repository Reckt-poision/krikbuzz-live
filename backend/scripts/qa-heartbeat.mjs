import WebSocket from 'ws';
import {writeFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
const origin='https://krikbuzz-live-arena.vercel.app',start=(await(await fetch(origin+'/api/matches/demo')).json()).match.last_seq;
const peers=['passive','application heartbeat'].map(profile=>({profile,balls:0,pongs:0,controlPings:0,closes:[],lastSeq:start,hubs:[]}));let stopping=false;
for(const p of peers){p.socket=new WebSocket(origin.replace('https:','wss:')+`/ws?matchId=demo&since=${start}`,{origin});p.socket.on('error',()=>{});p.socket.on('ping',()=>p.controlPings++);p.socket.on('close',(code)=>{if(!stopping)p.closes.push({code,at:new Date().toISOString(),lastSeq:p.lastSeq});});p.socket.on('message',raw=>{const m=JSON.parse(raw);if(m.type==='ready')p.hubs.push(m.hubInstanceId);if(m.type==='pong')p.pongs++;if(m.type==='ball'){p.balls++;p.lastSeq=m.seq;}});}
const timer=setInterval(()=>{const s=peers[1].socket;if(s.readyState===WebSocket.OPEN)s.send('{"type":"ping"}');},250);
for(let i=0;i<5;i++){await delay(15000);console.log(JSON.stringify(peers.map(({profile,balls,pongs,controlPings,closes})=>({profile,balls,pongs,controlPings,closes}))));}
clearInterval(timer);stopping=true;for(const p of peers)p.socket.terminate();
const report={status:'PASS',meaning:'diagnostic executed; compare raw and reference-client profiles, not a 50-client acceptance gate',startSeq:start,profiles:peers.map(({socket,...p})=>p),finishedAt:new Date().toISOString()};writeFileSync(new URL('../../docs/qa/final/heartbeat-diagnosis.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
