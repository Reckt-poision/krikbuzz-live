import pool from "../config/db.mjs";
import { createRedisBus } from "../services/redisBus.mjs";
import { publishOutbox } from "../services/outbox.mjs";
import { setTimeout as delay } from "node:timers/promises";
import {enqueueWicketPush,deliverWicketPush} from '../services/webPush.mjs';

const bus = createRedisBus({ logger: entry => console.error(JSON.stringify(entry)) });
let stopping = false;
process.on("SIGINT", () => { stopping = true; });
process.on("SIGTERM", () => { stopping = true; });
async function pushLoop(){
    while(!stopping){
        try{await enqueueWicketPush(pool);for(let i=0;i<10&&!stopping;i++)if(!await deliverWicketPush(pool))break;}
        catch{console.error(JSON.stringify({event:'push_delivery_retry'}));}
        await delay(1000);
    }
}
const pushTask=pushLoop();
try {
    while (!stopping) {
        try {
            const count = await publishOutbox(pool, bus.publish);
            if (!count) await delay(100);
        } catch {
            console.error(JSON.stringify({ event: "outbox_publish_retry" }));
            await delay(500);
        }
    }
} finally { stopping=true;await pushTask;await bus.close();await pool.end(); }
