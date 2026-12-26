export const refusal = "I can't answer that from the available match data.";
import {friendlyReplies} from './matchConversation.mjs';
export const intents = ['score','top_scorer','run_rate','wickets','over','extras','recent','previous_delivery','legal_balls','most_sixes','target','balls_remaining','boundaries','bowling_leader','partnership','last_over','highest_over','result',...Object.keys(friendlyReplies),'unsupported'];
export const intentHelp={previous_delivery:'Exactly the most recent stored ball, including batter, outcome and sequence; not a list of recent deliveries.',legal_balls:'Integer count of legal deliveries already bowled; not overs and not balls remaining.',most_sixes:'Only batters with the most sixes; not combined boundaries.',balls_remaining:'Legal balls remaining in the current innings format.',boundaries:'Current innings boundary totals and batters with the most fours plus sixes.',bowling_leader:'Bowlers with the most credited wickets in the current innings.',partnership:'Current batting partnership since the last wicket, including extras.',last_over:'The last fully completed over in the current innings, not the last six attempted deliveries.'};
export function commentaryChoices(ball) {
    const score=`${ball.score.runs}/${ball.score.wickets} after ${ball.score.overs} overs`;
    const action=ball.wicket ? `${ball.striker} is dismissed (${ball.wicketType})`
        : ball.extraType ? `${ball.striker}'s delivery adds ${ball.runs} runs including ${ball.extras} ${ball.extraType} extras`
        : `${ball.striker} scores ${ball.batterRuns} runs`;
    return [`${action}; the score is ${score}.`,`${action}, taking the score to ${score}.`];
}
export function validateChoice(result, choices) {
    if (!result || typeof result.text!=='string' || !choices.includes(result.text)) throw new Error('AI_UNGROUNDED_OUTPUT');
    return result.text;
}
