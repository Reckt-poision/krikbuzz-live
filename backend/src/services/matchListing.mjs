export async function listedMatches(db) {
    return (await db.query(`
        SELECT m.*,t1.name AS team1_name,t2.name AS team2_name
        FROM matches m
        JOIN teams t1 ON m.team1_id=t1.id
        JOIN teams t2 ON m.team2_id=t2.id
        WHERE m.status!='cancelled' AND NOT m.is_test
          AND (NOT m.auto_generated OR m.status!='completed' OR m.id=(
              SELECT id FROM matches WHERE auto_generated AND status='completed' AND NOT is_test
              ORDER BY id DESC LIMIT 1
          ))
        ORDER BY m.id DESC
    `)).rows;
}
