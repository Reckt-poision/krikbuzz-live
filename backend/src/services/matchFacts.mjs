import {refusal} from '../domain/grounding.mjs';

// A coherent, read-only snapshot. Models never produce SQL or choose table names.
export async function matchFacts(db, id, intent) {
    const client=await db.connect();
    try{
        await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
        const match=(await client.query('SELECT * FROM matches WHERE public_id=$1 OR id::text=$1',[id])).rows[0];
        if(!match){await client.query('COMMIT');return null;}
        const innings=(await client.query('SELECT * FROM innings WHERE match_id=$1 ORDER BY innings_number DESC LIMIT 1',[match.id])).rows[0];
        const seq=Number(match.last_seq),scope=`Current innings ${innings?.innings_number||1}`;
        let text=refusal;
        if(innings){
            const balls=Number(innings.legal_balls),runs=Number(innings.total_runs),wickets=Number(innings.wickets);
            const overs=`${Math.floor(balls/6)}.${balls%6}`;
            const maxOvers=Number(match.max_overs||({T10:10,T20:20,ODI:50}[String(match.match_type).toUpperCase()])||0);
            const remaining=wickets===10||innings.status==='completed'?0:Math.max(0,maxOvers*6-balls);
            if(intent==='score')text=`${scope}: ${runs}/${wickets} after ${overs} overs.`;
            if(intent==='run_rate')text=`${scope}: run rate ${(balls?runs*6/balls:0).toFixed(2)}.`;
            if(intent==='wickets')text=`${scope}: ${wickets} wickets lost.`;
            if(intent==='over')text=`${scope}: ${overs} legal overs completed.`;
            if(intent==='legal_balls')text=`${scope}: ${balls} legal deliveries bowled.`;
            if(intent==='previous_delivery'){
                const last=(await client.query('SELECT seq,payload FROM balls WHERE innings_id=$1 ORDER BY seq DESC LIMIT 1',[innings.id])).rows[0];
                if(last){const b=last.payload;text=`${scope}: previous delivery #${last.seq}, ${b.striker} facing ${b.bowler}: ${b.outcome}; ${b.runs} runs${b.wicket?' and a wicket':''}.`;}
            }
            if(intent==='most_sixes'){
                const leaders=(await client.query(`SELECT p.name,s.sixes FROM scorecards s JOIN players p ON p.id=s.player_id
                    WHERE s.innings_id=$1 AND p.team_id=$2 ORDER BY s.sixes DESC,p.id`,[innings.id,innings.batting_team_id])).rows;
                const best=Number(leaders[0]?.sixes||0);
                text=best?`${scope}: ${leaders.filter(p=>Number(p.sixes)===best).map(p=>p.name).join(', ')} ${leaders.filter(p=>Number(p.sixes)===best).length>1?'have':'has'} the most sixes with ${best} ${best===1?'six':'sixes'}.`:`${scope}: no sixes have been hit yet.`;
            }
            if(intent==='top_scorer'){
                const leaders=(await client.query(`SELECT p.name,s.runs_scored FROM scorecards s JOIN players p ON p.id=s.player_id
                    WHERE s.innings_id=$1 AND p.team_id=$2 AND (s.balls_faced>0 OR s.runs_scored>0)
                    ORDER BY s.runs_scored DESC,p.id`,[innings.id,innings.batting_team_id])).rows;
                if(leaders.length){const top=leaders.filter(p=>p.runs_scored===leaders[0].runs_scored);text=`${scope}: ${top.map(p=>p.name).join(', ')} ${top.length>1?'are joint top scorers':'is the top scorer'} with ${leaders[0].runs_scored} runs.`;}
            }
            if(intent==='extras'){const row=(await client.query('SELECT COALESCE(SUM(extras),0)::int AS n FROM deliveries WHERE innings_id=$1',[innings.id])).rows[0];text=`${scope}: ${row.n} extras.`;}
            if(intent==='recent'){const recent=(await client.query('SELECT payload FROM balls WHERE innings_id=$1 ORDER BY seq DESC LIMIT 6',[innings.id])).rows.reverse();if(recent.length)text=`${scope}, recent deliveries: ${recent.map(r=>r.payload.outcome).join(', ')}.`;}
            if(intent==='target'&&innings.target!==null)text=`${scope}: target ${innings.target}; ${Math.max(0,innings.target-runs)} runs required${maxOvers?` from ${remaining} legal balls`:''}.`;
            if(intent==='balls_remaining'&&maxOvers)text=`${scope}: ${remaining} legal balls remain available in the innings.`;
            if(intent==='boundaries'){
                const leaders=(await client.query(`SELECT p.name,s.fours,s.sixes,(s.fours+s.sixes)::int AS boundaries FROM scorecards s
                    JOIN players p ON p.id=s.player_id WHERE s.innings_id=$1 AND p.team_id=$2 ORDER BY boundaries DESC,p.id`,[innings.id,innings.batting_team_id])).rows;
                const total=leaders.reduce((sum,p)=>({fours:sum.fours+Number(p.fours),sixes:sum.sixes+Number(p.sixes)}),{fours:0,sixes:0});
                text=`${scope}: ${total.fours} ${total.fours===1?'four':'fours'} and ${total.sixes} ${total.sixes===1?'six':'sixes'}.`;
                if(leaders[0]?.boundaries>0)text+=` Most boundaries: ${leaders.filter(p=>p.boundaries===leaders[0].boundaries).map(p=>`${p.name} (${p.boundaries})`).join(', ')}.`;
            }
            if(intent==='bowling_leader'){
                const leaders=(await client.query(`SELECT p.name,s.wickets_taken FROM scorecards s JOIN players p ON p.id=s.player_id
                    WHERE s.innings_id=$1 AND p.team_id=$2 ORDER BY s.wickets_taken DESC,p.id`,[innings.id,innings.bowling_team_id])).rows;
                text=leaders[0]?.wickets_taken>0?`${scope}: most credited bowler wickets, ${leaders.filter(p=>p.wickets_taken===leaders[0].wickets_taken).map(p=>p.name).join(', ')} with ${leaders[0].wickets_taken}.`:`${scope}: no credited bowler wickets yet.`;
            }
            if(intent==='partnership'&&innings.status!=='completed'&&wickets<10){
                const partners=(await client.query(`SELECT p.name FROM innings_batting_state b JOIN players p ON p.id=b.striker_id OR p.id=b.non_striker_id WHERE b.innings_id=$1 ORDER BY p.id`,[innings.id])).rows;
                if(partners.length===2){
                    const row=(await client.query(`SELECT COALESCE(SUM(runs_scored+extras),0)::int AS runs,
                        COUNT(*) FILTER(WHERE extra_type IS NULL OR extra_type NOT IN ('wide','no-ball'))::int AS legal_balls
                        FROM deliveries WHERE innings_id=$1 AND id>COALESCE((SELECT MAX(id) FROM deliveries WHERE innings_id=$1 AND is_wicket),0)`,[innings.id])).rows[0];
                    text=`${scope}: current partnership, ${partners.map(p=>p.name).join(' and ')}, ${row.runs} runs from ${row.legal_balls} legal balls since the last wicket${wickets===0?' (opening partnership)':''}.`;
                }
            }
            if(intent==='last_over'){
                const completed=(await client.query("SELECT payload FROM balls WHERE innings_id=$1 AND payload->>'overComplete'='true' ORDER BY seq DESC LIMIT 1",[innings.id])).rows[0];
                if(completed){
                    const deliveries=(await client.query("SELECT payload FROM balls WHERE innings_id=$1 AND (payload->>'over')::int=$2 ORDER BY seq",[innings.id,completed.payload.over])).rows.map(row=>row.payload);
                    const wickets=deliveries.filter(b=>b.wicket).length;
                    text=`${scope}: last completed over ${completed.payload.over}, ${deliveries.reduce((n,b)=>n+b.runs,0)} runs and ${wickets} ${wickets===1?'wicket':'wickets'} from ${deliveries.filter(b=>b.isLegal).length} legal balls. Deliveries: ${deliveries.map(b=>b.outcome).join(', ')}.`;
                }else text=`${scope}: no completed over is stored yet.`;
            }
            if(intent==='highest_over'){
                const rows=(await client.query(`SELECT over_number,SUM(runs_scored+extras)::int AS runs FROM deliveries
                    WHERE innings_id=$1 GROUP BY over_number ORDER BY runs DESC,over_number`,[innings.id])).rows;
                if(rows.length)text=`${scope}: highest scoring over${rows.filter(r=>r.runs===rows[0].runs).length>1?'s':''} ${rows.filter(r=>r.runs===rows[0].runs).map(r=>r.over_number).join(', ')} with ${rows[0].runs} runs (including any partial current over).`;
            }
            if(intent==='result'){
                const result=(await client.query('SELECT c.result,t.name,c.cycle_no FROM demo_cycles c LEFT JOIN teams t ON t.id=c.winner_team_id WHERE c.match_id=$1 ORDER BY cycle_no DESC LIMIT 1',[match.id])).rows[0];
                if(result)text=`Last completed cycle ${result.cycle_no}: ${result.name?result.name+' — ':''}${result.result}.`;
            }
        }
        await client.query('COMMIT');return {seq,choices:[text]};
    }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}finally{client.release();}
}
