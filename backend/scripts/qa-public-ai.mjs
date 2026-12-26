import {mkdirSync,writeFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
const origin='https://krikbuzz-live-arena.vercel.app',report={environment:'production read-only public API',origin,cases:[],startedAt:new Date().toISOString()};
const get=async path=>{let failure;for(let attempt=0;attempt<3;attempt++){try{const r=await fetch(origin+'/api/'+path,{signal:AbortSignal.timeout(10000)});if(!r.ok)throw new Error(`HTTP_${r.status}`);return await r.json();}catch(e){failure=e;report.readRetries=(report.readRetries||0)+1;if(attempt<2)await delay(500);}}throw failure;};
try{
 const start=(await get('matches/demo')).match.last_seq,deadline=Date.now()+150000;report.startSeq=start;
 let target=null,covered=[],freshSummary=null,latest=start,lastLog=0;
 while(Date.now()<deadline){
  const state=await get('matches/demo');latest=state.match.last_seq;if(latest>=start+10)target=start+10;
  const lines=(await get(`matches/demo/commentary?since=${start}&limit=200`)).commentary;
  covered=lines.filter(line=>line.ballSeq>start&&line.ballSeq<=start+10&&line.source==='ai'&&line.generationMode==='natural');
  const summaries=await get('matches/demo/summaries?includePrevious=1');
  freshSummary=(summaries.summaries||[]).find(s=>s.source==='ai'&&Array.isArray(s.highlights)&&s.highlights.length===3&&new Date(s.createdAt||s.created_at||s.savedAt).getTime()>=new Date(report.startedAt).getTime());
  if(target&&new Set(covered.map(c=>c.ballSeq)).size===10&&freshSummary)break;
  if(Date.now()-lastLog>=30000){lastLog=Date.now();console.log(JSON.stringify({stage:'PUBLIC_REAL_AI',newBalls:latest-start,naturalCommentary:covered.length,freshThreeHighlightSummary:Boolean(freshSummary)}));}
  await delay(2500);
 }
 report.observedEndSeq=latest;report.targetSeq=start+10;report.naturalCommentarySequences=[...new Set(covered.map(c=>c.ballSeq))];report.freshSummary=freshSummary?{innings:freshSummary.innings,highlights:freshSummary.highlights,source:freshSummary.source}:null;
 report.cases.push({id:'production-ten-consecutive-real-commentary',status:report.naturalCommentarySequences.length===10?'PASS':'FAIL',expected:10,actual:report.naturalCommentarySequences.length});
 report.cases.push({id:'production-fresh-three-ai-highlights',status:freshSummary?'PASS':'FAIL'});
}catch(e){report.cases.push({id:'production-ai-read-only-monitor',status:'BLOCKED',reason:/^HTTP_\d+$/.test(e.message)?e.message:e.name});}
report.status=report.cases.every(c=>c.status==='PASS')?'PASS':report.cases.some(c=>c.status==='FAIL')?'FAIL':'BLOCKED';report.finishedAt=new Date().toISOString();mkdirSync(new URL('../../docs/qa/final/',import.meta.url),{recursive:true});writeFileSync(new URL('../../docs/qa/final/public-ai.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));if(report.status!=='PASS')process.exitCode=1;
