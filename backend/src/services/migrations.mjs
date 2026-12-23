import { readdir, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";

export async function applyMigrations(client) {
    // Caller owns the transaction. Serialize migration runs across API/CLI instances.
    await client.query("SELECT pg_advisory_xact_lock(836241, 1)");
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY, checksum TEXT NOT NULL, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);
    const directory = new URL("../../migrations/", import.meta.url);
    const applied = [];
    for (const version of (await readdir(directory)).filter(name => /^\d+_[a-z_]+\.sql$/.test(name)).sort()) {
        const sql = await readFile(new URL(version, directory), "utf8");
        const checksum = createHash("sha256").update(sql.replace(/\r\n/g, "\n")).digest("hex");
        const existing = await client.query("SELECT checksum FROM schema_migrations WHERE version = $1", [version]);
        if (existing.rows.length) {
            if (existing.rows[0].checksum !== checksum) throw new Error(`Applied migration changed: ${version}`);
            continue;
        }
        await client.query(sql);
        await client.query("INSERT INTO schema_migrations(version, checksum) VALUES ($1, $2)", [version, checksum]);
        applied.push(version);
    }
    return applied;
}

export async function inTransaction(database, action) {
    const client = await database.connect();
    try {
        await client.query("BEGIN");
        const result = await action(client);
        await client.query("COMMIT");
        return result;
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally { client.release(); }
}
