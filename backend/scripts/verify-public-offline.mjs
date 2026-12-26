import {chromium,expect} from '@playwright/test';
import {writeFileSync} from 'node:fs';
const origin='https://krikbuzz-live-arena.vercel.app',browser=await chromium.launch(),context=await browser.newContext({viewport:{width:375,height:812}});
const report={origin,mode:'public deployed production PWA in Chromium',status:'RUNNING'};
try{
 const page=await context.newPage();await context.addInitScript(()=>{window.publicAccepted=[];window.addEventListener('match-ball',e=>window.publicAccepted.push(e.detail.seq));});
 await page.goto(origin);await expect(page.getByText('WebSocket LIVE',{exact:true})).toBeVisible({timeout:15000});await page.waitForFunction(()=>navigator.serviceWorker.controller&&JSON.parse(localStorage.getItem('krikbuzz.public.demo.v1'))?.scorecard?.scorecard?.length>0);
 const session=await context.newCDPSession(page);await session.send('Page.enable');report.installabilityErrors=(await session.send('Page.getInstallabilityErrors')).installabilityErrors;
 const cached=await page.evaluate(()=>JSON.parse(localStorage.getItem('krikbuzz.public.demo.v1')));report.savedSeq=cached.match.last_seq;
 await context.setOffline(true);await page.reload();await expect(page.getByRole('region',{name:'Saved public scorecard'})).toBeVisible();report.offlineReload=true;report.cachedScorecardVisible=true;
 await expect(page.getByRole('button',{name:'Ask question',exact:true})).toBeDisabled();report.offlineActionsDisabled=true;
 await new Promise(resolve=>setTimeout(resolve,11000));const snapshot=await fetch(origin+'/api/matches/demo').then(r=>r.json());report.reconnectTarget=Number(snapshot.match.last_seq);
 await context.setOffline(false);await expect(page.getByText('WebSocket LIVE',{exact:true})).toBeVisible({timeout:15000});await page.waitForFunction(target=>window.publicAccepted.includes(target),report.reconnectTarget,{timeout:15000});
 const received=await page.evaluate(()=>window.publicAccepted),missed=received.filter(seq=>seq>report.savedSeq&&seq<=report.reconnectTarget);report.recoveredBalls=missed.length;report.orderedExactlyOnce=missed.length===report.reconnectTarget-report.savedSeq&&missed.every((seq,index)=>seq===report.savedSeq+index+1);
 report.noHorizontalOverflow=await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);report.status=report.orderedExactlyOnce&&report.installabilityErrors.length===0?'PASSED':'ACCEPTANCE_GATES_FAILED';if(report.status!=='PASSED')process.exitCode=1;
}catch(error){report.status='FAILED';report.category=error.name;process.exitCode=1;}finally{await context.close();await browser.close();report.finishedAt=new Date().toISOString();writeFileSync(new URL('../../docs/final-public-offline-report.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));}
