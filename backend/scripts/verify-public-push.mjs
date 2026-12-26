import {readFileSync,writeFileSync} from 'node:fs';
import {chromium,expect} from '@playwright/test';
import {setTimeout as delay} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import pg from 'pg';
import {parse} from 'dotenv';
import {databaseOptions} from '../src/config/databaseOptions.mjs';
const origin='https://krikbuzz-live-arena.vercel.app',fan=JSON.parse(readFileSync(new URL('../../.vercel/public-test-fans.json',import.meta.url)))[0];
const report={origin,mode:'actual persistent Chrome PushManager/provider attempt; not phone acceptance',status:'RUNNING'},context=await chromium.launchPersistentContext(fileURLToPath(new URL('../../.vercel/push-browser-profile',import.meta.url)),{channel:'chrome',headless:true,permissions:['notifications'],ignoreDefaultArgs:['--disable-background-networking']});let device,token,worker,db;
try{
 const page=await context.newPage();await page.goto(origin);await page.waitForFunction(()=>navigator.serviceWorker.controller);
 await page.getByRole('button',{name:'Sign in',exact:true}).click();await page.getByLabel('Email',{exact:true}).fill(fan.email);await page.getByLabel('Password',{exact:true}).fill(fan.password);
 const signed=page.waitForResponse(r=>r.url().endsWith('/api/auth/login')&&r.status()===200);await page.locator('.auth-dialog').getByRole('button',{name:'Sign in',exact:true}).click();token=(await (await signed).json()).token;
 const freshDeadline=Date.now()+180000;let selected,lastProgress=0;
 while(Date.now()<freshDeadline){
  const matches=await page.request.get(origin+'/api/matches').then(r=>r.json());
  selected=matches.find(match=>match.status==='live'&&match.id!=='demo'&&Number(match.last_seq)<=12);
  if(selected)break;
  if(Date.now()-lastProgress>30000){lastProgress=Date.now();console.log(JSON.stringify({stage:'WAITING_FOR_FRESH_LIVE_FIXTURE'}));}
  await delay(2000);
 }
 if(!selected)throw new Error('Fresh live fixture unavailable');
 await expect(page.getByRole('combobox',{name:'Interactive match',exact:true})).toHaveValue(String(selected.id),{timeout:15000});
 report.selectedMatchId=selected.id;
 await page.evaluate(()=>localStorage.removeItem('krikbuzz-push-device'));
 const region=page.getByRole('region',{name:'Wicket notifications',exact:true});const enable=region.getByRole('button',{name:/Enable wicket notifications|Sync this subscription/});await expect(enable).toBeEnabled();await enable.click();
 for(let i=0;i<25;i++){
  device=await page.evaluate(()=>{try{return JSON.parse(localStorage.getItem('krikbuzz-push-device'));}catch{return null;}});if(device)break;
  const error=await region.getByRole('alert').count()?await region.getByRole('alert').textContent():'';if(error?.trim()){report.safeBrowserError=error.replace(/https?:\/\/\S+/g,'[push URL]').replace(/[A-Za-z0-9_=-]{40,}/g,'[redacted]').slice(0,250);report.browserError=error.includes('push service')?'PUSH_SERVICE_UNAVAILABLE':error.toLowerCase().includes('permission')?'PERMISSION_DENIED':'SUBSCRIBE_FAILED';break;}await delay(1000);
 }
 if(!device){report.status='BLOCKED';report.category=report.browserError||'BROWSER_PUSH_SUBSCRIBE_TIMEOUT';}
 else{
  worker=context.serviceWorkers()[0];
  db=new pg.Pool({...databaseOptions(parse(readFileSync(new URL('../../.vercel/production.env',import.meta.url)))),max:1,connectionTimeoutMillis:10000});
  const owned=(await db.query('SELECT after_seq,match_id FROM push_subscriptions WHERE id=$1',[device.id])).rows[0];if(!owned)throw new Error('Subscription not stored');report.subscriptionPersisted=true;report.optInSeq=Number(owned.after_seq);
  console.log(JSON.stringify({stage:'BROWSER_PUSH_CONNECTED',matchId:owned.match_id}));
  await page.close();report.pageClosed=true;report.backgroundSeq=Number((await fetch(origin+`/api/matches/${device.matchId||'demo'}`).then(r=>r.json())).match.last_seq);
  await worker.evaluate(async()=>{for(const notification of await self.registration.getNotifications())notification.close();});
  for(let i=0;i<150;i++){
   const count=await worker.evaluate(async({afterSeq,matchId})=> (await self.registration.getNotifications()).filter(n=>n.title==='Wicket! Krikbuzz Live'&&n.tag.startsWith(`wicket-${matchId}-`)&&Number(n.tag.split('-').at(-1))>afterSeq).length,{afterSeq:report.backgroundSeq,matchId:owned.match_id});if(count){report.actualProviderNotification=true;break;}
   const processed=await worker.evaluate(async({afterSeq,matchId})=>{
    if(!(await indexedDB.databases()).some(info=>info.name==='krikbuzz-push-receipts'))return 0;
    const database=await new Promise((resolve,reject)=>{const request=indexedDB.open('krikbuzz-push-receipts');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
    try{if(!database.objectStoreNames.contains('events'))return 0;return await new Promise((resolve,reject)=>{const tx=database.transaction('events','readonly');let n=0;const request=tx.objectStore('events').openCursor();request.onsuccess=()=>{const cursor=request.result;if(cursor){if(String(cursor.key).startsWith(`wicket-${matchId}-`)&&Number(String(cursor.key).split('-').at(-1))>afterSeq)n++;cursor.continue();}};tx.oncomplete=()=>resolve(n);tx.onerror=()=>reject(tx.error);});}finally{database.close();}
   },{afterSeq:report.backgroundSeq,matchId:owned.match_id});
   if(processed){report.actualProviderPushReceived=true;break;}
   if(i%5===0){report.committedWickets=Number((await db.query("SELECT COUNT(*)::int AS n FROM balls WHERE seq>$1 AND match_id=$2 AND payload->>'wicket'='true'",[report.backgroundSeq,owned.match_id])).rows[0].n);report.deliveryStates=(await db.query('SELECT status,attempts FROM push_deliveries WHERE subscription_id=$1',[device.id])).rows;if(i%30===0)console.log(JSON.stringify({stage:'WAITING_FOR_COMMITTED_WICKET_PUSH',committedWickets:report.committedWickets,deliveryStates:report.deliveryStates}));}
   await delay(1000);
  }
  report.committedWickets=Number((await db.query("SELECT COUNT(*)::int AS n FROM balls WHERE seq>$1 AND match_id=$2 AND payload->>'wicket'='true'",[report.backgroundSeq,owned.match_id])).rows[0].n);
  report.deliveryStates=(await db.query('SELECT status,attempts FROM push_deliveries WHERE subscription_id=$1',[device.id])).rows;
  report.notificationEnumerationConfirmed=Boolean(report.actualProviderNotification);
  report.status=report.actualProviderNotification?'PASSED_CHROME_PHONE_PENDING':report.actualProviderPushReceived?'PASSED_PROVIDER_TO_WORKER_PHONE_PENDING':'BLOCKED';if(!report.actualProviderNotification&&!report.actualProviderPushReceived)report.category='NO_BACKGROUND_NOTIFICATION_WITHIN_DEADLINE';
 }
}catch(error){report.status='BLOCKED';report.category=error.name;}
finally{
 if(device&&token){try{await worker?.evaluate(async()=>{const sub=await self.registration.pushManager.getSubscription();await sub?.unsubscribe();});const r=await fetch(origin+`/api/matches/${device.matchId||'demo'}/push/subscriptions/${device.id}`,{method:'DELETE',headers:{Authorization:`Bearer ${token}`}});report.testSubscriptionRemoved=r.status===204;}catch{report.testSubscriptionRemoved=false;}}
 await db?.end();await context.close();report.finishedAt=new Date().toISOString();writeFileSync(new URL('../../docs/final-public-push-report.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));if(!report.status.startsWith('PASSED'))process.exitCode=1;
}
