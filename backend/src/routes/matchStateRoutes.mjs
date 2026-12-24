import { Router } from "express";
import { publicMatch } from "../services/publicMatch.mjs";

export function createDemoRouter(db) {
    const router = Router();
    // Optional bounded UI history; omitted limit preserves complete cursor replay.
    const historyLimit = (req, res, next) => {
        const limit = req.query.limit;
        if (limit !== undefined && (typeof limit !== 'string' || !/^\d+$/.test(limit) || Number(limit)<1 || Number(limit)>200)) {
            return res.status(422).json({detail:'limit must be between 1 and 200',code:'INVALID_LIMIT'});
        }
        req.historyLimit = limit === undefined ? null : Number(limit);
        next();
    };
    const find = id => db.query(`SELECT m.*, t1.name AS team1_name, t2.name AS team2_name
        FROM matches m JOIN teams t1 ON t1.id=m.team1_id JOIN teams t2 ON t2.id=m.team2_id
        WHERE m.public_id=$1 OR m.id::text=$1`, [id]);
    const missing = res => res.status(404).json({ detail: "Match not found", code: "MATCH_NOT_FOUND" });
    router.get('/:id/commentary',historyLimit,async(req,res,next)=>{
        const since=req.query.since??'0';
        if(typeof since!=='string'||!/^\d+$/.test(since)||!Number.isSafeInteger(Number(since)))return res.status(422).json({detail:'Invalid commentary cursor',code:'INVALID_CURSOR'});
        try{
            const match=(await find(req.params.id)).rows[0];if(!match)return missing(res);
            const rows=(await db.query(`SELECT * FROM (SELECT b.seq AS "ballSeq",c.text,c.source,c.generation_mode AS "generationMode" FROM commentary c JOIN balls b ON b.id=c.ball_id
                WHERE b.match_id=$1 AND b.seq>$2 ORDER BY b.seq DESC LIMIT $3) recent ORDER BY "ballSeq"`,[match.id,since,req.historyLimit])).rows;
            res.set('Cache-Control','no-store').json({commentary:rows.map(row=>({...row,ballSeq:Number(row.ballSeq)}))});
        }catch(error){next(error);}
    });
    router.get('/:id/ai',async(req,res,next)=>{
        try{
            const match=(await find(req.params.id)).rows[0];if(!match)return missing(res);
            const rows=(await db.query(`SELECT j.status,COUNT(*)::int AS count FROM ai_jobs j JOIN balls b ON b.id=j.ball_id
                WHERE b.match_id=$1 GROUP BY j.status`,[match.id])).rows;
            res.set('Cache-Control','no-store').json({jobs:rows});
        }catch(error){next(error);}
    });
    router.get("/:id/balls", historyLimit,async (req, res, next) => {
        const since = req.query.since ?? "0";
        if (typeof since !== "string" || !/^\d+$/.test(since) || !Number.isSafeInteger(Number(since))) {
            return res.status(422).json({ detail: "since must be a nonnegative safe integer", code: "INVALID_CURSOR" });
        }
        try {
            const match = (await find(req.params.id)).rows[0];
            if (!match) return missing(res);
            const result = await db.query("SELECT payload FROM (SELECT seq,payload FROM balls WHERE match_id=$1 AND seq>$2 ORDER BY seq DESC LIMIT $3) recent ORDER BY seq", [match.id, since,req.historyLimit]);
            res.set("Cache-Control", "no-store").json({ balls: result.rows.map(row => row.payload) });
        } catch (error) { next(error); }
    });
    router.get("/:id", async (req, res, next) => {
        try {
            const result = await db.query(`SELECT m.*,t1.name AS team1_name,t2.name AS team2_name,
                COALESCE((SELECT jsonb_agg(to_jsonb(i) ORDER BY i.innings_number) FROM innings i
                    WHERE i.match_id=m.id AND (m.public_id IS DISTINCT FROM 'demo'
                        OR i.cycle_no=COALESCE((m.game_state->>'cycle')::int,1))), '[]'::jsonb) AS innings,
                (SELECT to_jsonb(c) FROM demo_cycles c WHERE c.match_id=m.id ORDER BY cycle_no DESC LIMIT 1) AS last_result
                FROM matches m JOIN teams t1 ON t1.id=m.team1_id JOIN teams t2 ON t2.id=m.team2_id
                WHERE m.public_id=$1 OR m.id::text=$1`, [req.params.id]);
            if (!result.rows.length) return missing(res);
            const { innings, last_result, ...row } = result.rows[0];
            res.set("Cache-Control", "no-store").json({ match: publicMatch(row, innings), innings, last_result,
                producer: { healthy: Boolean(row.producer_heartbeat_at && Date.now() - new Date(row.producer_heartbeat_at).getTime() < 6000),
                    heartbeatAt: row.producer_heartbeat_at, lastBallAt: row.last_ball_at, maxBallGapMs: row.max_ball_gap_ms }
            });
        } catch (error) { next(error); }
    });
    // Only the dedicated lock owner records the requested delivery.
    router.post("/:id/simulate", async (req, res, next) => {
        try {
            const match = (await find(req.params.id)).rows[0];
            if (!match) return missing(res);
            if (match.public_id !== "demo") return res.status(409).json({ detail: "Use legacy simulator controls for this fixture", code: "NOT_DEMO" });
            await db.query("UPDATE matches SET tick_requested=TRUE WHERE id=$1", [match.id]);
            res.status(202).json({ success: true, matchId: "demo", simulation: { available: true, requested: true },
                message: "Delivery requested from the independent demo producer" });
        } catch (error) { next(error); }
    });
    return router;
}
