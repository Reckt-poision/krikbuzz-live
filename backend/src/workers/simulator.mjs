import pool from "../config/db.mjs";
import { openProducer } from "../services/demoProducer.mjs";
import { setTimeout as delay } from "node:timers/promises";
import {advanceMatchRotation} from '../services/matchRotation.mjs';

const interval = Number(process.env.SIMULATOR_INTERVAL_MS || 2000);
if (!Number.isInteger(interval) || interval < 1000 || interval > 3000) throw new Error("SIMULATOR_INTERVAL_MS must be between 1000 and 3000");
let stopping = false;
process.on("SIGINT", () => { stopping = true; });
process.on("SIGTERM", () => { stopping = true; });

async function demoLoop(){
while (!stopping) {
    let owner;
    try {
        owner = await openProducer(pool);
        if (!owner) { await delay(1000); continue; }
        console.log(JSON.stringify({ event: "producer_acquired", matchId: "demo" }));
        while (!stopping) {
            const match = (await owner.client.query(`SELECT last_ball_at,tick_requested,
                (EXISTS(SELECT 1 FROM match_rotation WHERE enabled)
                OR EXISTS(SELECT 1 FROM matches WHERE public_id IS DISTINCT FROM 'demo' AND NOT is_test AND status='live')) AS dedicated_fixture
                FROM matches WHERE id=$1`, [owner.matchId])).rows[0];
            if(match.dedicated_fixture){await delay(500);continue;}
            if (match.tick_requested || !match.last_ball_at || Date.now() - new Date(match.last_ball_at).getTime() >= interval) {
                const ball = await owner.step();
                console.log(JSON.stringify({ event: "ball_committed", seq: ball.seq, innings: ball.innings, cycle: ball.cycle, score: ball.score }));
            }
            await delay(100);
        }
    } catch (error) {
        console.error(JSON.stringify({ event: "producer_retry", message: error.message }));
        if (!stopping) await delay(1000);
    } finally { if (owner) await owner.close().catch(() => {}); }
}
}
// Fixture owners share the daemon, while each match retains an independent SQL lock.
async function fixturesLoop(){
    const owners=new Map();
    let nextRotationCheck=0;
    try{while(!stopping){
        try{
            if(Date.now()>=nextRotationCheck){nextRotationCheck=Date.now()+3000;try{await advanceMatchRotation(pool);}catch{console.error(JSON.stringify({event:'match_rotation_retry'}));}}
            const active=(await pool.query("SELECT id,last_ball_at,tick_requested FROM matches WHERE simulation_managed AND simulation_enabled AND status='live' ORDER BY id LIMIT 4")).rows;
            const ids=new Set(active.map(row=>row.id));
            for(const [id,owner] of owners)if(!ids.has(id)){await owner.close();owners.delete(id);}
            await Promise.all(active.map(async match=>{
                try{
                    let owner=owners.get(match.id);
                    if(!owner){owner=await openProducer(pool,match.id);if(!owner)return;owners.set(match.id,owner);}
                    if(match.tick_requested||!match.last_ball_at||Date.now()-new Date(match.last_ball_at).getTime()>=interval){
                        const ball=await owner.step();if(ball)console.log(JSON.stringify({event:'fixture_ball_committed',matchId:match.id,seq:ball.seq}));
                    }
                }catch{const owner=owners.get(match.id);owners.delete(match.id);await owner?.close().catch(()=>{});console.error(JSON.stringify({event:'fixture_producer_retry',matchId:match.id}));}
            }));
        }catch{console.error(JSON.stringify({event:'fixture_discovery_retry'}));}
        await delay(250);
    }}finally{await Promise.all([...owners.values()].map(owner=>owner.close().catch(()=>{})));}
}
try{await Promise.all([demoLoop(),fixturesLoop()]);}finally{await pool.end();}
