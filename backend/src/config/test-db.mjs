import pool from "./db.mjs";

async function testDatabaseConnection() {
    try {
        const result = await pool.query(
            "SELECT NOW() AS current_time"
        );

        console.log("PostgreSQL Connected Successfully!");
        console.log("Database Time:", result.rows[0].current_time);
    } catch (error) {
        console.error("Database Connection Failed:", error.message);
        process.exitCode = 1;
    } finally {
        await pool.end();
    }
}

testDatabaseConnection();
