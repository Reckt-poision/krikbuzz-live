import {randomInt} from 'node:crypto';

function reject(detail){const error=new Error(detail);error.code='FIXTURE_SIMULATION_CONFLICT';throw error;}

// Caller owns the transaction; controls and ball commits serialize on the match row.
export async function controlFixtureSimulation(client,matchId,action){
    await client.query('SELECT pg_advisory_xact_lock(836243,1)');
    const match=(await client.query('SELECT * FROM matches WHERE id=$1 FOR UPDATE',[matchId])).rows[0];
    if(!match||match.public_id==='demo'||match.is_test||['completed','cancelled'].includes(match.status))reject('Only scheduled or active non-demo fixtures can be simulated.');
    if(action==='pause'){
        if(!match.simulation_managed)reject('This fixture has not started a managed simulation.');
        return (await client.query('UPDATE matches SET simulation_enabled=FALSE,tick_requested=FALSE WHERE id=$1 RETURNING id,status,simulation_enabled,last_seq',[match.id])).rows[0];
    }
    if(action==='unqueue'){
        if(match.status!=='scheduled'||match.simulation_managed)reject('Only an upcoming fixture can leave the next-up queue.');
        return (await client.query('UPDATE matches SET simulation_queued_at=NULL WHERE id=$1 RETURNING id,status,simulation_enabled,last_seq,simulation_queued_at',[match.id])).rows[0];
    }
    if(action==='queue'&&match.status==='live'&&match.simulation_managed){
        const {id,status,simulation_enabled,last_seq,simulation_queued_at}=match;
        return {id,status,simulation_enabled,last_seq,simulation_queued_at};
    }
    if(!['start','prepare','queue'].includes(action))reject('Unsupported simulation action.');
    const teams=(await client.query('SELECT id,short_name FROM teams WHERE id=ANY($1::int[]) ORDER BY id FOR UPDATE',[[match.team1_id,match.team2_id]])).rows;
    if(teams.length!==2)reject('The fixture needs two different teams.');
    if(!match.simulation_managed&&(Number(match.last_seq)>0||(await client.query('SELECT id FROM innings WHERE match_id=$1 LIMIT 1',[match.id])).rowCount))reject('Existing innings are preserved. Start a new scheduled fixture for simulation.');
    if(action==='prepare'){
        if(match.status!=='scheduled'||match.simulation_managed)reject('Prepare squads before the simulation starts.');
        let added=0;
        for(const team of teams){
            const count=Number((await client.query('SELECT COUNT(*)::int AS n FROM players WHERE team_id=$1',[team.id])).rows[0].n);
            if(count>=11)continue;
            if((await client.query("SELECT id FROM matches WHERE (team1_id=$1 OR team2_id=$1) AND id!=$2 AND (simulation_managed OR status!='scheduled' OR EXISTS(SELECT 1 FROM innings WHERE match_id=matches.id)) LIMIT 1",[team.id,match.id])).rowCount)reject('A squad is already used in a started match. Add a new team to prepare simulation players.');
            for(let i=count;i<11;i++){
                await client.query('INSERT INTO players(team_id,name,role) VALUES ($1,$2,$3)',[team.id,`${team.short_name} Simulation Player ${i+1}`,i<5?'batter':i===5?'all-rounder':'bowler']);added++;
            }
        }
        return {id:match.id,preparedPlayers:added};
    }
    for(const team of teams)if(Number((await client.query('SELECT COUNT(*)::int AS n FROM players WHERE team_id=$1',[team.id])).rows[0].n)<11)reject('Each team needs 11 players. Use Prepare simulation squads or add players before starting.');
    if(!['T10','T20','ODI'].includes(match.match_type?.toUpperCase()))reject('Simulation supports T10, T20 and ODI fixtures.');
    const occupied=(await client.query("SELECT id FROM matches WHERE public_id IS DISTINCT FROM 'demo' AND NOT is_test AND status='live' AND id!=$1 LIMIT 1",[match.id])).rowCount>0;
    if(action==='queue'){
        if(match.status!=='scheduled'||match.simulation_managed)reject('Only an upcoming fixture can join the next-up queue.');
        const earlier=(await client.query("SELECT id FROM matches WHERE simulation_queued_at IS NOT NULL AND status='scheduled' AND id!=$1 LIMIT 1",[match.id])).rowCount>0;
        if(occupied||earlier){
            const row=(await client.query('UPDATE matches SET simulation_queued_at=COALESCE(simulation_queued_at,clock_timestamp()) WHERE id=$1 RETURNING id,status,simulation_enabled,last_seq,simulation_queued_at',[match.id])).rows[0];
            return {...row,queued:true};
        }
    }
    if(occupied)reject('Another match is already live. Queue this fixture to play after it finishes.');
    // Seed only the first start. Duplicate starts and resumes retain the saved
    // generator state so they cannot reroll a match or change committed results.
    const seed=match.simulation_managed?match.rng_state:randomInt(0,0x100000000);
    return (await client.query("UPDATE matches SET status='live',simulation_managed=TRUE,simulation_enabled=TRUE,simulation_queued_at=NULL,rng_state=$2,max_overs=COALESCE(max_overs,CASE UPPER(match_type) WHEN 'T10' THEN 10 WHEN 'ODI' THEN 50 ELSE 20 END) WHERE id=$1 RETURNING id,status,simulation_enabled,last_seq,simulation_queued_at",[match.id,seed])).rows[0];
}
