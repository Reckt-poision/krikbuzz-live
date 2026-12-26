import {readFileSync,writeFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium,expect} from '@playwright/test';

const origin='https://krikbuzz-live-arena.vercel.app';
const report={status:'RUNNING',deployedCommit:'46e0d46',origin,startedAt:new Date().toISOString(),enabledByOwnerRequest:true};
let token,browser;
function checkpoint(stage){report.stage=stage;writeFileSync(new URL('../../docs/final-public-rotation-report.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({stage,firstMatchId:report.firstMatchId,nextMatchId:report.nextMatchId}));}
async function api(path,data){
    for(let attempt=0;attempt<4;attempt++){
        try{
            const r=await fetch(origin+'/api/'+path,{method:data?'PUT':'GET',headers:{...(token?{Authorization:`Bearer ${token}`}:{}) ,...(data?{'Content-Type':'application/json'}:{})},...(data?{body:JSON.stringify(data)}:{}),signal:AbortSignal.timeout(15000)});
            if(!r.ok)throw new Error(`PUBLIC_ROTATION_HTTP_${r.status}`);return await r.json();
        }catch(error){
            if(data||attempt===3||/^PUBLIC_ROTATION_HTTP_4/.test(error.message))throw error;
            report.transientReadRetries=(report.transientReadRetries||0)+1;await delay(1000);
        }
    }
}
try{
    const admin=JSON.parse(readFileSync(new URL('../../.vercel/admin-access.json',import.meta.url)));
    const login=await fetch(origin+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:admin.email,password:admin.password}),signal:AbortSignal.timeout(15000)});
    if(!login.ok)throw new Error('PUBLIC_ADMIN_LOGIN_FAILED');token=(await login.json()).token;
    report.settings=(await api('admin/rotation',{enabled:true,max_overs:5})).rotation;checkpoint('ROTATION_ENABLED');
    const deadline=Date.now()+360000;let lastProgress=0,first;
    const requestedFirst=Number(process.env.ROTATION_VERIFY_FIRST_MATCH_ID);
    if(requestedFirst)first=(await api(`matches/${requestedFirst}`)).match;
    while(!first&&Date.now()<deadline){
        const records=await api('admin/records'),current=records.matches.find(m=>m.id===records.rotation.current_match_id);
        if(current){first=current;break;}await delay(2000);
    }
    if(!first)throw new Error('NO_READY_FIXTURE_STARTED');report.firstMatchId=first.id;report.firstMaxOvers=first.max_overs;checkpoint('FIRST_FIXTURE_RUNNING');
    let completed;
    while(Date.now()<deadline){
        const state=await api(`matches/${first.id}`);report.firstSeq=state.match.last_seq;
        if(state.match.status==='completed'){completed=state;break;}
        if(Date.now()-lastProgress>30000){lastProgress=Date.now();checkpoint('WAITING_FOR_NATURAL_COMPLETION');}await delay(2500);
    }
    if(!completed)throw new Error('NATURAL_COMPLETION_TIMEOUT');
    const result=await api(`matches/${first.id}/result`);report.firstResultAvailable=result.result_available;report.firstWinner=result.match.winner_team_id;report.firstFinalSeq=completed.match.last_seq;
    checkpoint('FIRST_FIXTURE_COMPLETED');let next;
    while(Date.now()<deadline){const records=await api('admin/records');const candidate=records.matches.find(m=>m.id===records.rotation.current_match_id);if(candidate&&Number(candidate.id)!==Number(first.id)&&Number(candidate.last_seq)>=2){next=candidate;report.rotationStartedMatches=records.rotation.started_matches;break;}await delay(2000);}
    if(!next)throw new Error('SUCCESSOR_NOT_STARTED');report.nextMatchId=next.id;report.nextSeq=Number(next.last_seq);report.differentPair=[next.team1_id,next.team2_id].some(id=>![first.team1_id,first.team2_id].includes(id));
    const preserved=await api(`matches/${first.id}`);report.completedResultPreserved=preserved.match.status==='completed'&&preserved.match.last_seq===report.firstFinalSeq&&preserved.match.winner_team_id===report.firstWinner;
    browser=await chromium.launch();const page=await browser.newPage();await page.goto(origin);await expect(page.locator(`[data-match-id="${next.id}"]`)).toContainText('LIVE MATCH',{timeout:15000});report.successorVisibleToFans=true;
    report.status=report.firstResultAvailable&&report.completedResultPreserved&&report.differentPair&&report.successorVisibleToFans?'PASSED':'FAILED';
    if(report.status!=='PASSED')process.exitCode=1;
}catch(error){report.status='FAILED';report.category=/^[A-Z0-9_]+$/.test(error.message)?error.message:error.name;process.exitCode=1;}
finally{await browser?.close();report.finishedAt=new Date().toISOString();checkpoint('FINISHED');console.log(JSON.stringify(report));}
