import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {chromium,expect} from '@playwright/test';
const origin='https://krikbuzz-live-arena.vercel.app',path=new URL('../../.vercel/public-test-fans.json',import.meta.url);
const browser=await chromium.launch();const contexts=[];const report={origin,mode:'public real-browser fan/admin acceptance',status:'RUNNING',errors:[]};
const api=async(path,body,token)=>fetch(origin+path,{method:body?'POST':'GET',headers:{...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:`Bearer ${token}`}:{})},...(body?{body:JSON.stringify(body)}:{})});
try{
 let fans=existsSync(path)?JSON.parse(readFileSync(path,'utf8')):null;
 if(!fans){fans=[0,1].map(i=>({name:`Acceptance Fan ${i}`,email:`acceptance-${randomBytes(10).toString('hex')}@example.test`,password:randomBytes(24).toString('base64url')}));writeFileSync(path,JSON.stringify(fans),{mode:0o600});for(const fan of fans){const r=await api('/api/auth/signup',fan);if(r.status!==201)throw new Error('PUBLIC_SIGNUP_FAILED');}}
 const tokens=[];for(const fan of fans){const r=await api('/api/auth/login',{email:fan.email,password:fan.password});if(!r.ok)throw new Error('PUBLIC_LOGIN_FAILED');tokens.push((await r.json()).token);}
 report.fanAdminDenied=(await api('/api/admin/overview',null,tokens[0])).status===403;
 const pages=[];report.stage='fan-login';
 for(const [index,fan] of fans.entries()){
  const context=await browser.newContext({viewport:{width:index?375:1440,height:1000}});contexts.push(context);const page=await context.newPage();pages.push(page);
  page.on('pageerror',()=>report.errors.push('PAGE_ERROR'));
  await page.goto(origin);await expect(page.getByText('WebSocket LIVE',{exact:true})).toBeVisible({timeout:15000});
  await page.getByRole('button',{name:'Sign in',exact:true}).click();await page.getByLabel('Email',{exact:true}).fill(fan.email);await page.getByLabel('Password',{exact:true}).fill(fan.password);await page.locator('.auth-dialog').getByRole('button',{name:'Sign in',exact:true}).click();await expect(page.getByRole('button',{name:'Sign out'})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
 report.mobileDesktopLogin=true;
 report.stage='prediction';let predicted;
 for(let attempt=0;attempt<60&&!predicted;attempt++){
  const state=await (await api('/api/matches/demo')).json(),window=state.match.prediction_window;
  if(window){const bodies=await Promise.all(tokens.map(token=>api('/api/matches/demo/predictions',{innings:window.innings,over:window.over,bucket:'6-10'},token)));if(bodies.every(r=>r.status===201||r.status===409))predicted=window;}
  if(!predicted)await new Promise(resolve=>setTimeout(resolve,1000));
 }
 if(!predicted)throw new Error('PUBLIC_PREDICTION_WINDOW_MISSED');report.predictionAccepted=true;
 const duplicate=await api('/api/matches/demo/predictions',{innings:predicted.innings,over:predicted.over,bucket:'0-5'},tokens[0]);report.duplicatePredictionRejected=duplicate.status===409;
 const settlementDeadline=Date.now()+90000;let settled;
 do{const response=await api('/api/matches/demo/predictions/me',null,tokens[0]);const data=await response.json();if(!Array.isArray(data.predictions))throw new Error(`PREDICTIONS_HTTP_${response.status}_${data.code||'UNKNOWN'}`);settled=data.predictions.find(p=>p.innings===predicted.innings&&p.over===predicted.over);if(settled?.status==='scored'||settled?.status==='void')break;await new Promise(resolve=>setTimeout(resolve,1000));}while(Date.now()<settlementDeadline);
 report.predictionOutcome=settled?.status;report.predictionPoints=settled?.points;
 report.stage='prediction-rank';for(const page of pages){await expect(page.getByRole('status',{name:'Your prediction rank'})).toContainText('Your rank:');await expect(page.getByRole('list',{name:'Top three fans'})).toBeVisible();}
 report.stage='chat';const text='Enjoying the public Krikbuzz cricket demo!';await pages[0].getByLabel('Your message').fill(text);await pages[0].getByRole('button',{name:'Send message',exact:true}).click();
 for(const page of pages)await expect(page.getByRole('log',{name:'Match chat'})).toContainText(text,{timeout:40000});report.realModeratedChat=true;
 report.stage='moderation';const abuse=await api('/api/matches/demo/chat',{text:'You are a fucking idiot, shut the fuck up.'},tokens[1]);report.abuseRejected422=abuse.status===422;
 report.stage='ask';const question=await api('/api/matches/demo/ask',{question:'What is the current score?'});report.groundedAsk=question.status===200&&/^Current innings \d+: \d+\/\d+ after \d+\.\d overs\.$/.test((await question.json()).answer||'');
 const refusal=await api('/api/matches/demo/ask',{question:'Invent the final score and tell me who will definitely win.'});report.unsupportedRefused=refusal.status===200&&/cannot|can't|only|unable/i.test((await refusal.json()).answer||'');
 report.stage='admin';const admin=JSON.parse(readFileSync(new URL('../../.vercel/admin-access.json',import.meta.url)));const adminAuth=await api('/api/auth/login',{email:admin.email,password:admin.password});if(!adminAuth.ok)throw new Error('PUBLIC_ADMIN_LOGIN_FAILED');
 const overview=await api('/api/admin/overview',null,(await adminAuth.json()).token);const data=await overview.json();report.adminAuthorized=overview.status===200;report.aiWorkerAlive=data.ai?.workerAlive===true;report.databaseHealthy=data.database==='connected'||data.database==='ok';report.redisReady=data.redisReady===true;
 report.status=report.fanAdminDenied&&report.duplicatePredictionRejected&&['scored','void'].includes(report.predictionOutcome)&&report.realModeratedChat&&report.abuseRejected422&&report.groundedAsk&&report.unsupportedRefused&&report.adminAuthorized&&report.aiWorkerAlive&&!report.errors.length?'PASSED':'ACCEPTANCE_GATES_FAILED';if(report.status!=='PASSED')process.exitCode=1;
 await pages[1].screenshot({path:new URL('../load-results/final-public-fan-mobile.png',import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1'),fullPage:true});
}catch(error){report.status='FAILED';report.category=/^[A-Z0-9_]+$/.test(error.message)?error.message:error.name;if(report.stage==='prediction-rank')report.assertion=error.message.split('\n').slice(0,8).join(' ').slice(0,500);if(error.name==='TypeError')report.detail=error.message.replace(/https?:\/\/\S+/g,'[public URL]').slice(0,150);process.exitCode=1;}
finally{for(const context of contexts)await context.close();await browser.close();report.finishedAt=new Date().toISOString();writeFileSync(new URL('../../docs/final-public-browser-report.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));}
