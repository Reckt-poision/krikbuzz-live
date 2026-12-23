const squads = [
    { name: "Delhi Capitals", short: "DC", players: ["Arin Vale", "Milan Reed", "Kiran Holt", "Dev Rowan", "Nalin West", "Ishan Flint", "Rohan Cove", "Samar Pine", "Vivan Brook", "Ayan Ridge", "Neel Ash"] },
    { name: "Rajasthan Royals", short: "RR", players: ["Kabir Lake", "Ravi North", "Aarav Stone", "Dhruv Moss", "Yuvan Clay", "Vihaan Birch", "Reyan Field", "Advik Rain", "Shaurya Glen", "Anay Frost", "Zayan Dawn"] }
];

export async function seedDemo(client) {
    await client.query("SELECT pg_advisory_xact_lock(836241, 2)");
    const existing = await client.query("SELECT id, public_id FROM matches WHERE public_id = 'demo'");
    if (existing.rows.length) return { ...existing.rows[0], created: false };
    const teams = [];
    for (const squad of squads) {
        await client.query("INSERT INTO teams(name, short_name) VALUES ($1,$2) ON CONFLICT (short_name) DO NOTHING", [squad.name, squad.short]);
        const result = await client.query("SELECT id, name FROM teams WHERE short_name = $1", [squad.short]);
        const team = result.rows[0];
        if (team.name !== squad.name) throw new Error(`Demo team code ${squad.short} already belongs to another team`);
        teams.push(team.id);
        for (const [index, name] of squad.players.entries()) {
            const role = index < 5 ? "Batter" : index < 7 ? "All-Rounder" : "Bowler";
            await client.query(`INSERT INTO players(team_id,name,role)
                SELECT $1::int,$2::varchar,$3::varchar
                WHERE NOT EXISTS (SELECT 1 FROM players WHERE team_id=$1::int AND name=$2::varchar)`, [team.id, name, role]);
        }
    }
    const result = await client.query(`INSERT INTO matches(team1_id,team2_id,match_type,venue,public_id,max_overs)
        VALUES ($1,$2,'T10','Krikbuzz Simulation Ground','demo',5) RETURNING id, public_id`, teams);
    await client.query(`INSERT INTO innings(match_id,batting_team_id,bowling_team_id,innings_number)
        VALUES ($1,$2,$3,1)`, [result.rows[0].id, ...teams]);
    return { ...result.rows[0], created: true };
}
