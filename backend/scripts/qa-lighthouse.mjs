import {spawn} from 'node:child_process';
import {dirname,join} from 'node:path';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {chromium} from '@playwright/test';
const phase=process.argv.includes('--baseline')?'baseline':'final',root=fileURLToPath(new URL('../../',import.meta.url));
const log=join(root,`backend/load-results/qa/${phase}/lighthouse.json`);mkdirSync(dirname(log),{recursive:true});
const npmCli=join(dirname(process.execPath),'node_modules/npm/bin/npm-cli.js');
const exit=await new Promise(resolve=>{const child=spawn(process.execPath,[npmCli,'exec','--offline','--package=lighthouse','--','lighthouse','https://krikbuzz-live-arena.vercel.app','--quiet','--chrome-flags=--headless --no-sandbox','--output=json','--output-path='+log,'--only-categories=performance,accessibility,best-practices,seo'],{cwd:root,windowsHide:true,stdio:'ignore',env:{...process.env,CHROME_PATH:chromium.executablePath()}});child.on('error',()=>resolve(-1));child.on('exit',resolve);});
let summary={status:'BLOCKED',reason:'LIGHTHOUSE_TOOL_OR_BROWSER_UNAVAILABLE'};
if(exit===0){const r=JSON.parse(readFileSync(log));summary={status:'PASS',version:r.lighthouseVersion,url:r.finalDisplayedUrl,fetchedAt:r.fetchTime,categories:Object.fromEntries(Object.entries(r.categories).map(([k,v])=>[k,v.score])),failedAudits:Object.entries(r.audits).filter(([,v])=>v.score!==null&&v.score<1).map(([id,v])=>({id,score:v.score,title:v.title}))};}
mkdirSync(new URL(`../../docs/qa/${phase}/`,import.meta.url),{recursive:true});writeFileSync(new URL(`../../docs/qa/${phase}/lighthouse-summary.json`,import.meta.url),JSON.stringify(summary,null,2)+'\n');console.log(JSON.stringify(summary));if(exit!==0)process.exitCode=1;
