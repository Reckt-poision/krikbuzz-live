import { Router } from "express";
import { buckets, predictionWindow } from "../domain/predictions.mjs";
import { leaderboard } from "../services/predictions.mjs";

export function createPredictionRouter(db, auth) {
    const router = Router();
    const missing = res => res.status(404).json({ detail: "Match not found", code: "MATCH_NOT_FOUND" });
    router.get("/:id/leaderboard", async (req, res, next) => {
        try {
            const match = (await db.query("SELECT id FROM matches WHERE public_id=$1 OR id::text=$1", [req.params.id])).rows[0];
            if (!match) return missing(res);
            res.set("Cache-Control", "no-store").json({ entries: await leaderboard(db, match.id) });
        } catch (error) { next(error); }
    });
    router.get("/:id/predictions/me", auth.authenticate, async (req, res, next) => {
        try {
            const match = (await db.query("SELECT id FROM matches WHERE public_id=$1 OR id::text=$1", [req.params.id])).rows[0];
            if (!match) return missing(res);
            const rows = (await db.query(`SELECT id,innings,over_no AS over,bucket,status,points FROM predictions
                WHERE match_id=$1 AND user_id=$2 ORDER BY innings DESC,over_no DESC`, [match.id, req.user.id])).rows;
            res.set("Cache-Control", "no-store").json({ predictions: rows });
        } catch (error) { next(error); }
    });
    router.post("/:id/predictions", auth.authenticate, async (req, res, next) => {
        if (req.user.role !== "fan") return res.status(403).json({ detail: "Fan role required", code: "FAN_REQUIRED" });
        const input = req.body;
        if (!input || Object.keys(input).some(key => !["innings", "over", "bucket"].includes(key)) ||
            !Number.isSafeInteger(input.innings) || input.innings < 1 || !Number.isSafeInteger(input.over) || input.over < 1 || !buckets.includes(input.bucket)) {
            return res.status(422).json({ detail: "Provide innings, over and a valid runs bucket", code: "INVALID_PREDICTION" });
        }
        const client = await db.connect();
        try {
            await client.query("BEGIN");
            const match = (await client.query("SELECT * FROM matches WHERE public_id=$1 OR id::text=$1 FOR UPDATE", [req.params.id])).rows[0];
            if (!match) { await client.query("ROLLBACK"); return missing(res); }
            const window = predictionWindow(match);
            if (!window || window.innings !== input.innings || window.over !== input.over) {
                await client.query("ROLLBACK");
                return res.status(409).json({ detail: "Prediction window closed", code: "PREDICTION_LOCKED" });
            }
            await client.query("INSERT INTO prediction_overs(match_id,innings,over_no) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING", [match.id, input.innings, input.over]);
            const result = await client.query(`INSERT INTO predictions(match_id,user_id,innings,over_no,bucket)
                VALUES ($1,$2,$3,$4,$5) RETURNING id,innings,over_no AS over,bucket,status,points`,
            [match.id, req.user.id, input.innings, input.over, input.bucket]);
            await client.query("COMMIT");
            res.status(201).json({ prediction: result.rows[0] });
        } catch (error) {
            await client.query("ROLLBACK").catch(() => {});
            if (error.code === "23505") return res.status(409).json({ detail: "Prediction already submitted", code: "DUPLICATE_PREDICTION" });
            next(error);
        } finally { client.release(); }
    });
    return router;
}
