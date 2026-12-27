import pg from "pg";
import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import { databaseOptions } from "./databaseOptions.mjs";

dotenv.config({
    path: fileURLToPath(new URL("../../.env", import.meta.url))
});

const { Pool } = pg;

const pool = new Pool({...databaseOptions(process.env),connectionTimeoutMillis:10000});

pool.on("error", (err) => {
    console.error("PostgreSQL error:", err.message);
});

export default pool;
