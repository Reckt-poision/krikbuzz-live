// Fake provider outputs for fault/concurrency tests only. Production receives
// no prewritten alternatives; Gemini authors its own source-bound sentence.
export function fakeCommentary(kind,variant=0){
    const templates={
        runs:`{batter} ${variant?'adds':'scores'} {batterRuns} runs; the score is {score} after {overs} overs.`,
        dot:`{batter} ${variant?'plays':'faces'} a dot ball; the score is {score} after {overs} overs.`,
        wicket:`{batter} ${variant?'is out':'is dismissed'} ({dismissal}); the score is {score} after {overs} overs.`,
        extras:`{batter} ${variant?'receives':'faces'} a {extraType}; the delivery adds {deliveryRuns} runs; the score is {score} after {overs} overs.`
    };
    return {template:templates[kind]};
}
