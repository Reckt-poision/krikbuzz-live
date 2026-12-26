import {writeFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium,expect} from '@playwright/test';

const report={status:'RUNNING',commit:'66ecb25',origin:'https://krikbuzz-live-arena.vercel.app',startedAt:new Date().toISOString()};
let browser;
function checkpoint(stage){report.stage=stage;writeFileSync(new URL('../../docs/final-public-prediction-panel-report.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({stage,firstMatchId:report.firstMatchId,nextMatchId:report.nextMatchId}));}
try{
    browser=await chromium.launch();const page=await browser.newPage();const errors=[];
    page.on('pageerror',e=>errors.push(e.name));await page.goto(report.origin);
    const selector=page.getByRole('combobox',{name:'Interactive match',exact:true});
    await expect.poll(()=>selector.inputValue()).toMatch(/^\d+$/);
    report.firstMatchId=await selector.inputValue();
    async function singlePanel(){
        await expect(page.getByRole('heading',{name:'Predict the next over',exact:true})).toHaveCount(1);
        await expect(page.locator('#prediction-panel')).toHaveCount(1);
        await expect(page.getByRole('heading',{name:'Live leaderboard',exact:true})).toHaveCount(1);
        await expect(page.getByRole('region',{name:'Innings highlights',exact:true})).toHaveCount(1);
        await expect(page.getByRole('region',{name:'Fan chat',exact:true})).toHaveCount(1);
        await expect(page.getByRole('group',{name:'Predict runs bucket'}).getByRole('button')).toHaveCount(3);
    }
    await singlePanel();report.onePanelOnLoad=true;checkpoint('ONE_PANEL_ON_LOAD');
    const deadline=Date.now()+180000;let next,lastProgress=0;
    while(Date.now()<deadline){
        await singlePanel();const id=await selector.inputValue();
        if(id!==report.firstMatchId&&/^\d+$/.test(id)){next=id;break;}
        if(Date.now()-lastProgress>30000){lastProgress=Date.now();checkpoint('WAITING_FOR_MATCH_CHANGE');}await delay(2000);
    }
    if(!next)throw new Error('MATCH_CHANGE_TIMEOUT');report.nextMatchId=next;
    await singlePanel();report.onePanelAfterMatchChange=true;
    await page.setViewportSize({width:375,height:812});await singlePanel();report.onePanelOnMobile=true;
    report.noRuntimeErrors=errors.length===0;report.status=report.noRuntimeErrors?'PASSED':'FAILED';if(report.status!=='PASSED')process.exitCode=1;
}catch(error){report.status='FAILED';report.category=/^[A-Z_]+$/.test(error.message)?error.message:error.name;process.exitCode=1;}
finally{await browser?.close();report.finishedAt=new Date().toISOString();checkpoint('FINISHED');console.log(JSON.stringify(report));}
