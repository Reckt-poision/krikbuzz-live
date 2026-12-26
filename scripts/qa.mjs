import {spawn} from 'node:child_process';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname,join} from 'node:path';
import {parse} from 'dotenv';

const root=fileURLToPath(new URL('../',import.meta.url)),npmCli=join(dirname(process.execPath),'node_modules/npm/bin/npm-cli.js');
const args=process.argv.slice(2),option=(key,fallback)=>args.includes(key)?args[args.indexOf(key)+1]:fallback;
const phase=option('--phase','final'),group=option('--group','all');
const only=option('--only',null);
if(!['baseline','final'].includes(phase))throw new Error('Invalid QA phase');
const logs=join(root,'backend/load-results/qa',phase);mkdirSync(logs,{recursive:true});
const evidence=join(root,'docs/qa',phase);mkdirSync(evidence,{recursive:true});
const secrets=Object.entries(parse(readFileSync(join(root,'backend/.env')))).filter(([key,value])=>value&&value.length>=12&&/API_KEY|PASSWORD|SECRET|TOKEN|REDIS_URL|REDIS_TEST_URL|DATABASE_URL|POSTGRES_URL/.test(key)).map(([,value])=>value).sort((a,b)=>b.length-a.length);
const redact=text=>secrets.reduce((s,value)=>s.split(value).join('[REDACTED]'),text);
const jobs={
 checks:[['lint',npmCli,['run','lint']],['contract',npmCli,['--prefix','backend','run','test:contract']],['build',npmCli,['run','build']]],
 unit:[['unit-coverage',null,['--experimental-test-coverage','--test','backend/test/*.test.mjs']]],
 integration:[['integration',npmCli,['--prefix','backend','run','test:integration']]],
 browser:[['browser',npmCli,['--prefix','backend','run','test:browser']]],
 load:[['multi-hub-load',null,['backend/scripts/load-realtime.mjs','--multi-hub']],['real-ai-load',null,['backend/scripts/load-realtime.mjs','--with-ai']]],
 security:[['dependencies-root',npmCli,['audit','--json']],['dependencies-backend',npmCli,['--prefix','backend','audit','--json']],['dependencies-frontend',npmCli,['--prefix','frontend','audit','--json']]],
 extended:[['discovery',null,['backend/scripts/qa-discovery.mjs',...(phase==='baseline'?['--baseline']:[])]],['system',null,['backend/scripts/qa-system.mjs',...(phase==='baseline'?['--baseline']:[])]],['moderation',null,['backend/scripts/qa-system.mjs','--moderation',...(phase==='baseline'?['--baseline']:[])]],['ai-evaluation',null,['backend/scripts/qa-ai.mjs',...(phase==='baseline'?['--baseline']:[])]],['bonus',null,['backend/scripts/qa-bonus.mjs',...(phase==='baseline'?['--baseline']:[])]]],
 public:[['public-read-only',null,['backend/scripts/qa-public.mjs',...(phase==='baseline'?['--baseline']:[])]],['public-ai',null,['backend/scripts/qa-public-ai.mjs']],['lighthouse',null,['backend/scripts/qa-lighthouse.mjs',...(phase==='baseline'?['--baseline']:[])]]],
 report:[['reports',null,['scripts/qa-report.mjs']]]
};
if(!Object.hasOwn(jobs,group)&&group!=='all')throw new Error('Invalid QA group');
const results=[];
for(const name of (group==='all'?Object.keys(jobs):[group])){
 for(const [id,program,argv] of jobs[name]){
  if(only&&id!==only)continue;
  const startedAt=new Date().toISOString(),start=performance.now();let output='';
  const invocation=program?[program,...argv]:argv;
  const exitCode=await new Promise(resolve=>{
   const child=spawn(process.execPath,invocation,{cwd:root,windowsHide:true,env:{...process.env,NO_COLOR:'1',QA_PHASE:phase},stdio:['ignore','pipe','pipe']});
   for(const stream of [child.stdout,child.stderr])stream.on('data',chunk=>{output+=chunk.toString();});
   child.on('error',()=>resolve(-1));child.on('exit',code=>resolve(code??-1));
  });
  const count=label=>Number(output.match(new RegExp(`(?:#|ℹ) ${label}\\s+(\\d+)`))?.[1]||0);
  const row={id,group:name,status:exitCode===0?'PASS':'FAIL',exitCode,startedAt,durationMs:Math.round(performance.now()-start),
   tests:count('tests'),passed:count('pass'),failed:count('fail'),skipped:count('skipped'),log:`backend/load-results/qa/${phase}/${id}.log`};
  if(name==='browser'){row.passed=Number(output.match(/(\d+) passed/)?.[1]||0);row.failed=Number(output.match(/(\d+) failed/)?.[1]||0);row.skipped=Number(output.match(/(\d+) skipped/)?.[1]||0);row.tests=row.passed+row.failed+row.skipped;}
  if(id==='contract'){row.passed=Number(output.match(/Tests\s+(\d+) passed/)?.[1]||0);row.tests=row.passed;}
  if(name==='security')try{const audit=JSON.parse(output.slice(output.indexOf('{')));row.vulnerabilities=audit.metadata?.vulnerabilities;}catch{/* Preserve the redacted command output. */}
  if(name==='load'){const file=id==='multi-hub-load'?'multi-hub-load.json':'real-ai-load.json',source=id==='multi-hub-load'?'load-multi-hub.json':'load-ai.json';if(existsSync(join(root,'backend/load-results',source))){const report=JSON.parse(readFileSync(join(root,'backend/load-results',source)));writeFileSync(join(evidence,file),JSON.stringify(report,null,2)+'\n');}}
  writeFileSync(join(logs,id+'.log'),redact(output));results.push(row);
  writeFileSync(join(evidence,group+(only?'-'+only:'')+'-commands.json'),JSON.stringify({phase,group,results},null,2)+'\n');
  console.log(JSON.stringify(row));
 }
}
if(results.some(r=>r.status==='FAIL'))process.exitCode=1;
