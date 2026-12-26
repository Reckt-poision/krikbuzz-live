// Only these unambiguous, built-in questions bypass intent classification.
// Answers still come from the same repeatable-read SQL snapshot, never literals.
const groups={
 score:['what is the score','what is the current score','how many runs have been scored'],
 top_scorer:['who is the top scorer'],
 run_rate:['what is the run rate','what is the current run rate'],
 wickets:['how many wickets have fallen'],
 over:['how many overs have been bowled'],
 extras:['how many extras are there','how many extras have been conceded'],
 balls_remaining:['how many legal balls remain'],
 legal_balls:['how many legal deliveries have been bowled'],
 most_sixes:['who has hit the most sixes'],
 boundaries:['who has hit the most boundaries'],
 bowling_leader:['who took the most wickets','who is the leading wicket taker'],
 partnership:['what is the current partnership'],
 last_over:['what happened in the last over','how many runs were scored in the last completed over'],
 previous_delivery:['what happened on the previous delivery']
};
const known=new Map(Object.entries(groups).flatMap(([intent,questions])=>questions.map(q=>[q,intent])));
export function directMatchIntent(question){
 if(typeof question!=='string')return null;
 return known.get(question.trim().toLowerCase().replace(/[?!.]+$/,'').replace(/\s+/g,' '))||null;
}
