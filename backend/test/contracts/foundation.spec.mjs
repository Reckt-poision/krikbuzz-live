import { describe, it, expect, afterAll } from "vitest";
import request from "supertest";
import { randomBytes } from "node:crypto";
import { createHttpApp, installErrorHandlers } from "../../src/http.mjs";
import { createAuth } from "../../src/auth/auth.mjs";
import { createTokenService } from "../../src/auth/security.mjs";
import pool from "../../src/config/db.mjs";
import { installFrontend } from "../../src/services/frontend.mjs";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Health/middleware contracts use the actual Express pipeline. A real-DB role
// lookup is deliberately reached only for a correctly signed token.
const app = createHttpApp();
const tokens = createTokenService({ secret: randomBytes(48).toString("base64url") });
const auth = createAuth({ db: pool, tokens });
app.use("/api/auth", auth.router);
app.use("/api", auth.guardWrites);
app.post("/api/matches/demo/simulate", (req, res) => res.json({ requested: true }));
installErrorHandlers(app);
afterAll(() => pool.end());

describe("foundation and role HTTP contracts", () => {
    it("health is exact, anonymous and independent of database state", async () => {
        const result = await request(app).get("/api/health").expect(200);
        expect(result.body).toEqual({ status: "ok" });
    });
    it("rejects anonymous and invalid bearer writes with 401", async () => {
        for (const token of [null, "invalid.token.value"]) {
            const call = request(app).post("/api/matches/demo/simulate");
            if (token) call.set("Authorization", `Bearer ${token}`);
            const result = await call.send({}).expect(401);
            expect(result.body.code).toBe("UNAUTHORIZED");
            expect(result.headers["www-authenticate"]).toBe("Bearer");
        }
    });
    it("does not trust a role embedded in an unsigned bearer value", async () => {
        const result = await request(app).post("/api/matches/demo/simulate")
            .set("Authorization", 'Bearer {"role":"admin"}').send({}).expect(401);
        expect(result.body.code).toBe("UNAUTHORIZED");
    });
    it("denies untrusted browser origins before routing", async () => {
        const result = await request(app).get("/api/health").set("Origin", "https://untrusted.test").expect(403);
        expect(result.body.code).toBe("ORIGIN_DENIED");
    });
    it("serves the production app without masking missing API and WebSocket routes", async () => {
        const directory = await mkdtemp(join(tmpdir(), "krikbuzz-web-"));
        try {
            await writeFile(join(directory, "index.html"), "<main>Krikbuzz production shell</main>");
            const web = createHttpApp();
            installFrontend(web, directory); installErrorHandlers(web);
            expect((await request(web).get("/").expect(200)).text).toContain("Krikbuzz production shell");
            await request(web).get("/match/demo").expect(200);
            expect((await request(web).get("/api/missing").expect(404)).body.code).toBe("NOT_FOUND");
            await request(web).get("/ws").expect(404);
        } finally { await rm(directory, { recursive: true, force: true }); }
    });
});
