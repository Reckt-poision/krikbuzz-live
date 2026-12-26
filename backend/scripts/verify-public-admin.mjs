import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {chromium,expect} from '@playwright/test';

const origin='https://krikbuzz-live-plum.vercel.app';
const report={origin,status:'RUNNING',mode:'real public administrator browser and committed delivery',credentialsRedacted:true};
const browser=await chromium.launch();
const context=await browser.newContext({viewport:{width:1440,height:1000}});
try{
    const saved=JSON.parse(readFileSync(new URL('../../.vercel/admin-access.json',import.meta.url),'utf8'));
    const page=await context.newPage();let runtimeErrors=0;
    page.on('pageerror',()=>{runtimeErrors++;});
    await page.goto(origin+'/admin');
    await page.getByRole('button',{name:'Sign in',exact:true}).click();
    await page.getByLabel('Email',{exact:true}).fill(saved.email);
    await page.getByLabel('Password',{exact:true}).fill(saved.password);
    await page.locator('.auth-dialog').getByRole('button',{name:'Sign in',exact:true}).click();
    await expect(page.getByRole('heading',{name:'Administrator dashboard',exact:true})).toBeVisible();
    await expect(page.getByRole('navigation',{name:'Administrator sections'})).toBeVisible();
    const button=page.getByRole('button',{name:'Request controlled delivery',exact:true});
    await expect(button).toBeEnabled({timeout:15000});
    const responsePromise=page.waitForResponse(response=>response.url()===origin+'/api/admin/demo/delivery'&&response.request().method()==='POST');
    await button.click();const response=await responsePromise;
    if(response.status()!==202)throw new Error('PUBLIC_DELIVERY_NOT_ACCEPTED');
    const queued=await response.json();
    if(!Number.isSafeInteger(queued.targetSeq))throw new Error('PUBLIC_DELIVERY_ACK_INVALID');
    report.acknowledgedSeq=queued.targetSeq;
    report.matchId=queued.matchId;
    await expect(page.getByRole('status').filter({hasText:`Delivery #${queued.targetSeq} committed.`})).toBeVisible({timeout:15000});
    report.confirmedInDashboard=true;
    const stored=await page.request.get(`${origin}/api/matches/${queued.matchId||'demo'}/balls?since=${queued.targetSeq-1}&limit=200`);
    report.persistedBall=stored.ok()&&(await stored.json()).balls.some(ball=>ball.seq===queued.targetSeq);
    report.mobileWidths=[];
    for(const width of [320,375,390,430,768,1024,1440]){
        await page.setViewportSize({width,height:1000});
        if(!await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))throw new Error('PUBLIC_ADMIN_OVERFLOW');
        report.mobileWidths.push(width);
    }
    await page.screenshot({path:fileURLToPath(new URL('../load-results/final-public-admin-refined-desktop.png',import.meta.url)),fullPage:true});
    await page.setViewportSize({width:375,height:812});
    await page.screenshot({path:fileURLToPath(new URL('../load-results/final-public-admin-refined-mobile.png',import.meta.url)),fullPage:true});
    report.sections=[];
    for(const section of ['Teams & players','Fixtures','Moderation','Activity log']){
        await page.getByRole('button',{name:section,exact:true}).click();
        await expect(page.locator('.admin-management .admin-card').first()).toBeVisible();
        if(section==='Teams & players'){
            await expect(page.getByRole('group',{name:'Create team',exact:true})).toBeVisible();
            await expect(page.getByRole('button',{name:'Add player',exact:true})).toBeVisible();
            await page.getByRole('searchbox',{name:'Search teams'}).fill('Delhi');
            await expect(page.locator('.admin-roster').first()).toContainText('Delhi');
        }
        if(section==='Fixtures'){
            await expect(page.getByRole('button',{name:'Save settings',exact:true})).toBeVisible();
            await expect(page.getByRole('button',{name:'Create fixture',exact:true})).toBeVisible();
            await page.getByRole('searchbox',{name:'Search fixtures'}).fill('NO_SUCH_FIXTURE_ACCEPTANCE');
            await expect(page.locator('.admin-fixture-list>li')).toHaveCount(0);
            await page.getByRole('searchbox',{name:'Search fixtures'}).fill('');
            await expect(page.locator('.admin-fixture-list>li').first()).toBeVisible();
            await page.getByRole('button',{name:/^View innings for fixture/}).first().click();
            const details=page.getByRole('region',{name:'Selected fixture innings'});
            await expect(details).toBeVisible();
            await details.getByRole('button',{name:/^Innings \d/}).first().click();
            await expect(details.getByRole('table',{name:'Player figures'})).toBeVisible();report.fixtureInspection=true;
        }
        if(section==='Activity log'){
            const downloaded=page.waitForEvent('download');
            await page.getByRole('button',{name:'Export activity CSV',exact:true}).click();
            const download=await downloaded;report.auditExport=download.suggestedFilename()==='krikbuzz-admin-activity.csv';
        }
        for(const width of [320,375,768,1440]){
            await page.setViewportSize({width,height:1000});
            if(!await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))throw new Error('PUBLIC_MANAGEMENT_OVERFLOW');
        }
        report.sections.push(section);
    }
    report.darkTheme=await page.locator('.admin-card').first().evaluate(element=>getComputedStyle(element).backgroundColor==='rgb(18, 31, 48)');
    for(const name of ['Teams & players','Fixtures','Moderation','Activity log']){
        await page.getByRole('button',{name,exact:true}).click();
        await expect(page.locator('.admin-management .admin-card')).toBeVisible();
    }
    report.managementTabsVisible=true;report.runtimeErrors=runtimeErrors;
    report.status=report.persistedBall&&report.confirmedInDashboard&&report.fixtureInspection&&report.auditExport&&report.darkTheme&&runtimeErrors===0?'PASSED':'FAILED';
    if(report.status!=='PASSED')process.exitCode=1;
}catch(error){report.status='FAILED';report.category=/^[A-Z0-9_]+$/.test(error.message)?error.message:error.name;process.exitCode=1;}
finally{
    await context.close();await browser.close();report.finishedAt=new Date().toISOString();
    writeFileSync(new URL('../../docs/final-public-admin-delivery-report.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
    console.log(JSON.stringify(report));
}
