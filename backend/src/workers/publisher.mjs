import pool from "../config/db.mjs";
import { createRedisBus } from "../services/redisBus.mjs";
import { publishOutbox } from "../services/outbox.mjs";
import { setTimeout as delay } from "node:timers/promises";
import {enqueueWicketPush,deliverWicketPush} from '../services/webPush.mjs';
import {randomUUID} from 'node:crypto';

const bus = createRedisBus({ logger: entry => console.error(JSON.stringify(entry)) });
let stopping = false;
const instanceId=randomUUID();let publishedEvents=0,failures=0,beating=false;
async function heartbeat(){
    if(beating)return;beating=true;
    try{await pool.query({text:`INSERT INTO worker_heartbeats(instance_id,kind,completed_jobs,failed_attempts) VALUES ($1,'publisher',$2,$3)
        ON CONFLICT(instance_id) DO UPDATE SET last_seen_at=clock_timestamp(),completed_jobs=EXCLUDED.completed_jobs,failed_attempts=EXCLUDED.failed_attempts`,values:[instanceId,publishedEvents,failures],query_timeout:3000});}
    catch{console.error(JSON.stringify({event:'publisher_heartbeat_retry'}));}finally{beating=false;}
}
process.on("SIGINT", () => { stopping = true; });
process.on("SIGTERM", () => { stopping = true; });
async function pushLoop(){
    while(!stopping){
        try{await enqueueWicketPush(pool);for(let i=0;i<10&&!stopping;i++)if(!await deliverWicketPush(pool,{logger:entry=>console.log(JSON.stringify(entry))}))break;}
        catch{console.error(JSON.stringify({event:'push_delivery_retry'}));}
        await delay(1000);
    }
}
const pushTask=pushLoop();
const beatTimer=setInterval(()=>void heartbeat(),5000);
try {
    await heartbeat();
    while (!stopping) {
        try {
            const count = await publishOutbox(pool, bus.publish);
            publishedEvents+=count;
            if (!count) await delay(100);
        } catch {
            failures++;
            console.error(JSON.stringify({ event: "outbox_publish_retry" }));
            await delay(500);
        }
    }
} finally { clearInterval(beatTimer);stopping=true;await pushTask;await bus.close();await pool.end(); }
