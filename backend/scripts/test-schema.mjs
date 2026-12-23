import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import pool from "../src/config/db.mjs";

// Opt-in integration check: DDL and fixtures roll back together.
const client = await pool.connect();
try {
    await client.query("BEGIN");
    await client.query("SET LOCAL lock_timeout = '3s'");
    await client.query(`CREATE SCHEMA foundation_check_${process.pid}`);
    await client.query(`SET LOCAL search_path = foundation_check_${process.pid}`);
    await client.query(await readFile(new URL("../../infra/postgres/001_legacy_schema.sql", import.meta.url), "utf8"));
    await client.query("INSERT INTO teams(name, short_name) VALUES ('Test A', 'TA'), ('Test B', 'TB')");
    await client.query("INSERT INTO players(team_id, name, role) VALUES (1, 'Test batter', 'Batter'), (2, 'Test bowler', 'Bowler')");
    await client.query("INSERT INTO matches(team1_id, team2_id) VALUES (1, 2)");
    await client.query("INSERT INTO innings(match_id, batting_team_id, bowling_team_id, innings_number) VALUES (1, 1, 2, 1)");
    await client.query("INSERT INTO deliveries(innings_id, over_number, ball_number, batter_id, bowler_id, runs_scored) VALUES (1, 1, 1, 1, 2, 4)");
    await client.query("INSERT INTO scorecards(innings_id, player_id, runs_scored) VALUES (1, 1, 4) ON CONFLICT (innings_id, player_id) DO UPDATE SET runs_scored = EXCLUDED.runs_scored");
    await client.query("INSERT INTO innings_batting_state(innings_id, striker_id, non_striker_id) VALUES (1, 1, 1)");
    const result = await client.query("SELECT status, is_test FROM matches WHERE id = 1");
    assert.deepEqual(result.rows[0], { status: "scheduled", is_test: false });
    console.log("Fresh baseline schema and fixtures passed; rolling back test schema and data.");
} catch (error) {
    console.error("Schema verification failed:", error.message);
    process.exitCode = 1;
} finally {
    await client.query("ROLLBACK");
    client.release();
    await pool.end();
}
