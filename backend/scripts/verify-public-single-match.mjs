import {writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium,expect} from '@playwright/test';

const origin='https://krikbuzz-live-arena.vercel.app';
const report={status:'RUNNING',origin,commit:'a074de7',startedAt:new Date().toISOString()};
let browser;
function checkpoint(stage){report.stage=stage;writeFileSync(new URL('../../docs/final-public-single-match-report.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({stage,firstMatchId:report.firstMatchId,nextMatchId:report.nextMatchId}));}
async function api(path){
    for(let attempt=0;attempt<4;attempt++){
        try{const r=await fetch(origin+'/api/'+path,{signal:AbortSignal.timeout(15000)});if(!r.ok)throw new Error('PUBLIC_READ_FAILED');return await r.json();}
        catch(error){if(attempt===3)throw error;await delay(1000);}
    }
}
try{
    browser=await chromium.launch();const page=await browser.newPage({viewport:{width:1440,height:1000}});
    const paths=new Set(),errors=[];page.on('pageerror',e=>errors.push(e.name));page.on('request',r=>{const url=new URL(r.url());if(url.pathname.startsWith('/api/matches/'))paths.add(url.pathname);});
    await page.goto(origin);
    let first;
    const deadline=Date.now()+210000;
    while(Date.now()<deadline){const matches=await api('matches');const live=matches.filter(m=>m.status==='live');if(live.length===1&&live[0].id!=='demo'){first=live[0];break;}await delay(2000);}
    if(!first)throw new Error('ONE_ACTIVE_FIXTURE_REQUIRED');report.firstMatchId=first.id;
    const featured=page.getByRole('region',{name:'Featured match',exact:true});
    for(const team of [first.team1_name,first.team2_name])await expect(featured.getByRole('heading',{name:team,exact:true})).toBeVisible({timeout:15000});
    await expect(page.locator('[data-match-id="demo"]')).toHaveCount(0);
    await expect(page.locator('.match-card').filter({has:page.getByText('LIVE MATCH',{exact:true})})).toHaveCount(1);
    await expect(page.getByRole('combobox',{name:'Interactive match',exact:true})).toHaveValue(String(first.id));
    await expect(featured.locator('.score h2')).toHaveText(/\d+\/\d+/);
    await expect(featured.locator('.team-innings-score')).toHaveCount(2);
    await featured.getByText('Batting & bowling scorecard',{exact:true}).click();
    await expect(featured.getByRole('table',{name:'Batting',exact:true})).toBeVisible({timeout:20000});
    report.featuredTeamsMatch=true;report.teamScoresVisible=true;report.playerFiguresVisible=true;
    await expect.poll(()=>['chat','leaderboard','summaries','commentary'].every(s=>paths.has(`/api/matches/${first.id}/${s}`)),{timeout:15000}).toBe(true);report.fanFeaturesScoped=true;
    await delay(10000);
    const fixedBefore=(await api('matches/demo')).match.last_seq;
    const seqBefore=first.last_seq;
    await delay(8000);
    report.fixedDemoPaused=(await api('matches/demo')).match.last_seq===fixedBefore;
    report.activeFixtureProgressed=(await api(`matches/${first.id}`)).match.last_seq>seqBefore;
    await featured.screenshot({path:fileURLToPath(new URL('../load-results/single-live-featured.png',import.meta.url))});
    checkpoint('ONE_MATCH_AND_SCORE_VERIFIED');let next,lastProgress=0;
    while(Date.now()<deadline){
        const live=(await api('matches')).filter(m=>m.status==='live');
        if(live.length>1)throw new Error('MULTIPLE_LIVE_FIXTURES');
        if(live.length===1&&live[0].id!==first.id){next=live[0];break;}
        if(Date.now()-lastProgress>30000){lastProgress=Date.now();checkpoint('WAITING_FOR_NATURAL_HANDOVER');}await delay(2500);
    }
    if(!next)throw new Error('NATURAL_HANDOVER_TIMEOUT');report.nextMatchId=next.id;
    for(const team of [next.team1_name,next.team2_name])await expect(featured.getByRole('heading',{name:team,exact:true})).toBeVisible({timeout:15000});
    await expect(page.getByRole('combobox',{name:'Interactive match',exact:true})).toHaveValue(String(next.id),{timeout:15000});
    await expect(page.locator('[data-match-id="demo"]')).toHaveCount(0);report.dashboardFollowsSuccessor=true;
    await page.setViewportSize({width:375,height:812});report.mobileNoOverflow=await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
    report.noRuntimeErrors=errors.length===0;
    report.status=report.fixedDemoPaused&&report.activeFixtureProgressed&&report.dashboardFollowsSuccessor&&report.mobileNoOverflow&&report.noRuntimeErrors?'PASSED':'FAILED';if(report.status!=='PASSED')process.exitCode=1;
}catch(error){report.status='FAILED';report.category=/^[A-Z_]+$/.test(error.message)?error.message:error.name;process.exitCode=1;}
finally{await browser?.close();report.finishedAt=new Date().toISOString();checkpoint('FINISHED');console.log(JSON.stringify(report));}
