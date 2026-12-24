import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createServer} from 'node:net';
import {readFileSync} from 'node:fs';
import {parse} from 'dotenv';
const root=new URL('../',import.meta.url),children=[];
let stopping=false;
function stop(){if(stopping)return;stopping=true;for(const child of children)child.kill('SIGTERM');}
process.on('SIGINT',stop);process.on('SIGTERM',stop);
for(const port of [5000,5173]){
    await new Promise((resolve,reject)=>{const probe=createServer();probe.once('error',()=>reject(new Error(`Port ${port} is occupied. Stop the existing project terminal before running npm run dev.`)));probe.listen(port,()=>probe.close(resolve));});
}
const programs=[['api','backend/src/server.mjs'],['simulator','backend/src/workers/simulator.mjs'],['publisher','backend/src/workers/publisher.mjs'],['web',fileURLToPath(new URL('../frontend/node_modules/vite/bin/vite.js',import.meta.url))]];
if(process.argv.includes('--with-ai')){
    if(parse(readFileSync(new URL('../backend/.env',import.meta.url))).AI_KEY_ROTATION_CONFIRMED!=='true')throw new Error('Confirm owner key rotation with AI_KEY_ROTATION_CONFIRMED=true in ignored backend/.env before enabling AI');
    programs.push(['ai','backend/src/workers/ai.mjs']);
}else console.log('AI worker is paused pending owner-confirmed key rotation. Live scoring remains independent.');
for(const [name,path] of programs){
    const args=[path,...(name==='web'?['--host','127.0.0.1','--port','5173','--strictPort']:[])];
    const child=spawn(process.execPath,args,{cwd:fileURLToPath(name==='web'?new URL('../frontend/',import.meta.url):root),stdio:'inherit',windowsHide:true});children.push(child);
    child.on('error',()=>{console.error(`${name} could not start`);process.exitCode=1;stop();});
    child.on('exit',code=>{if(!stopping){console.error(`${name} exited (${code}); stopping the stack`);process.exitCode=1;stop();}});
}
