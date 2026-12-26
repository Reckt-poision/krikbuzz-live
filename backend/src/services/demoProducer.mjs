import { initialState, applyDelivery, generateDelivery, scoreSnapshot } from "../domain/scoring.mjs";
import { applyPredictionDelivery, emitMatchEvent, predictionWindow } from "./predictions.mjs";

const lockNamespace = 836242;

function bowlingSquad(players,teamId){
    const squad=players.filter(p=>p.team_id===teamId).slice(0,11);
    const preferred=squad.filter(p=>['bowler','all-rounder'].includes(String(p.role).toLowerCase()));
    return [...preferred,...squad.filter(p=>!preferred.includes(p)).slice(0,Math.max(0,5-preferred.length))].map(p=>p.id);
}
async function newState(client, match, { innings, displayInnings, cycle, seq, target = null, firstInningsId }) {
    const firstTeam = cycle % 2 === 1 ? match.team1_id : match.team2_id;
    const otherTeam = firstTeam === match.team1_id ? match.team2_id : match.team1_id;
    const battingTeamId = displayInnings === 1 ? firstTeam : otherTeam;
    const bowlingTeamId = displayInnings === 1 ? otherTeam : firstTeam;
    const players = (await client.query("SELECT id,name,team_id,role FROM players WHERE team_id=ANY($1::int[]) ORDER BY id", [[battingTeamId, bowlingTeamId]])).rows;
    const state = initialState({
        batters: players.filter(p => p.team_id === battingTeamId).slice(0,11).map(p => p.id),
        bowlers: bowlingSquad(players,bowlingTeamId),
        maxOvers: match.max_overs || 5, innings, displayInnings, cycle, seq, target, battingTeamId, bowlingTeamId
    });
    let row;
    if (innings === 1) {
        row = (await client.query("SELECT * FROM innings WHERE match_id=$1 AND innings_number=1 FOR UPDATE", [match.id])).rows[0];
        if(!row&&match.simulation_managed)row=(await client.query('INSERT INTO innings(match_id,batting_team_id,bowling_team_id,innings_number,display_innings) VALUES ($1,$2,$3,1,1) RETURNING *',[match.id,battingTeamId,bowlingTeamId])).rows[0];
        if (!row || Number(row.total_runs) !== 0 || Number(row.legal_balls) !== 0 || Number(row.wickets) !== 0) {
            throw new Error("Demo initialization requires its empty seeded innings; existing scores were preserved");
        }
    } else {
        row = (await client.query(`INSERT INTO innings(match_id,batting_team_id,bowling_team_id,innings_number,cycle_no,display_innings,target)
            VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [match.id, battingTeamId, bowlingTeamId, innings, cycle, displayInnings, target])).rows[0];
    }
    return { ...state, inningsId: row.id, firstInningsId: displayInnings === 1 ? row.id : firstInningsId };
}

// Only the advisory-lock owner may call this. The complete ball is one transaction.
export async function appendDemoBall(client, matchId) {
    await client.query("BEGIN");
    try {
        const owner = await client.query(`SELECT EXISTS (SELECT 1 FROM pg_locks WHERE locktype='advisory'
            AND pid=pg_backend_pid() AND classid=$1::oid AND objid=$2::oid AND granted) AS owned`, [lockNamespace, matchId]);
        if (!owner.rows[0].owned) throw new Error("Demo producer ownership is required");
        const match = (await client.query("SELECT * FROM matches WHERE id=$1 AND (public_id='demo' OR simulation_managed) FOR UPDATE", [matchId])).rows[0];
        if (!match) throw new Error("Seeded demo match not found");
        if(match.public_id!=='demo'&&(!match.simulation_enabled||match.status!=='live')){await client.query('COMMIT');return null;}
        const publicId=match.public_id||String(match.id);
        let state = match.game_state || await newState(client, match, { innings: 1, displayInnings: 1, cycle: 1, seq: Number(match.last_seq) });
        if (state.seq !== Number(match.last_seq)) throw new Error("Stored demo sequence and scoring state disagree");
        const generated = generateDelivery(match.rng_state, state);
        const reduced = applyDelivery(state, generated.input);
        const next = reduced.state;
        const input = generated.input;
        await applyPredictionDelivery(client, match, state, next, input, reduced.over, reduced.overComplete);
        const score = scoreSnapshot(next);
        const names = (await client.query("SELECT id,name FROM players WHERE id=ANY($1::int[])", [[reduced.strikerId, reduced.bowlerId]])).rows;
        const striker = names.find(p => p.id === reduced.strikerId)?.name;
        const bowler = names.find(p => p.id === reduced.bowlerId)?.name;
        if (!striker || !bowler) throw new Error("Demo player not found");
        const commentary = input.wicket ? `${striker} is ${input.wicketType}.`
            : `${striker}: ${input.batterRuns + input.extras} runs${input.extraType ? ` (${input.extraType})` : ""}.`;
        const delivery = (await client.query(`INSERT INTO deliveries(innings_id,over_number,ball_number,batter_id,bowler_id,
            runs_scored,extras,extra_type,is_wicket,wicket_type,commentary)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
        [state.inningsId, reduced.over, reduced.delivery, reduced.strikerId, reduced.bowlerId,
            input.batterRuns, input.extras, input.extraType, input.wicket, input.wicketType, commentary])).rows[0];
        await client.query(`UPDATE innings SET total_runs=$2,wickets=$3,legal_balls=$4,overs=$5,
            status=$6,ended_at=CASE WHEN $7 THEN clock_timestamp() ELSE NULL END WHERE id=$1`,
        [state.inningsId, next.runs, next.wickets, next.legalBalls, score.overs, next.finished ? "completed" : "in_progress", next.finished]);
        await client.query(`INSERT INTO scorecards(innings_id,player_id,runs_scored,balls_faced,fours,sixes)
            VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (innings_id,player_id) DO UPDATE SET
            runs_scored=scorecards.runs_scored+EXCLUDED.runs_scored,balls_faced=scorecards.balls_faced+EXCLUDED.balls_faced,
            fours=scorecards.fours+EXCLUDED.fours,sixes=scorecards.sixes+EXCLUDED.sixes`,
        [state.inningsId, reduced.strikerId, reduced.batting.runs, reduced.batting.balls, reduced.batting.fours, reduced.batting.sixes]);
        await client.query(`INSERT INTO scorecards(innings_id,player_id,runs_conceded,wickets_taken)
            VALUES ($1,$2,$3,$4) ON CONFLICT (innings_id,player_id) DO UPDATE SET
            runs_conceded=scorecards.runs_conceded+EXCLUDED.runs_conceded,wickets_taken=scorecards.wickets_taken+EXCLUDED.wickets_taken`,
        [state.inningsId, reduced.bowlerId, reduced.bowling.runs, reduced.bowling.wickets]);
        await client.query(`INSERT INTO innings_batting_state(innings_id,striker_id,non_striker_id,next_batter_index)
            VALUES ($1,$2,$3,$4) ON CONFLICT (innings_id) DO UPDATE SET
            striker_id=EXCLUDED.striker_id,non_striker_id=EXCLUDED.non_striker_id,next_batter_index=EXCLUDED.next_batter_index,updated_at=NOW()`,
        [state.inningsId, next.batters[next.striker], next.batters[next.nonStriker], next.nextBatter]);

        const occurredAt = new Date().toISOString();
        const payload = {
            type: "ball", matchId: publicId, seq: next.seq, innings: state.innings, inningsId: state.inningsId,
            displayInnings: state.displayInnings, cycle: state.cycle,
            battingTeamId: state.battingTeamId, bowlingTeamId: state.bowlingTeamId,
            over: reduced.over, delivery: reduced.delivery, overNumber: reduced.over, ballNumber: reduced.delivery,
            runs: input.batterRuns + input.extras, batterRuns: input.batterRuns, extras: input.extras,
            extraType: input.extraType, isLegal: reduced.isLegal, wicket: input.wicket, isWicket: input.wicket,
            wicketType: input.wicketType, striker, strikerId: reduced.strikerId, bowler, bowlerName: bowler,
            bowlerId: reduced.bowlerId, score, target: state.target,
            outcome: input.wicket ? "W" : ({ wide: "WD", "no-ball": "NB", bye: "B", "leg-bye": "LB" }[input.extraType] || String(input.batterRuns)),
            overComplete: reduced.overComplete, inningsComplete: next.finished,
            commentary, commentarySource: "fallback", occurredAt
        };
        const ball = (await client.query(`INSERT INTO balls(match_id,innings_id,delivery_id,seq,payload,occurred_at)
            VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`, [match.id, state.inningsId, delivery.id, next.seq, payload, occurredAt])).rows[0];
        await client.query("INSERT INTO outbox(event_type,match_id,ball_seq,payload) VALUES ('ball',$1,$2,$3)", [match.id, next.seq, payload]);
        await client.query("INSERT INTO ai_jobs(job_type,ball_id) VALUES ('commentary',$1)", [ball.id]);
        if(next.finished)await client.query("INSERT INTO ai_jobs(job_type,ball_id) VALUES ('innings_summary',$1) ON CONFLICT DO NOTHING",[ball.id]);

        state = next;
        let winner=null;
        const completed=match.public_id!=='demo'&&next.finished&&next.displayInnings===2;
        if (next.finished) {
            if (next.displayInnings === 2) {
                const firstRuns = next.target - 1;
                winner = next.runs > firstRuns ? next.battingTeamId : next.runs < firstRuns ? next.bowlingTeamId : null;
                const result = winner === null ? "Match tied" : winner === next.battingTeamId
                    ? `Won by ${10 - next.wickets} wickets` : `Won by ${firstRuns - next.runs} runs`;
                await client.query(`INSERT INTO demo_cycles(match_id,cycle_no,first_innings,second_innings,winner_team_id,result)
                    VALUES ($1,$2,$3,$4,$5,$6)`, [match.id, next.cycle, next.firstInningsId, next.inningsId, winner, result]);
            }
            if(!completed)state = await newState(client, match, {
                innings: next.innings + 1, displayInnings: next.displayInnings === 1 ? 2 : 1,
                cycle: next.cycle + Number(next.displayInnings === 2), seq: next.seq,
                target: next.displayInnings === 1 ? next.runs + 1 : null, firstInningsId: next.firstInningsId
            });
        }
        await client.query(`UPDATE matches SET status=$7,winner_team_id=$8,last_seq=$2,game_state=$3,
            rng_state=$4,current_innings=$5,producer_heartbeat_at=clock_timestamp(),tick_requested=FALSE,
            simulation_enabled=CASE WHEN $9 THEN FALSE ELSE simulation_enabled END,
            max_ball_gap_ms=GREATEST(max_ball_gap_ms,COALESCE(EXTRACT(EPOCH FROM ($6::timestamptz-last_ball_at))*1000,0)::int),
            last_ball_at=$6 WHERE id=$1`, [match.id, next.seq, state, generated.rngState, state.inningsId, occurredAt,completed?'completed':'live',winner,completed]);
        const window = predictionWindow({ ...match, status: completed?'completed':'live', game_state: state });
        if (JSON.stringify(window) !== JSON.stringify(predictionWindow(match))) {
            await emitMatchEvent(client, match.id, next.seq, { type: "prediction_window", matchId: publicId,
                ...(window || { innings: state.innings, over: null, status: "closed" }), window });
        }
        await client.query("COMMIT");
        return payload;
    } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
    }
}

export async function openProducer(db,matchId=null) {
    const client = await db.connect();
    let lost = null;
    const onError = error => { lost = error; };
    client.on("error", onError);
    try {
        const match = (await client.query(matchId===null?"SELECT id FROM matches WHERE public_id='demo'":"SELECT id FROM matches WHERE id=$1 AND simulation_managed",matchId===null?[]:[matchId])).rows[0];
        if (!match) throw new Error("Run db:setup before starting the demo producer");
        const acquired = await client.query("SELECT pg_try_advisory_lock($1,$2) AS owned", [lockNamespace, match.id]);
        if (!acquired.rows[0].owned) {
            client.removeListener("error", onError);
            client.release();
            return null;
        }
        return {
            client, matchId: match.id,
            async step() { if (lost) throw lost; return appendDemoBall(client, match.id); },
            async close() {
                try { if (!lost) await client.query("SELECT pg_advisory_unlock($1,$2)", [lockNamespace, match.id]); }
                finally { client.removeListener("error", onError); client.release(Boolean(lost)); }
            }
        };
    } catch (error) { client.removeListener("error", onError); client.release(true); throw error; }
}
