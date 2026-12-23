import pool from "../config/db.mjs";
import { createRedisBus } from "../services/redisBus.mjs";
import { publishOutbox } from "../services/outbox.mjs";
import { setTimeout as delay } from "node:timers/promises";

const bus = createRedisBus({ logger: entry => console.error(JSON.stringify(entry)) });
let stopping = false;
process.on("SIGINT", () => { stopping = true; });
process.on("SIGTERM", () => { stopping = true; });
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
} finally { await bus.close(); await pool.end(); }
