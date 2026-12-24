import {oversText} from '../domain/scoring.mjs';

export async function inningsSummaryFacts(db,inningsId){
    const client=await db.connect();
    try{
        await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
        const row=(await client.query(`SELECT i.*,m.public_id FROM innings i JOIN matches m ON m.id=i.match_id WHERE i.id=$1`,[inningsId])).rows[0];
        if(!row||row.status!=='completed')throw new Error('SUMMARY_INNINGS_NOT_COMPLETE');
        const last=(await client.query('SELECT MAX(seq) AS seq FROM balls WHERE innings_id=$1',[inningsId])).rows[0];
        if(!last.seq)throw new Error('SUMMARY_INSUFFICIENT_FACTS');
        const facts=[{id:'score',slots:{score:`${row.total_runs}/${row.wickets}`,overs:oversText(Number(row.legal_balls))}}];
        const batters=(await client.query(`SELECT p.name,s.runs_scored,s.balls_faced FROM scorecards s JOIN players p ON p.id=s.player_id
            WHERE s.innings_id=$1 AND p.team_id=$2 ORDER BY s.runs_scored DESC,p.id`,[inningsId,row.batting_team_id])).rows;
        if(batters.length)facts.push({id:'batting',joint:batters.filter(p=>p.runs_scored===batters[0].runs_scored).length>1,
            slots:{player:batters[0].name,runs:String(batters[0].runs_scored),balls:String(batters[0].balls_faced)}});
        const overs=(await client.query(`SELECT over_number,SUM(runs_scored+extras)::int AS runs,
            COUNT(*) FILTER(WHERE extra_type IS NULL OR extra_type NOT IN ('wide','no-ball'))::int AS legal_balls
            FROM deliveries WHERE innings_id=$1 GROUP BY over_number ORDER BY runs DESC,over_number`,[inningsId])).rows;
        if(overs.length)facts.push({id:'over',joint:overs.filter(o=>o.runs===overs[0].runs).length>1,partial:overs[0].legal_balls!==6,
            slots:{over:String(overs[0].over_number),runs:String(overs[0].runs),balls:String(overs[0].legal_balls)}});
        const bowlers=(await client.query(`SELECT p.name,s.wickets_taken,s.runs_conceded FROM scorecards s JOIN players p ON p.id=s.player_id
            WHERE s.innings_id=$1 AND p.team_id=$2 ORDER BY s.wickets_taken DESC,s.runs_conceded,p.id`,[inningsId,row.bowling_team_id])).rows;
        if(bowlers[0]?.wickets_taken>0)facts.push({id:'bowling',joint:bowlers.filter(p=>p.wickets_taken===bowlers[0].wickets_taken).length>1,
            slots:{player:bowlers[0].name,wickets:String(bowlers[0].wickets_taken),conceded:String(bowlers[0].runs_conceded)}});
        const extras=(await client.query('SELECT COALESCE(SUM(extras),0)::int AS n FROM deliveries WHERE innings_id=$1',[inningsId])).rows[0];
        facts.push({id:'extras',slots:{extras:String(extras.n)}});
        if(facts.length<3)throw new Error('SUMMARY_INSUFFICIENT_FACTS');
        await client.query('COMMIT');
        return {matchId:row.match_id,publicId:row.public_id||String(row.match_id),inningsId:row.id,innings:row.innings_number,
            displayInnings:row.display_innings||row.innings_number,cycle:row.cycle_no,afterSeq:Number(last.seq),facts};
    }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}finally{client.release();}
}
