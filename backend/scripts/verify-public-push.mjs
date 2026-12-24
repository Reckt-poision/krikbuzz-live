import {readFileSync,writeFileSync} from 'node:fs';
import {chromium,expect} from '@playwright/test';
import {setTimeout as delay} from 'node:timers/promises';
const origin='https://krikbuzz-live-plum.vercel.app',fan=JSON.parse(readFileSync(new URL('../../.vercel/public-test-fans.json',import.meta.url)))[0];
const report={origin,mode:'actual Chromium PushManager/provider attempt; not phone acceptance',status:'RUNNING'},browser=await chromium.launch(),context=await browser.newContext({permissions:['notifications']});let device,token,worker;
try{
 const page=await context.newPage();await page.goto(origin);await page.waitForFunction(()=>navigator.serviceWorker.controller);
 await page.getByRole('button',{name:'Sign in',exact:true}).click();await page.getByLabel('Email',{exact:true}).fill(fan.email);await page.getByLabel('Password',{exact:true}).fill(fan.password);
 const signed=page.waitForResponse(r=>r.url().endsWith('/api/auth/login')&&r.status()===200);await page.locator('.auth-dialog').getByRole('button',{name:'Sign in',exact:true}).click();token=(await (await signed).json()).token;
 const region=page.getByRole('region',{name:'Wicket notifications',exact:true});await expect(region.getByRole('button',{name:'Enable wicket notifications'})).toBeEnabled();await region.getByRole('button',{name:'Enable wicket notifications'}).click();
 for(let i=0;i<25;i++){
  device=await page.evaluate(()=>{try{return JSON.parse(localStorage.getItem('krikbuzz-push-device'));}catch{return null;}});if(device)break;
  const error=await region.getByRole('alert').textContent();if(error?.trim()){report.safeBrowserError=error.replace(/https?:\/\/\S+/g,'[push URL]').replace(/[A-Za-z0-9_=-]{40,}/g,'[redacted]').slice(0,250);report.browserError=error.includes('push service')?'PUSH_SERVICE_UNAVAILABLE':error.toLowerCase().includes('permission')?'PERMISSION_DENIED':'SUBSCRIBE_FAILED';break;}await delay(1000);
 }
 if(!device){report.status='BLOCKED';report.category=report.browserError||'BROWSER_PUSH_SUBSCRIBE_TIMEOUT';}
 else{
  report.subscriptionPersisted=true;worker=context.serviceWorkers()[0];await page.close();report.pageClosed=true;
  for(let i=0;i<60;i++){const count=await worker.evaluate(async()=> (await self.registration.getNotifications()).filter(n=>n.title==='Wicket! Krikbuzz Live').length);if(count){report.actualProviderNotification=true;break;}await delay(1000);}
  report.status=report.actualProviderNotification?'PASSED_CHROMIUM_PHONE_PENDING':'BLOCKED';if(!report.actualProviderNotification)report.category='NO_BACKGROUND_NOTIFICATION_WITHIN_DEADLINE';
 }
}catch(error){report.status='BLOCKED';report.category=error.name;}
finally{
 if(device&&token){try{await worker?.evaluate(async()=>{const sub=await self.registration.pushManager.getSubscription();await sub?.unsubscribe();});const r=await fetch(origin+`/api/matches/demo/push/subscriptions/${device.id}`,{method:'DELETE',headers:{Authorization:`Bearer ${token}`}});report.testSubscriptionRemoved=r.status===204;}catch{report.testSubscriptionRemoved=false;}}
 await context.close();await browser.close();report.finishedAt=new Date().toISOString();writeFileSync(new URL('../../docs/final-public-push-report.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));if(!report.status.startsWith('PASSED'))process.exitCode=1;
}
