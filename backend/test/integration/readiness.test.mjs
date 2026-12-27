import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {createServer,connect} from 'node:net';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,writeFile,unlink,rmdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import pool from '../../src/config/db.mjs';
import pg from 'pg';

test.after(()=>pool.end());
test('hosted API serves its shell during a database connection outage and recovers bootstrap without restart',{timeout:20000},async t=>{
    const schema=`readiness_test_${randomBytes(10).toString('hex')}`;await pool.query(`CREATE SCHEMA ${schema}`);
    const db=new pg.Pool({host:process.env.DB_HOST,port:Number(process.env.DB_PORT)||5432,database:process.env.DB_NAME,user:process.env.DB_USER,password:process.env.DB_PASSWORD,options:`-c search_path=${schema}`,max:2});
    const directory=await mkdtemp(join(tmpdir(),'krikbuzz-readiness-'));await writeFile(join(directory,'index.html'),'<main>Quota recovery shell</main>');
    let blocked=true,child;const sockets=new Set();
    const proxy=createServer(socket=>{
        sockets.add(socket);socket.on('close',()=>sockets.delete(socket));socket.on('error',()=>{});
        if(blocked)return socket.destroy();
        const target=connect({host:process.env.DB_HOST,port:Number(process.env.DB_PORT)||5432});sockets.add(target);target.on('close',()=>sockets.delete(target));target.on('error',()=>socket.destroy());socket.pipe(target);target.pipe(socket);socket.on('close',()=>target.destroy());
    });proxy.listen(0,'127.0.0.1');await once(proxy,'listening');
    t.after(async()=>{if(child?.exitCode===null){const ended=once(child,'exit');child.kill();await ended;}for(const socket of sockets)socket.destroy();await new Promise(resolve=>proxy.close(resolve));await db.end();await pool.query(`DROP SCHEMA ${schema} CASCADE`);await unlink(join(directory,'index.html'));await rmdir(directory);});
    const reservation=createServer();reservation.listen(0,'127.0.0.1');await once(reservation,'listening');const port=reservation.address().port;await new Promise(resolve=>reservation.close(resolve));
    child=spawn(process.execPath,[fileURLToPath(new URL('../../src/server.mjs',import.meta.url))],{windowsHide:true,stdio:'ignore',env:{...process.env,PORT:String(port),DB_HOST:'127.0.0.1',DB_PORT:String(proxy.address().port),PGOPTIONS:`-c search_path=${schema}`,KRIKBUZZ_VERCEL_CONTAINER:'1',DB_READINESS_RETRY_MS:'1000',JWT_SECRET:randomBytes(48).toString('base64url'),REDIS_URL:'redis://127.0.0.1:1',FRONTEND_DIST:directory,ALLOWED_ORIGINS:'http://localhost:5173'}});
    const base=`http://127.0.0.1:${port}`;let ready=false;
    for(let i=0;i<60;i++){try{if((await fetch(base+'/api/health')).status===200){ready=true;break;}}catch{}await delay(100);}assert.equal(ready,true,'HTTP must start despite a database outage');
    assert.match(await(await fetch(base)).text(),/Quota recovery shell/);assert.deepEqual(await(await fetch(base+'/api/health')).json(),{status:'ok'});
    const failed=await fetch(base+'/api/matches');assert.equal(failed.status,503);assert.equal((await failed.json()).code,'DATABASE_UNAVAILABLE');assert.equal((await fetch(base+'/api/readiness')).status,503);
    blocked=false;let recovered=false;
    for(let i=0;i<80;i++){if((await fetch(base+'/api/readiness')).status===200){recovered=true;break;}await delay(100);}assert.equal(recovered,true,'The same running API must recover after the database returns');
    const list=await(await fetch(base+'/api/matches')).json();assert.ok(list.some(m=>m.id==='demo'));
    assert.equal((await db.query('SELECT COUNT(*)::int AS n FROM schema_migrations')).rows[0].n,16);
    assert.equal(child.exitCode,null);
});
