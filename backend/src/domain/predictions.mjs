export const buckets = ["0-5", "6-10", "11+"];
export const runsBucket = runs => {
    if (!Number.isSafeInteger(runs) || runs < 0) throw new Error("Invalid over runs");
    return runs <= 5 ? buckets[0] : runs <= 10 ? buckets[1] : buckets[2];
};
export function predictionPoints(predicted, actual) {
    if (!buckets.includes(predicted) || !buckets.includes(actual)) throw new Error("Invalid bucket");
    const distance = Math.abs(buckets.indexOf(predicted) - buckets.indexOf(actual));
    return distance === 0 ? 10 : distance === 1 ? 3 : 0;
}
export function predictionWindow(match) {
    if ((match.public_id !== "demo"&&!match.simulation_managed) || ["completed", "cancelled"].includes(match.status)) return null;
    const state = match.game_state;
    const over = state ? Math.floor(state.legalBalls / 6) + 1 + Number(state.attemptsInOver > 0) : 1;
    if (over > (state?.maxOvers || match.max_overs || 5) || state?.finished) return null;
    return { innings: state?.innings || 1, over, status: "open", buckets };
}
