import { randomUUID } from "node:crypto";
import pool from "../src/config/db.mjs";
import { hashPassword } from "../src/auth/security.mjs";
import { validateCredentials } from "../src/auth/validation.mjs";

try {
    if (process.argv.length > 2) throw new Error("Use process secrets, not command-line arguments, for administrator credentials");
    const input = validateCredentials({
        email: process.env.ADMIN_EMAIL, name: process.env.ADMIN_NAME, password: process.env.ADMIN_PASSWORD
    }, true);
    delete process.env.ADMIN_PASSWORD;
    if (!input) throw new Error("Supply valid ADMIN_EMAIL, ADMIN_NAME and a 12–128 character ADMIN_PASSWORD through process secrets");
    const passwordHash = await hashPassword(input.password);
    await pool.query(`INSERT INTO users(username,email,password_hash,name,role)
        VALUES ($1,$2,$3,$4,'admin')`, [`admin_${randomUUID()}`, input.email, passwordHash, input.name]);
    console.log("Administrator account created. Credentials were not printed.");
} catch (error) {
    console.error(error.code === "23505" ? "Account already exists; no password or role was changed." : error.message);
    process.exitCode = 1;
} finally { await pool.end(); }
