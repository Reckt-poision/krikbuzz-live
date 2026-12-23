// Claim committed rows transactionally. A crash after publish can duplicate a
// notification; hubs deduplicate using their durable per-client sequence cursor.
export async function publishOutbox(db, publish, { batchSize = 50 } = {}) {
    const client = await db.connect();
    let failedId;
    try {
        await client.query("BEGIN");
        const rows = (await client.query(`SELECT id,match_id,ball_seq,event_type FROM outbox
            WHERE published_at IS NULL ORDER BY id FOR UPDATE SKIP LOCKED LIMIT $1`, [batchSize])).rows;
        for (const row of rows) {
            failedId = row.id;
            await publish(Number(row.match_id), row.event_type === "ball"
                ? { type: "ball", seq: Number(row.ball_seq) }
                : { type: "match_event", eventId: Number(row.ball_seq) });
            await client.query("UPDATE outbox SET published_at=clock_timestamp(),attempts=attempts+1 WHERE id=$1", [row.id]);
        }
        await client.query("COMMIT");
        return rows.length;
    } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        if (failedId) await client.query("UPDATE outbox SET attempts=attempts+1 WHERE id=$1", [failedId]).catch(() => {});
        throw error;
    } finally { client.release(); }
}
