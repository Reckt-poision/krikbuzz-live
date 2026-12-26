import {readFileSync,writeFileSync,existsSync,chmodSync,lstatSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../',import.meta.url));let stage='verify-project';
try{
    const linked=JSON.parse(readFileSync(new URL('../../.vercel/project.json',import.meta.url),'utf8'));
    if(!['krikbuzz-live','krikbuzz-live-arena'].includes(linked.projectName)||!linked.projectId||!linked.orgId)throw new Error();
    const path=new URL('../../.vercel/runtime-secrets.json',import.meta.url);
    // Keep the same signing secret on repeat runs; never rotate a live token
    // secret implicitly. This ignored file belongs only to this linked project.
    if(existsSync(path)&&lstatSync(path).isSymbolicLink())throw new Error();
    if(!existsSync(path)){
        const command=`npm exec --offline --package=vercel -- vercel api /v9/projects/${linked.projectId}/env`;
        const result=process.platform==='win32'?spawnSync('cmd.exe',['/d','/s','/c',command],{cwd:root,encoding:'utf8',windowsHide:true}):spawnSync('sh',['-c',command],{cwd:root,encoding:'utf8'});
        if(result.status!==0)throw new Error();const envs=JSON.parse(result.stdout).envs;
        if(!Array.isArray(envs)||envs.some(entry=>entry.key==='JWT_SECRET'))throw new Error();
    }
    const saved=existsSync(path)?JSON.parse(readFileSync(path,'utf8')):{projectId:linked.projectId,jwtSecret:randomBytes(48).toString('base64url')};
    if(saved.projectId!==linked.projectId||!/^[A-Za-z0-9_-]{64}$/.test(saved.jwtSecret))throw new Error();
    writeFileSync(path,JSON.stringify(saved),{mode:0o600});chmodSync(path,0o600);
    const publicOrigin=saved.publicOrigin||(linked.projectName==='krikbuzz-live-arena'?'https://krikbuzz-live-arena.vercel.app':'https://krikbuzz-live-plum.vercel.app');
    const origin=new URL(publicOrigin);if(origin.protocol!=='https:'||origin.origin!==publicOrigin||origin.username||origin.password)throw new Error();
    const settings={JWT_SECRET:saved.jwtSecret,JWT_ISSUER:'krikbuzz-live',JWT_TTL_MINUTES:'60',ALLOWED_ORIGINS:publicOrigin,SIMULATOR_INTERVAL_MS:'2000',REDIS_KEY_PREFIX:'krikbuzz-live:production:match:'};
    for(const [name,value] of Object.entries(settings)){
        stage=`upload-${name}`;
        const command=`npm exec --offline --package=vercel -- vercel env add ${name} --environment production --sensitive --force --yes`;
        const result=process.platform==='win32'?spawnSync('cmd.exe',['/d','/s','/c',command],{cwd:root,input:value,encoding:'utf8',windowsHide:true}):spawnSync('sh',['-c',command],{cwd:root,input:value,encoding:'utf8'});
        if(result.error||result.status!==0)throw new Error();
    }
    console.log(JSON.stringify({status:'RUNTIME_CONFIGURED',variables:Object.keys(settings).length,valuesRedacted:true}));
}catch{console.error(JSON.stringify({status:'RUNTIME_CONFIGURATION_BLOCKED',stage,valuesRedacted:true}));process.exitCode=1;}
