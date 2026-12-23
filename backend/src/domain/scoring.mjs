export const oversText = balls => `${Math.floor(balls / 6)}.${balls % 6}`;
export const scoreSnapshot = state => ({
    runs: state.runs, wickets: state.wickets, legalBalls: state.legalBalls,
    overs: oversText(state.legalBalls),
    runRate: state.legalBalls ? Number((state.runs * 6 / state.legalBalls).toFixed(2)) : 0
});

export function initialState({ batters, bowlers, maxOvers, seq = 0, target = null,
    innings = 1, displayInnings = 1, cycle = 1, battingTeamId, bowlingTeamId }) {
    if (!Number.isInteger(maxOvers) || maxOvers < 1 || maxOvers > 50 || batters.length !== 11 ||
        bowlers.length < 5 || new Set(batters).size !== 11 || new Set(bowlers).size !== bowlers.length) {
        throw new Error("A valid limited-overs format, 11 batters and at least five bowlers are required");
    }
    return { batters, bowlers, maxOvers, seq, target, innings, displayInnings, cycle,
        battingTeamId, bowlingTeamId, runs: 0, wickets: 0, legalBalls: 0,
        attemptsInOver: 0, striker: 0, nonStriker: 1, nextBatter: 2, freeHit: false, finished: false };
}

export function applyDelivery(state, input) {
    if (state.finished) throw new Error("Innings already finished");
    if (!Number.isSafeInteger(input.seq) || input.seq !== state.seq + 1) throw new Error("Delivery sequence must advance exactly once");
    const { batterRuns, extras, extraType, wicket, wicketType } = input;
    const integer = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;
    if (!integer(batterRuns, 6) || !integer(extras, 4) || typeof wicket !== "boolean" ||
        ![null, "wide", "no-ball", "bye", "leg-bye"].includes(extraType)) throw new Error("Invalid delivery values");
    const illegal = extraType === "wide" || extraType === "no-ball";
    if ((extraType === null && extras !== 0) ||
        (illegal && extras !== 1) ||
        (["wide", "bye", "leg-bye"].includes(extraType) && batterRuns !== 0) ||
        (["bye", "leg-bye"].includes(extraType) && extras === 0) ||
        (wicket && (extraType !== null || batterRuns !== 0 || state.freeHit ||
            !["bowled", "caught", "lbw", "stumped"].includes(wicketType))) ||
        (!wicket && wicketType !== null)) throw new Error("Unsupported delivery combination");

    const next = { ...state, seq: input.seq, runs: state.runs + batterRuns + extras,
        wickets: state.wickets + Number(wicket), legalBalls: state.legalBalls + Number(!illegal) };
    const over = Math.floor(state.legalBalls / 6) + 1;
    const delivery = state.attemptsInOver + 1;
    const overComplete = !illegal && next.legalBalls % 6 === 0;
    next.attemptsInOver = overComplete ? 0 : delivery;
    next.freeHit = extraType === "no-ball" || (state.freeHit && illegal);
    const strikerId = state.batters[state.striker];
    const bowlerId = state.bowlers[(over - 1) % state.bowlers.length];
    next.finished = next.wickets === 10 || next.legalBalls === state.maxOvers * 6 ||
        (state.target !== null && next.runs >= state.target);

    if (wicket && next.wickets < 10) { next.striker = state.nextBatter; next.nextBatter++; }
    const completedRuns = ["bye", "leg-bye"].includes(extraType) ? extras : batterRuns;
    if (!wicket && completedRuns % 2 === 1) [next.striker, next.nonStriker] = [next.nonStriker, next.striker];
    if (overComplete && !next.finished) [next.striker, next.nonStriker] = [next.nonStriker, next.striker];
    return {
        state: next, over, delivery, overComplete, isLegal: !illegal, strikerId, bowlerId,
        batting: { runs: batterRuns, balls: Number(!illegal), fours: Number(batterRuns === 4), sixes: Number(batterRuns === 6) },
        bowling: { runs: ["bye", "leg-bye"].includes(extraType) ? 0 : batterRuns + extras, wickets: Number(wicket) }
    };
}

// Seeded simulation RNG only; the persisted seed resumes after restart/rollback.
export function generateDelivery(seed, state) {
    let rngState = Number(seed) >>> 0;
    const random = () => { rngState = (Math.imul(rngState, 1664525) + 1013904223) >>> 0; return rngState / 4294967296; };
    const chance = random();
    let batterRuns = 0, extras = 0, extraType = null, wicket = false, wicketType = null;
    if (chance < 0.05) { extraType = "wide"; extras = 1; }
    else if (chance < 0.08) { extraType = "no-ball"; extras = 1; batterRuns = [0, 1, 2, 4, 6][Math.floor(random() * 5)]; }
    else if (chance < 0.12) { extraType = chance < 0.10 ? "bye" : "leg-bye"; extras = 1 + Math.floor(random() * 4); }
    else if (chance < 0.18 && !state.freeHit) { wicket = true; wicketType = ["bowled", "caught", "lbw", "stumped"][Math.floor(random() * 4)]; }
    else { batterRuns = [0, 0, 1, 1, 1, 2, 3, 4, 6][Math.floor(random() * 9)]; }
    return { rngState, input: { seq: state.seq + 1, batterRuns, extras, extraType, wicket, wicketType } };
}
