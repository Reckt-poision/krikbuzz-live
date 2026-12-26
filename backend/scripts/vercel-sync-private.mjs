import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {parse} from 'dotenv';

const root=fileURLToPath(new URL('../../',import.meta.url));
let stage='verify-project';
try{
    const linked=JSON.parse(readFileSync(new URL('../../.vercel/project.json',import.meta.url),'utf8'));
    if(!['krikbuzz-live','krikbuzz-live-arena'].includes(linked.projectName)||!linked.projectId||!linked.orgId)throw new Error();
    stage='read-ignored-config';
    const values=parse(readFileSync(new URL('../.env',import.meta.url)));
    if(values.AI_KEY_ROTATION_CONFIRMED!=='true'||!values.LLM_API_KEY||!values.LLM_MODEL||!values.REDIS_URL)throw new Error();
    const redis=new URL(values.REDIS_URL);
    if(redis.protocol!=='rediss:'||!redis.hostname||!redis.password)throw new Error();
    const privateValues={AI_KEY_ROTATION_CONFIRMED:'true',LLM_API_KEY:values.LLM_API_KEY,LLM_MODEL:values.LLM_MODEL};
    if(values.LLM_INTERACTIVE_MODEL)privateValues.LLM_INTERACTIVE_MODEL=values.LLM_INTERACTIVE_MODEL;
    if(values.REDIS_TEST_URL)privateValues.REDIS_TEST_URL=values.REDIS_TEST_URL;
    for(const key of ['VAPID_PUBLIC_KEY','VAPID_PRIVATE_KEY','VAPID_SUBJECT'])if(values[key])privateValues[key]=values[key];
    const entries=[['KRIKBUZZ_PRIVATE_CONFIG_B64',Buffer.from(JSON.stringify(privateValues)).toString('base64')],['REDIS_URL',values.REDIS_URL]];
    for(const [name,value] of entries){
        stage=`upload-${name}`;
        const args=['--yes','vercel@69.10.0','env','add',name,'--environment','production','--sensitive','--force','--yes'];
        const result=process.platform==='win32'
            ?spawnSync('cmd.exe',['/d','/s','/c',`npx ${args.join(' ')}`],{cwd:root,input:value,encoding:'utf8',windowsHide:true})
            :spawnSync('npx',args,{cwd:root,input:value,encoding:'utf8'});
        if(result.error||result.status!==0)throw new Error();
    }
    console.log(JSON.stringify({status:'PRIVATE_CONFIG_SYNCED',project:linked.projectName,variables:entries.length,valuesRedacted:true}));
}catch{
    console.error(JSON.stringify({status:'PRIVATE_CONFIG_SYNC_BLOCKED',stage,detail:'Verify Vercel login, the linked krikbuzz-live project and ignored backend/.env. No values were logged.'}));process.exitCode=1;
}
