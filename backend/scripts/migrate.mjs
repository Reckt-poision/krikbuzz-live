import pool from "../src/config/db.mjs";
import { applyMigrations, inTransaction } from "../src/services/migrations.mjs";
try {
    const applied = await inTransaction(pool, applyMigrations);
    console.log(applied.length ? `Applied migrations: ${applied.join(", ")}` : "Database migrations are current.");
} catch (error) { console.error("Migration failed:", error.message); process.exitCode = 1; }
finally { await pool.end(); }
