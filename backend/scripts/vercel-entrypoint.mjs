import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {materializePrivateConfig} from '../src/config/runtimeFile.mjs';

const roles={api:'server.mjs',simulator:'workers/simulator.mjs',publisher:'workers/publisher.mjs',ai:'workers/ai.mjs'};
const role=process.argv[2];
if(process.env.KRIKBUZZ_VERCEL_CONTAINER!=='1'||!Object.hasOwn(roles,role))throw new Error('Vercel container role required');
const encoded=process.env.KRIKBUZZ_PRIVATE_CONFIG_B64;
delete process.env.KRIKBUZZ_PRIVATE_CONFIG_B64;
if(encoded!==undefined)materializePrivateConfig(encoded,new URL('../.env',import.meta.url));

let child,stopping=false;
const stop=signal=>{stopping=true;child?.kill(signal);};
process.on('SIGTERM',()=>stop('SIGTERM'));process.on('SIGINT',()=>stop('SIGINT'));
// Workers bootstrap before doing work. The API serves its shell/liveness first
// and performs the same serialized bootstrap through its readiness gate.
if(role!=='api'){
const {default:pool}=await import('../src/config/db.mjs');
try{
    const {inTransaction,applyMigrations}=await import('../src/services/migrations.mjs');
    const {seedDemo}=await import('../src/services/seedDemo.mjs');
    await inTransaction(pool,applyMigrations);await inTransaction(pool,seedDemo);
}finally{await pool.end();}
}
if(!stopping){
    child=spawn(process.execPath,[fileURLToPath(new URL(`../src/${roles[role]}`,import.meta.url))],{stdio:'inherit',env:process.env});
    child.on('error',()=>{console.error(JSON.stringify({event:'vercel_role_start_failed',role}));process.exitCode=1;});
    child.on('exit',(code,signal)=>{process.exitCode=code??(signal&&stopping?0:1);});
}
