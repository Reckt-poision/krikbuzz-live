import {randomInt} from 'node:crypto';
import {inTransaction} from './migrations.mjs';
import {controlFixtureSimulation} from './fixtureSimulation.mjs';

export async function advanceMatchRotation(db){
    return inTransaction(db,async client=>{
        // Same lock order as manual controls. Safe across daemon instances/restarts.
        await client.query('SELECT pg_advisory_xact_lock(836243,1)');
        const rotation=(await client.query('SELECT * FROM match_rotation WHERE id=1 FOR UPDATE')).rows[0];
        const requested=(await client.query(`SELECT id FROM matches WHERE simulation_queued_at IS NOT NULL
            AND status='scheduled' AND NOT is_test AND public_id IS DISTINCT FROM 'demo'
            ORDER BY simulation_queued_at,id LIMIT 1`)).rows[0];
        if(!rotation?.enabled&&!requested)return null;
        if((await client.query("SELECT id FROM matches WHERE public_id IS DISTINCT FROM 'demo' AND NOT is_test AND status='live' LIMIT 1")).rowCount)return null;
        if(requested){
            await controlFixtureSimulation(client,requested.id,'start');
            await client.query('UPDATE match_rotation SET current_match_id=$1,started_matches=started_matches+1,updated_at=clock_timestamp() WHERE id=1',[requested.id]);
            return requested.id;
        }
        const teams=(await client.query(`SELECT t.id FROM teams t WHERE
            (SELECT COUNT(*) FROM players WHERE team_id=t.id)>=11
            AND t.name NOT ILIKE 'Verification %' AND t.name NOT ILIKE 'Acceptance %'
            AND EXISTS(SELECT 1 FROM matches m WHERE NOT m.is_test AND (m.team1_id=t.id OR m.team2_id=t.id)) ORDER BY t.id`)).rows.map(t=>t.id);
        if(teams.length<2)return null;
        const scheduled=(await client.query(`SELECT id FROM matches WHERE status='scheduled' AND NOT is_test
            AND public_id IS DISTINCT FROM 'demo' AND NOT simulation_managed AND last_seq=0
            AND UPPER(match_type) IN ('T10','T20','ODI') AND team1_id=ANY($1::int[]) AND team2_id=ANY($1::int[]) AND team1_id!=team2_id
            AND NOT EXISTS(SELECT 1 FROM innings WHERE match_id=matches.id) ORDER BY id`,[teams])).rows;
        let matchId;
        if(scheduled.length){
            matchId=scheduled[randomInt(scheduled.length)].id;
            await client.query('UPDATE matches SET max_overs=COALESCE(max_overs,$2) WHERE id=$1',[matchId,rotation.max_overs]);
        }else{
            const previous=rotation.current_match_id?(await client.query('SELECT team1_id,team2_id FROM matches WHERE id=$1',[rotation.current_match_id])).rows[0]:null;
            const pairs=[];
            for(let i=0;i<teams.length;i++)for(let j=i+1;j<teams.length;j++){
                if(teams.length>2&&previous&&[previous.team1_id,previous.team2_id].includes(teams[i])&&[previous.team1_id,previous.team2_id].includes(teams[j]))continue;
                pairs.push([teams[i],teams[j]]);
            }
            const pair=pairs[randomInt(pairs.length)];if(randomInt(2))pair.reverse();
            matchId=(await client.query("INSERT INTO matches(team1_id,team2_id,venue,match_type,max_overs,auto_generated) VALUES ($1,$2,'Krikbuzz Auto Match Arena','T20',$3,TRUE) RETURNING id",[...pair,rotation.max_overs])).rows[0].id;
        }
        await controlFixtureSimulation(client,matchId,'start');
        await client.query('UPDATE match_rotation SET current_match_id=$1,started_matches=started_matches+1,updated_at=clock_timestamp() WHERE id=1',[matchId]);
        return matchId;
    });
}
