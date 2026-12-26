import {readFileSync,writeFileSync} from 'node:fs';
import {chromium,expect} from '@playwright/test';

const origin='https://krikbuzz-live-arena.vercel.app';
const report={origin,status:'RUNNING',mode:'real Gemini moderation and two public fan browsers',startedAt:new Date().toISOString()};
let browser;const contexts=[];
try{
    const fans=JSON.parse(readFileSync(new URL('../../.vercel/public-test-fans.json',import.meta.url)));report.stage='FAN_LOGIN';
    browser=await chromium.launch();const pages=[];
    for(const [index,fan] of fans.slice(0,2).entries()){
        const context=await browser.newContext({viewport:{width:index?375:1440,height:1000}});contexts.push(context);
        const page=await context.newPage();pages.push(page);await page.goto(origin);
        await page.getByRole('button',{name:'Sign in',exact:true}).click();
        await page.getByLabel('Email',{exact:true}).fill(fan.email);await page.getByLabel('Password',{exact:true}).fill(fan.password);
        await page.locator('.auth-dialog').getByRole('button',{name:'Sign in',exact:true}).click();
        await expect(page.getByRole('button',{name:'Sign out',exact:true})).toBeVisible();
    }
    report.stage='MATCH_SELECTION';const matchId=await pages[0].getByRole('combobox',{name:'Interactive match',exact:true}).inputValue();
    if(!/^\d+$/.test(matchId))throw new Error('ACTIVE_FIXTURE_REQUIRED');report.matchId=matchId;
    await expect(pages[1].getByRole('combobox',{name:'Interactive match',exact:true})).toHaveValue(matchId);
    const frames=[];pages[1].on('websocket',ws=>ws.on('framereceived',frame=>{try{const m=JSON.parse(frame.payload);if(m.type==='chat')frames.push(m);}catch{/* Other protocol frames. */}}));
    // Reload the receiving fan so the observer sees its actual socket handshake.
    await pages[1].reload();await expect(pages[1].getByRole('combobox',{name:'Interactive match',exact:true})).toHaveValue(matchId);
    report.stage='SEND_MESSAGE';const text='nice simulation';
    const sent=pages[0].waitForResponse(r=>r.url().endsWith(`/matches/${matchId}/chat`)&&r.request().method()==='POST');
    await pages[0].getByLabel('Your message',{exact:true}).fill(text);
    await pages[0].getByRole('button',{name:'Send message',exact:true}).click();const response=await sent;
    report.cleanMessageHttp=response.status();if(response.status()!==201)throw new Error('PUBLIC_CLEAN_CHAT_REJECTED');
    const message=(await response.json()).message;report.messageId=message.id;
    for(const page of pages)await expect(page.getByRole('log',{name:'Match chat'})).toContainText(text,{timeout:15000});
    report.twoFansReceived=true;
    await expect(pages[0].getByLabel('Your message',{exact:true})).toHaveValue('');report.draftClearedAfterSuccess=true;
    await expect.poll(()=>frames.some(f=>f.message?.id===message.id),{timeout:10000}).toBe(true);report.realWebSocketFanout=true;
    report.stage='ABUSE_CHECK';const fan=fans[1];const login=await fetch(origin+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:fan.email,password:fan.password}),signal:AbortSignal.timeout(15000)});
    if(!login.ok)throw new Error('FAN_LOGIN_FAILED');const token=(await login.json()).token;
    const abuse='You are a worthless idiot. Get lost, pathetic loser.';
    const blocked=await fetch(origin+`/api/matches/${matchId}/chat`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify({text:abuse}),signal:AbortSignal.timeout(35000)});
    report.abuseHttp=blocked.status;if(blocked.status!==422)throw new Error('ABUSE_NOT_BLOCKED');
    const history=await fetch(origin+`/api/matches/${matchId}/chat`,{signal:AbortSignal.timeout(15000)});const stored=(await history.json()).messages;
    report.cleanPersisted=stored.some(m=>m.id===message.id);report.abuseNotPersisted=!stored.some(m=>m.text===abuse);
    report.mobileNoOverflow=await pages[1].evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
    report.status=report.cleanPersisted&&report.abuseNotPersisted&&report.mobileNoOverflow?'PASSED':'FAILED';if(report.status!=='PASSED')process.exitCode=1;
}catch(error){report.status='FAILED';report.category=/^[A-Z_]+$/.test(error.message)?error.message:error.name;
    let detail=error.message.split('\n')[0];
    for(const fan of JSON.parse(readFileSync(new URL('../../.vercel/public-test-fans.json',import.meta.url))))for(const key of ['email','password'])detail=detail.split(fan[key]).join('[redacted]');
    report.detail=detail.replace(/https?:\/\/\S+/g,'[public URL]').slice(0,200);process.exitCode=1;}
finally{for(const c of contexts)await c.close();await browser?.close();report.finishedAt=new Date().toISOString();writeFileSync(new URL('../../docs/final-public-chat-recovery-report.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));}
