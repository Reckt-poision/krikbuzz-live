import { Router } from "express";

export function createDemoRouter(db) {
    const router = Router();
    const find = id => db.query(`SELECT m.*, t1.name AS team1_name, t2.name AS team2_name
        FROM matches m JOIN teams t1 ON t1.id=m.team1_id JOIN teams t2 ON t2.id=m.team2_id
        WHERE m.public_id=$1 OR m.id::text=$1`, [id]);
    router.get("/:id", async (req, res, next) => {
        try {
            const result = await find(req.params.id);
            if (!result.rows.length) return res.status(404).json({ detail: "Match not found", code: "MATCH_NOT_FOUND" });
            const match = result.rows[0];
            const innings = await db.query("SELECT * FROM innings WHERE match_id=$1 ORDER BY innings_number", [match.id]);
            res.json({ match: { ...match, database_id: match.id, id: match.public_id || String(match.id) }, innings: innings.rows });
        } catch (error) { next(error); }
    });
    // Protected by the API's admin write guard. Phase 2 supplies the controlled producer.
    router.post("/:id/simulate", async (req, res, next) => {
        try {
            const result = await find(req.params.id);
            if (!result.rows.length) return res.status(404).json({ detail: "Match not found", code: "MATCH_NOT_FOUND" });
            const match = result.rows[0];
            res.json({
                success: true, matchId: match.public_id || String(match.id),
                simulation: { available: false, running: false },
                message: "Administrator access verified. The controlled demo producer is scheduled for Phase 2."
            });
        } catch (error) { next(error); }
    });
    return router;
}
