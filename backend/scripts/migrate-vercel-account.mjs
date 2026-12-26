import {readFileSync,writeFileSync,copyFileSync,existsSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {dirname,join} from 'node:path';
import {parse} from 'dotenv';
import {privateConfigKeys} from '../src/config/runtimeFile.mjs';
import {databaseOptions} from '../src/config/databaseOptions.mjs';

// Preserve database and signing identity while configuring the owner-requested
// replacement project. Credentials travel through stdin, never CLI arguments.
let stage='validate-target';
try{
    const linked=JSON.parse(readFileSync('.vercel/project.json','utf8'));
    const source=JSON.parse(readFileSync('.vercel/migration-source-project.json','utf8'));
    if(linked.projectName!=='krikbuzz-live-arena'||source.projectName!=='krikbuzz-live'||linked.orgId===source.orgId)throw new Error();
    const npmCli=join(dirname(process.execPath),'node_modules/npm/bin/npm-cli.js');
    function cli(args,input){const r=spawnSync(process.execPath,[npmCli,'exec','--offline','--package=vercel','--','vercel',...args],{input,encoding:'utf8',windowsHide:true});if(r.status!==0||r.error)throw new Error();return r.stdout;}
    const target=JSON.parse(cli(['api','/v9/projects/'+linked.projectId,'--scope','hacthon1']));
    if(target.id!==linked.projectId||target.name!==linked.projectName||target.accountId!==linked.orgId)throw new Error();
    stage='read-private-settings';
    const cloud=parse(readFileSync('.vercel/migration-source.env'));
    const local=parse(readFileSync('backend/.env'));
    const signing=JSON.parse(readFileSync('.vercel/runtime-secrets.json','utf8'));
    if(![source.projectId,linked.projectId].includes(signing.projectId)||!signing.jwtSecret||signing.jwtSecret==='[SENSITIVE]')throw new Error();
    if(local.AI_KEY_ROTATION_CONFIRMED!=='true'||!local.LLM_API_KEY||!local.LLM_MODEL)throw new Error();
    const direct=cloud.DATABASE_URL_UNPOOLED||cloud.POSTGRES_URL_NON_POOLING;
    if(!direct||direct==='[SENSITIVE]')throw new Error();
    databaseOptions({DATABASE_URL_UNPOOLED:direct});
    const redis=new URL(local.REDIS_URL);if(redis.protocol!=='rediss:'||!redis.password)throw new Error();
    const privateValues=Object.fromEntries(privateConfigKeys.filter(key=>local[key]).map(key=>[key,local[key]]));
    const settings={DATABASE_URL_UNPOOLED:direct,JWT_SECRET:signing.jwtSecret,JWT_ISSUER:'krikbuzz-live',JWT_TTL_MINUTES:'60',
        PORT:'5000',ALLOWED_ORIGINS:'https://krikbuzz-live-arena.vercel.app',SIMULATOR_INTERVAL_MS:'2000',
        REDIS_KEY_PREFIX:'krikbuzz-live:production:match:',REDIS_URL:local.REDIS_URL,
        KRIKBUZZ_PRIVATE_CONFIG_B64:Buffer.from(JSON.stringify(privateValues)).toString('base64')};
    for(const [key,value] of Object.entries(settings)){
        stage='upload-'+key;
        cli(['env','add',key,'--environment','production','--sensitive','--force','--yes','--scope','hacthon1'],value);
    }
    if(signing.projectId===source.projectId&&!existsSync('.vercel/migration-source-runtime-secrets.json'))copyFileSync('.vercel/runtime-secrets.json','.vercel/migration-source-runtime-secrets.json');
    writeFileSync('.vercel/runtime-secrets.json',JSON.stringify({...signing,projectId:linked.projectId,publicOrigin:settings.ALLOWED_ORIGINS}),{mode:0o600});
    console.log(JSON.stringify({status:'REPLACEMENT_CONFIGURED',project:linked.projectName,variables:Object.keys(settings).length,databasePreserved:true,signingSecretPreserved:true,valuesRedacted:true}));
}catch{
    console.error(JSON.stringify({status:'REPLACEMENT_CONFIGURATION_BLOCKED',stage,valuesRedacted:true}));process.exitCode=1;
}
