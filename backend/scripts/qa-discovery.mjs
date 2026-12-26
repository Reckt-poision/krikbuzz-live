import {execFileSync} from 'node:child_process';
import {readFileSync,readdirSync,existsSync,mkdirSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {parse} from 'dotenv';
import pg from 'pg';
import pool from '../src/config/db.mjs';
import {databaseOptions} from '../src/config/databaseOptions.mjs';
const root=new URL('../../',import.meta.url),phase=process.argv.includes('--baseline')?'baseline':'final';
const git=args=>execFileSync('git',args,{cwd:fileURLToPath(root),encoding:'utf8',windowsHide:true}).trim();
const config=parse(readFileSync(new URL('../.env',import.meta.url))),tracked=git(['ls-files']).split('\n');
const secretValues=Object.entries(config).filter(([k,v])=>/API_KEY|JWT_SECRET|PASSWORD|REDIS.*URL/.test(k)&&v.length>=12);
const report={phase,startedAt:new Date().toISOString(),branch:git(['branch','--show-current']),commit:git(['rev-parse','HEAD']),origin:git(['remote','get-url','origin']).replace(/\/\/[^/]*@/,'//[REDACTED]@'),node:process.version,
 architecture:{frontend:'React/Vite',api:'Express ESM',database:'PostgreSQL (native local, Neon deployed)',realtime:'ws with durable ordered SQL replay and Redis wakeups',workers:['simulator','outbox publisher','AI and push'],deployment:'Vercel container web service plus persistent daemons'},
 localUrls:['http://localhost:5173','http://localhost:5000/api/health'],publicUrl:'https://krikbuzz-live-arena.vercel.app',
 configurationPresence:Object.fromEntries(['REDIS_TEST_URL','LLM_API_KEY','LLM_MODEL','LLM_INTERACTIVE_MODEL','AI_KEY_ROTATION_CONFIRMED'].map(k=>[k,Boolean(config[k])])),
 envTracked:tracked.includes('backend/.env'),envIgnored:git(['check-ignore','backend/.env'])==='backend/.env',trackedSecretMatches:[],databases:[]};
for(const file of tracked){if(!existsSync(new URL(file,root)))continue;const content=readFileSync(new URL(file,root));for(const [key,value]of secretValues)if(content.includes(Buffer.from(value)))report.trackedSecretMatches.push({file,key});}
async function inspect(db,environment){
 const migrations=(await db.query('SELECT version,checksum FROM schema_migrations ORDER BY version')).rows;
 const valid=migrations.every(r=>{const path=new URL('../migrations/'+r.version,import.meta.url);return existsSync(path)&&createHash('sha256').update(readFileSync(path,'utf8').replace(/\r\n/g,'\n')).digest('hex')===r.checksum;});
 const tables=(await db.query("SELECT COUNT(*)::int AS n FROM information_schema.tables WHERE table_schema=current_schema() AND table_type='BASE TABLE'")).rows[0].n;
 return {environment,connectivity:'PASS',migrationCount:migrations.length,availableMigrations:readdirSync(new URL('../migrations/',import.meta.url)).filter(f=>f.endsWith('.sql')).length,checksumsMatch:valid,tableCount:tables};
}
try{report.databases.push(await inspect(pool,'local read-only'));}catch(e){report.databases.push({environment:'local',connectivity:'FAIL',reason:e.code||e.name});}finally{await pool.end();}
const cloudFile=new URL('../../.vercel/production.env',import.meta.url);
if(existsSync(cloudFile)){const cloud=new pg.Pool({...databaseOptions(parse(readFileSync(cloudFile))),connectionTimeoutMillis:10000,max:1});try{report.databases.push(await inspect(cloud,'Neon production read-only SELECTs'));}catch(e){report.databases.push({environment:'Neon production',connectivity:'BLOCKED',reason:e.code||e.name});}finally{await cloud.end();}}
report.finishedAt=new Date().toISOString();mkdirSync(new URL(`../../docs/qa/${phase}/`,import.meta.url),{recursive:true});writeFileSync(new URL(`../../docs/qa/${phase}/discovery.json`,import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({envTracked:report.envTracked,envIgnored:report.envIgnored,trackedSecretMatches:report.trackedSecretMatches.length,databases:report.databases}));
if(report.envTracked||!report.envIgnored||report.trackedSecretMatches.length)process.exitCode=1;
