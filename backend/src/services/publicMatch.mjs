import { scoreSnapshot } from "../domain/scoring.mjs";
import { predictionWindow } from "../domain/predictions.mjs";
import { calculateMatchResult } from "./matchResult.mjs";

export function publicMatch(row, innings = []) {
    const { rng_state, game_state, tick_requested, ...match } = row;
    void rng_state; void tick_requested;
    const current = innings.find(i => i.id === row.current_innings) ||
        innings.reduce((latest, i) => !latest || Number(i.innings_number) > Number(latest.innings_number) ? i : latest, null);
    return {
        ...match, id: row.public_id || String(row.id), database_id: row.id,
        winner_team_id: row.status === "completed" ? calculateMatchResult(row, innings).winner_team_id : null,
        last_seq: Number(row.last_seq || 0),
        prediction_window: predictionWindow(row),
        cycle: game_state?.cycle || 1, innings: game_state?.innings || current?.innings_number || 1,
        display_innings: game_state?.displayInnings || current?.display_innings || 1,
        target: game_state?.target ?? null,
        score: game_state ? scoreSnapshot(game_state) : current ? {
            runs: Number(current.total_runs), wickets: Number(current.wickets),
            legalBalls: Number(current.legal_balls), overs: String(current.overs),
            runRate: Number(current.legal_balls) ? Number((Number(current.total_runs) * 6 / Number(current.legal_balls)).toFixed(2)) : 0
        } : null
    };
}
