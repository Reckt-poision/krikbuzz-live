import pool from "../config/db.mjs";
import { openProducer } from "../services/demoProducer.mjs";
import { setTimeout as delay } from "node:timers/promises";

const interval = Number(process.env.SIMULATOR_INTERVAL_MS || 2000);
if (!Number.isInteger(interval) || interval < 1000 || interval > 3000) throw new Error("SIMULATOR_INTERVAL_MS must be between 1000 and 3000");
let stopping = false;
process.on("SIGINT", () => { stopping = true; });
process.on("SIGTERM", () => { stopping = true; });

while (!stopping) {
    let owner;
    try {
        owner = await openProducer(pool);
        if (!owner) { await delay(1000); continue; }
        console.log(JSON.stringify({ event: "producer_acquired", matchId: "demo" }));
        while (!stopping) {
            const match = (await owner.client.query("SELECT last_ball_at,tick_requested FROM matches WHERE id=$1", [owner.matchId])).rows[0];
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
await pool.end();
