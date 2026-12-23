import pool from "../src/config/db.mjs";
import { inTransaction } from "../src/services/migrations.mjs";
import { seedDemo } from "../src/services/seedDemo.mjs";
try {
    const demo = await inTransaction(pool, seedDemo);
    console.log(`Demo match ${demo.created ? "created" : "already exists"}: ${demo.public_id} (database ID ${demo.id}).`);
} catch (error) { console.error("Demo seed failed:", error.message); process.exitCode = 1; }
finally { await pool.end(); }
