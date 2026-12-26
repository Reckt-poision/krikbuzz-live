const DEMO_KEY='krikbuzz.public.demo.v1',BALLS_KEY='krikbuzz.public.balls.v1';
const pick=(value,keys)=>Object.fromEntries(keys.filter(key=>value?.[key]!==undefined).map(key=>[key,value[key]]));
const score=value=>pick(value,['runs','wickets','legalBalls','overs','runRate']);
const validScore=value=>value&&['runs','wickets','legalBalls'].every(key=>Number.isSafeInteger(value[key])&&value[key]>=0)&&value.wickets<=10;
const validSeq=value=>Number.isSafeInteger(value)&&value>=0;
export function savePublicDemo(state,storage=globalThis.localStorage){
  if(!state.match||state.cached||!validSeq(state.match.last_seq)||!validScore(state.match.score))return;
  const match=pick(state.match,['id','database_id','team1_id','team2_id','team1_name','team2_name','match_type','venue','last_seq','current_innings','innings','display_innings','cycle','target']);
  match.score=score(state.match.score);match.status='cached';
  const sc=state.scorecard;
  const scorecard=sc?{...pick(sc,['innings_id','batting_team_id','bowling_team_id']),summary:pick(sc.summary,['total_runs','wickets','legal_balls','overs','run_rate','total_extras']),
    scorecard:sc.scorecard?.map(player=>pick(player,['player_id','player_name','team_id','role','runs_scored','balls_faced','fours','sixes','wickets_taken','runs_conceded','overs','economy','dismissal_type','bowler_name']))}:null;
  try{storage.setItem(DEMO_KEY,JSON.stringify({version:1,match,scorecard,currentBall:pick(state.currentBall,['overNumber','ballNumber','outcome','runs','isWicket']),currentBowler:state.currentBowler,lastUpdate:state.lastUpdate}));}catch{/* Storage can be unavailable or full; live delivery remains usable. */}
}
export function readPublicDemo(storage=globalThis.localStorage){
  try{
    const raw=storage.getItem(DEMO_KEY);if(!raw||raw.length>250000)return null;
    const value=JSON.parse(raw);
    if(value.version!==1||value.match?.id!=='demo'||!validSeq(value.match.last_seq)||!validScore(value.match.score)||!Number.isFinite(value.lastUpdate))return null;
    return {...value,match:{...value.match,status:'cached'},cached:true,producer:null,connectionState:'offline',error:''};
  }catch{return null;}
}
export function saveRecentBalls(balls,storage=globalThis.localStorage){
  const recent=balls.filter(ball=>validSeq(ball.seq)&&validScore(ball.score)).slice(-40).map(ball=>({...pick(ball,['seq','innings','over','delivery','outcome','commentary','commentarySource','commentaryGeneration']),score:score(ball.score)}));
  try{storage.setItem(BALLS_KEY,JSON.stringify(recent));}catch{/* Optional public history cache. */}
}
export function readRecentBalls(storage=globalThis.localStorage){
  try{const raw=storage.getItem(BALLS_KEY);if(!raw||raw.length>100000)return [];const balls=JSON.parse(raw);return Array.isArray(balls)?balls.filter(ball=>validSeq(ball.seq)&&validScore(ball.score)).slice(-40):[];}catch{return [];}
}
