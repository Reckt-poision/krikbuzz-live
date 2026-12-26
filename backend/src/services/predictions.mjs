import { predictionWindow, runsBucket, buckets } from "../domain/predictions.mjs";

export async function emitMatchEvent(client, matchId, afterSeq, payload) {
    const row = (await client.query("INSERT INTO match_events(match_id,after_seq,payload) VALUES ($1,$2,$3) RETURNING id",
        [matchId, afterSeq, payload])).rows[0];
    await client.query("UPDATE matches SET last_event_id=$2 WHERE id=$1", [matchId, row.id]);
    await client.query("INSERT INTO outbox(event_type,match_id,ball_seq,payload) VALUES ($1,$2,$3,$4)",
        [payload.type, matchId, row.id, payload]);
}
export async function leaderboard(db, matchId) {
    return (await db.query(`SELECT user_id,name,points,predictions_scored,
        RANK() OVER (ORDER BY points DESC)::int AS rank FROM (
            SELECT p.user_id,u.name,COALESCE(SUM(p.points),0)::int AS points,
                COUNT(p.points)::int AS predictions_scored
            FROM predictions p JOIN users u ON u.id=p.user_id
            WHERE p.match_id=$1 GROUP BY p.user_id,u.name
        ) scores ORDER BY points DESC,user_id`, [matchId])).rows;
}
async function ensureOver(client, matchId, state, over) {
    await client.query(`INSERT INTO prediction_overs(match_id,innings,over_no,actual_runs)
        SELECT $1,$2,$3,COALESCE(SUM(runs_scored+extras),0)::int FROM deliveries
        WHERE innings_id=$4 AND over_number=$3 ON CONFLICT DO NOTHING`,
    [matchId, state.innings, over, state.inningsId]);
}
// Caller holds the match row lock, shared with the delivery producer.
export async function settleOver(client, matchId, innings, over) {
    const row = (await client.query(`UPDATE prediction_overs SET status='settled',
        final_bucket=CASE WHEN actual_runs<=5 THEN '0-5' WHEN actual_runs<=10 THEN '6-10' ELSE '11+' END
        WHERE match_id=$1 AND innings=$2 AND over_no=$3 AND status='locked' RETURNING *`, [matchId, innings, over])).rows[0];
    if (!row) return false;
    const actual = buckets.indexOf(runsBucket(row.actual_runs));
    await client.query(`UPDATE predictions SET status='scored',settled_at=clock_timestamp(),points=
        CASE ABS(array_position(ARRAY['0-5','6-10','11+'],bucket)-1-$4) WHEN 0 THEN 10 WHEN 1 THEN 3 ELSE 0 END
        WHERE match_id=$1 AND innings=$2 AND over_no=$3 AND status='pending'`, [matchId, innings, over, actual]);
    return true;
}
export async function applyPredictionDelivery(client, match, state, next, input, over, overComplete) {
    await ensureOver(client, match.id, state, over);
    await client.query(`UPDATE prediction_overs SET status='locked',
        first_delivery_seq=COALESCE(first_delivery_seq,$4),actual_runs=actual_runs+$5
        WHERE match_id=$1 AND innings=$2 AND over_no=$3 AND status IN ('open','locked')`,
    [match.id, state.innings, over, next.seq, input.batterRuns + input.extras]);
    let settled = false;
    if (overComplete) settled = await settleOver(client, match.id, state.innings, over);
    if (next.finished) {
        await client.query(`UPDATE prediction_overs SET status='void' WHERE match_id=$1 AND innings=$2 AND status IN ('open','locked')`, [match.id, state.innings]);
        await client.query(`UPDATE predictions SET status='void',settled_at=clock_timestamp()
            WHERE match_id=$1 AND innings=$2 AND status='pending'`, [match.id, state.innings]);
    }
    if (settled) await emitMatchEvent(client, match.id, next.seq, {
        type: "leaderboard", matchId: match.public_id||String(match.id), entries: await leaderboard(client, match.id)
    });
}
export { predictionWindow };
