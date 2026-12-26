const KEY='krikbuzz.public.fixtures.v1';
const pick=(value,keys)=>Object.fromEntries(keys.filter(key=>value?.[key]!==undefined).map(key=>[key,value[key]]));
export function cachedFixtures(storage=globalThis.localStorage){
  try{const raw=storage.getItem(KEY);if(!raw||raw.length>500000)return [];const entries=JSON.parse(raw);return Array.isArray(entries)?entries.filter(entry=>/^\d+$/.test(entry.match?.id)&&Number.isFinite(entry.savedAt)&&entry.card?.summary&&Array.isArray(entry.card.scorecard)).slice(0,5):[];}catch{return [];}
}
export function saveFixture(match,card,balls,storage=globalThis.localStorage,updatedAt=Date.now()){
  if(!card||!match?.simulation_managed||card.innings_id!==match.current_innings)return;
  const clean=pick(match,['id','database_id','team1_name','team2_name','team1_id','team2_id','venue','match_type','max_overs','current_innings','last_seq','display_innings','simulation_managed']);
  clean.status='cached';clean.cached=true;clean.simulation_enabled=false;clean.score={runs:Number(card.summary.total_runs),wickets:Number(card.summary.wickets),legalBalls:Number(card.summary.legal_balls),overs:String(card.summary.overs),runRate:Number(card.summary.run_rate)};
  const record={match:clean,savedAt:updatedAt,card:{...pick(card,['innings_id','batting_team_id','bowling_team_id']),summary:pick(card.summary,['total_runs','wickets','legal_balls','overs','run_rate','total_extras']),
    scorecard:card.scorecard.map(player=>pick(player,['player_id','player_name','team_id','role','runs_scored','balls_faced','fours','sixes','strike_rate','wickets_taken','runs_conceded','balls_bowled','overs_bowled','economy_rate','dismissal_type','bowler_name'])),
    extras:pick(card.extras,['total_extras','wides','no_balls','byes','leg_byes']),fall_of_wickets:card.fall_of_wickets.map(w=>pick(w,['wicket_number','team_score','player_name','over_number','ball_number']))},
    balls:balls.slice(-12).map(ball=>pick(ball,['seq','outcome','runs','wicket']))};
  try{storage.setItem(KEY,JSON.stringify([record,...cachedFixtures(storage).filter(entry=>entry.match.id!==clean.id)].slice(0,5)));}catch{/* Optional public-only offline snapshot. */}
}
