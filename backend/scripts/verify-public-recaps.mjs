import {writeFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium,expect} from '@playwright/test';

const origin='https://krikbuzz-live-arena.vercel.app',report={origin,status:'RUNNING',aiRefinementObserved:false,startedAt:new Date().toISOString()};let browser;
function checkpoint(stage){report.stage=stage;writeFileSync(new URL('../../docs/final-public-recap-recovery-report.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({stage,firstMatchId:report.firstMatchId,nextMatchId:report.nextMatchId}));}
async function summaries(id){
    for(let attempt=0;attempt<3;attempt++)try{const r=await fetch(origin+`/api/matches/${id}/summaries?includePrevious=1`,{signal:AbortSignal.timeout(15000)});if(!r.ok)throw new Error('SUMMARY_HTTP_FAILED');return await r.json();}catch(error){if(attempt===2)throw error;await delay(1000);}
}
try{
    browser=await chromium.launch();const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];
    page.on('pageerror',e=>errors.push(e.name));await page.goto(origin);
    const selector=page.getByRole('combobox',{name:'Interactive match',exact:true}),region=page.getByRole('region',{name:'Innings highlights',exact:true});
    await expect.poll(()=>selector.inputValue()).toMatch(/^\d+$/);report.firstMatchId=await selector.inputValue();
    await expect(region.getByRole('article').first()).toBeVisible({timeout:20000});report.recapVisibleOnLoad=true;
    await expect(region).toHaveCount(1);
    const refreshed=page.waitForResponse(r=>r.url().includes('/summaries')&&r.request().method()==='GET');
    await region.getByRole('button',{name:'Latest summaries',exact:true}).click();await refreshed;
    await expect(region.getByRole('article').first()).toBeVisible();report.latestButtonWorks=true;
    let data=await summaries(report.firstMatchId);report.initialRecapMatchId=data.context.matchId;report.initialSources=[...new Set(data.summaries.map(s=>s.source))];
    if(!data.summaries.length||!data.summaries.every(s=>s.highlights.length===3&&['ai','scorecard'].includes(s.source)))throw new Error('INVALID_PUBLIC_RECAP');
    checkpoint('RECAPS_VISIBLE');const deadline=Date.now()+260000;let lastProgress=0,next;
    while(Date.now()<deadline){
        const id=await selector.inputValue();if(id!==report.firstMatchId&&/^\d+$/.test(id)){next=id;break;}
        if(Date.now()-lastProgress>30000){lastProgress=Date.now();checkpoint('WAITING_FOR_NATURAL_HANDOVER');}await delay(2000);
    }
    if(!next)throw new Error('HANDOVER_TIMEOUT');report.nextMatchId=next;
    await expect(region.getByRole('article').first()).toBeVisible({timeout:15000});
    await expect(region.getByRole('status',{name:'Recap match'})).toContainText('Previous completed match',{timeout:10000});report.previousMatchClearlyLabeled=true;
    checkpoint('PREVIOUS_RECAP_PRESERVED');let current;
    while(Date.now()<deadline){
        data=await summaries(next);
        if(data.context.matchId===next&&data.summaries.length){current=data;break;}
        if(Date.now()-lastProgress>30000){lastProgress=Date.now();checkpoint('WAITING_FOR_CURRENT_INNINGS_END');}await delay(1000);
    }
    if(!current)throw new Error('COMPLETED_INNINGS_RECAP_TIMEOUT');
    report.currentSources=[...new Set(current.summaries.map(s=>s.source))];report.threeGroundedHighlights=current.summaries.every(s=>s.highlights.length===3);report.currentRecapMatchId=current.context.matchId;
    await expect(region.getByRole('status',{name:'Recap match'})).toContainText('Current match',{timeout:15000});report.currentRecapUpdatesAutomatically=true;
    for(let i=0;i<20;i++){
        data=await summaries(next);if(data.summaries.some(s=>s.source==='ai')){report.aiRefinementObserved=true;break;}await delay(1500);
    }
    await page.setViewportSize({width:375,height:812});report.mobileNoOverflow=await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
    report.noRuntimeErrors=errors.length===0;report.status=report.threeGroundedHighlights&&report.currentRecapUpdatesAutomatically&&report.previousMatchClearlyLabeled&&report.mobileNoOverflow&&report.noRuntimeErrors?'PASSED':'FAILED';if(report.status!=='PASSED')process.exitCode=1;
}catch(error){report.status='FAILED';report.category=/^[A-Z_]+$/.test(error.message)?error.message:error.name;process.exitCode=1;}
finally{await browser?.close();report.finishedAt=new Date().toISOString();checkpoint('FINISHED');console.log(JSON.stringify(report));}
