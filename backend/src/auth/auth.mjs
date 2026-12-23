import { Router } from "express";
import { randomUUID, randomBytes } from "node:crypto";
import { hashPassword, verifyPassword } from "./security.mjs";
import { validateCredentials, publicUser } from "./validation.mjs";

const fail = (res, status, detail, code) => res.status(status).json({ detail, code });

export function createAuth({ db, tokens, hash = hashPassword, verify = verifyPassword, attemptLimit = 20 }) {
    const router = Router();
    let dummyHash;
    let hashingRequests = 0;
    router.use((req, res, next) => { res.set("Cache-Control", "no-store"); next(); });

    // PostgreSQL owns the atomic counter so the limit is shared across processes.
    async function throttle(req, res, next) {
        try {
            const result = await db.query(`INSERT INTO auth_rate_limits(key) VALUES ($1)
                ON CONFLICT (key) DO UPDATE SET
                    attempts = CASE WHEN auth_rate_limits.window_start <= clock_timestamp() - INTERVAL '10 minutes'
                        THEN 1 ELSE LEAST(auth_rate_limits.attempts + 1, $2) END,
                    window_start = CASE WHEN auth_rate_limits.window_start <= clock_timestamp() - INTERVAL '10 minutes'
                        THEN clock_timestamp() ELSE auth_rate_limits.window_start END
                RETURNING attempts, GREATEST(1, CEIL(EXTRACT(EPOCH FROM (window_start + INTERVAL '10 minutes' - clock_timestamp()))))::int AS retry_after`,
            [`auth-ip:${req.ip}`, attemptLimit + 1]);
            if (result.rows[0].attempts > attemptLimit) {
                res.set("Retry-After", String(result.rows[0].retry_after));
                return fail(res, 429, "Too many authentication attempts. Try again later.", "AUTH_RATE_LIMITED");
            }
            next();
        } catch (error) { next(error); }
    }

    async function credentials(req, res, next) {
        const signup = req.path === "/signup";
        const input = validateCredentials(req.body, signup);
        if (!input) return fail(res, 422, signup
            ? "Provide a valid email, a 2–80 character name and a 12–128 character password. No extra fields are allowed."
            : "Provide a valid email and password. No extra fields are allowed.", "INVALID_CREDENTIAL_FIELDS");
        if (hashingRequests >= 4) {
            res.set("Retry-After", "1");
            return fail(res, 503, "Authentication is busy. Try again shortly.", "AUTH_BUSY");
        }
        hashingRequests++;
        try {
            let user;
            if (signup) {
                const passwordHash = await hash(input.password);
                const result = await db.query(`INSERT INTO users(username,email,password_hash,name,role)
                    VALUES ($1,$2,$3,$4,'fan') RETURNING id,name,email,role`,
                [`fan_${randomUUID()}`, input.email, passwordHash, input.name]);
                user = result.rows[0];
            } else {
                const result = await db.query("SELECT id,name,email,role,password_hash FROM users WHERE LOWER(email) = $1", [input.email]);
                user = result.rows[0];
                // Unknown users also do a real password verification.
                const storedHash = user?.password_hash || await (dummyHash ??= hash(randomBytes(32).toString("base64url")));
                const valid = await verify(storedHash, input.password);
                if (!user || !valid) return fail(res, 401, "Invalid email or password", "INVALID_CREDENTIALS");
            }
            const token = await tokens.issue(user);
            return res.status(signup ? 201 : 200).json({
                token, token_type: "Bearer", expires_in: tokens.expiresIn, user: publicUser(user)
            });
        } catch (error) {
            if (error.code === "23505") return fail(res, 409, "An account with that email already exists", "EMAIL_EXISTS");
            next(error);
        } finally { hashingRequests--; }
    }

    async function authenticate(req, res, next) {
        res.set("Cache-Control", "no-store");
        const header = req.get("Authorization") || "";
        const match = header.length <= 4096 && /^Bearer ([A-Za-z0-9._~-]+)$/i.exec(header);
        let subject;
        try {
            if (!match) throw new Error("Missing bearer token");
            subject = await tokens.verify(match[1]);
        } catch {
            res.set("WWW-Authenticate", "Bearer");
            return fail(res, 401, "A valid bearer token is required", "UNAUTHORIZED");
        }
        try {
            // Role is deliberately loaded from DB on every request, never trusted from a JWT.
            const result = await db.query("SELECT id,name,email,role FROM users WHERE id = $1", [subject]);
            if (!result.rows.length) {
                res.set("WWW-Authenticate", "Bearer");
                return fail(res, 401, "A valid bearer token is required", "UNAUTHORIZED");
            }
            req.user = publicUser(result.rows[0]);
            next();
        } catch (error) { next(error); }
    }
    function requireAdmin(req, res, next) {
        if (req.user?.role !== "admin") return fail(res, 403, "Administrator access is required", "FORBIDDEN");
        next();
    }
    function guardWrites(req, res, next) {
        if (!["POST", "PATCH", "PUT", "DELETE"].includes(req.method)) return next();
        authenticate(req, res, () => requireAdmin(req, res, next));
    }
    router.post("/signup", throttle, credentials);
    router.post("/login", throttle, credentials);
    router.get("/me", authenticate, (req, res) => res.json({ user: req.user }));
    return { router, authenticate, requireAdmin, guardWrites };
}
