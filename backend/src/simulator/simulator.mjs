import {
    recordDelivery,
    getInningsProgress,
    getBattingPlayers,
    getBowlingPlayers,
    getBattingState,
    updateBattingState,
    initializeBattingState,
    getBowlerOvers,
    getCurrentOverBowler
} from "../services/deliveryService.mjs";

const delay = ms =>
    new Promise(resolve => setTimeout(resolve, ms));

const outcomes = [
    { runs: 0, label: "0" },
    { runs: 1, label: "1" },
    { runs: 2, label: "2" },
    { runs: 3, label: "3" },
    { runs: 4, label: "4" },
    { runs: 6, label: "6" }
];

const wicketTypes = [
    "bowled",
    "caught",
    "lbw",
    "stumped"
];

export function createSimulator({
    inningsId,
    saveBall,
    publish,
    delayMs,
    onInningsComplete
}) {
    let running = false;

    let battingPlayers = [];
    let bowlingPlayers = [];
    let currentOverNumber = null;
    let currentBowler = null;

    let strikerId = null;
    let nonStrikerId = null;
    let nextBatterIndex = 0;

    function rotateStrike() {
        const temp = strikerId;
        strikerId = nonStrikerId;
        nonStrikerId = temp;
    }

    function getBowlerLimit(matchType) {
        const limits = {
            T10: 2,
            T20: 4,
            ODI: 10,
            TEST: Infinity
        };

        return limits[matchType?.toUpperCase()] ?? Infinity;
    }

    async function selectBowler(overNumber, matchType) {

        // Continue using the same bowler during the current over
        if (currentOverNumber === overNumber && currentBowler) {
            return currentBowler;
        }

        // Check whether this over already has a bowler (simulator restart)
        const existingBowler = await getCurrentOverBowler(
            inningsId,
            overNumber
        );

        if (existingBowler) {
            currentBowler = bowlingPlayers.find(
                player =>
                    Number(player.id) === Number(existingBowler.bowler_id)
            );

            if (!currentBowler) {
                throw new Error("Existing over bowler not found in bowling squad");
            }

            currentOverNumber = overNumber;

            console.log(
                `Continuing Over ${overNumber}: ${currentBowler.name}`
            );

            return currentBowler;
        }

        // Find the bowler from the previous over
        const previousOverBowler = overNumber > 1
            ? await getCurrentOverBowler(inningsId, overNumber - 1)
            : null;

        const previousBowlerId = previousOverBowler
            ? Number(previousOverBowler.bowler_id)
            : null;

        // Get current bowling statistics
        const bowlerStats = await getBowlerOvers(inningsId);

        const maxOvers = getBowlerLimit(matchType);

        // Filter eligible bowlers
        const eligibleBowlers = bowlingPlayers.filter(player => {

            const stats = bowlerStats.find(
                item => Number(item.bowler_id) === Number(player.id)
            );

            const oversBowled = Number(stats?.overs_bowled ?? 0);

            return (
                oversBowled < maxOvers &&
                Number(player.id) !== previousBowlerId
            );
        });

        if (eligibleBowlers.length === 0) {
            throw new Error("No eligible bowler available");
        }

        // Select a random eligible bowler
        currentBowler =
            eligibleBowlers[
                Math.floor(Math.random() * eligibleBowlers.length)
            ];

        currentOverNumber = overNumber;

        console.log(
            `Over ${overNumber}: ${currentBowler.name} is bowling`
        );

        return currentBowler;
    }

    async function run() {

        // Load batting team players
        battingPlayers = await getBattingPlayers(inningsId);

        if (battingPlayers.length < 2) {
            throw new Error("At least two batting players are required");
        }

        // Load bowling team players
        bowlingPlayers = await getBowlingPlayers(inningsId);

        if (bowlingPlayers.length === 0) {
            throw new Error("No bowling team players found");
        }

        console.log(
            "Bowling players loaded:",
            bowlingPlayers.map(player => player.name)
        );

        await initializeBattingState(inningsId);

        // Load saved batting state from database
        const state = await getBattingState(inningsId);

        strikerId = Number(state.striker_id);
        nonStrikerId = Number(state.non_striker_id);
        nextBatterIndex = Number(state.next_batter_index);

        console.log("Batting state loaded:");
        console.log("Striker ID:", strikerId);
        console.log("Non-striker ID:", nonStrikerId);
        console.log("Next batter index:", nextBatterIndex);

        while (running) {
            try {
                const progress = await getInningsProgress(inningsId);

                // Stop if the match is already completed
                if (progress.match_status === "completed") {
                    console.log("Match already completed. Stopping simulator.");
                    running = false;
                    break;
                }

                // Maximum overs based on match format
                const maxOvers = {
                    T10: 10,
                    T20: 20,
                    ODI: 50
                }[progress.match_type?.toUpperCase()];

                // Handle completed overs
                if (
                    maxOvers &&
                    Number(progress.legal_balls) >= maxOvers * 6
                ) {
                    console.log(`${progress.match_type} overs completed.`);

                    running = false;

                    if (onInningsComplete) {
                        await onInningsComplete(inningsId);
                    }

                    break;
                }

                // Handle all-out innings
                if (Number(progress.wickets) >= 10) {
                    console.log("All wickets fallen. Innings completed.");

                    running = false;

                    if (onInningsComplete) {
                        await onInningsComplete(inningsId);
                    }

                    break;
                }

                const sequence = Number(progress.legal_balls) + 1;

                const ballNumber = ((sequence - 1) % 6) + 1;
                const overNumber = Math.floor((sequence - 1) / 6) + 1;

                const currentBowler = await selectBowler(
                    overNumber,
                    progress.match_type
                );

                // Generate a wide approximately 5% of the time
                const isWide = Math.random() < 0.05;

                // Generate a no-ball approximately 3% of the time
                const isNoBall = !isWide && Math.random() < 0.03;

                const isBye =
                    !isWide && !isNoBall && Math.random() < 0.02;

                const isLegBye =
                    !isWide && !isNoBall && !isBye && Math.random() < 0.02;

                const outcome =
                    outcomes[Math.floor(Math.random() * outcomes.length)];

                // Wickets cannot occur on wides or no-balls
                const isWicket =
                    !isWide && !isNoBall && Math.random() < 0.04;

                const currentStriker = strikerId;

                const wicketType = isWicket
                    ? wicketTypes[
                        Math.floor(Math.random() * wicketTypes.length)
                    ]
                    : null;

                const result = await recordDelivery({
                    innings_id: inningsId,
                    over_number: overNumber,
                    ball_number: ballNumber,
                    batter_id: currentStriker,
                    bowler_id: currentBowler.id,
                    runs_scored:
                        isWicket || isWide || isBye || isLegBye
                            ? 0
                            : outcome.runs,

                    extras:
                        isWide || isNoBall
                            ? 1
                            : isBye || isLegBye
                                ? outcome.runs
                                : 0,

                    extra_type: isWide
                        ? "wide"
                        : isNoBall
                            ? "no-ball"
                            : isBye
                                ? "bye"
                                : isLegBye
                                    ? "leg-bye"
                                    : null,
                    is_wicket: isWicket,
                    wicket_type: wicketType,
                    commentary: isWicket
                        ? `WICKET! Batter ${currentStriker} is ${wicketType}.`
                        : isWide
                            ? "Wide! 1 extra run."
                            : isNoBall
                                ? `NO BALL! ${outcome.runs} runs scored. 1 extra run.`
                                : isBye
                                    ? `BYE! ${outcome.runs} runs.`
                                    : isLegBye
                                        ? `LEG-BYE! ${outcome.runs} runs.`
                                        : `Batter ${currentStriker} scores ${outcome.runs} runs.`
                });

                if (isWicket) {

                    console.log(
                        `WICKET! Player ${currentStriker} dismissed: ${wicketType}`
                    );

                    // Select next batter
                    const nextBatter = battingPlayers[nextBatterIndex];

                    if (nextBatter) {
                        nextBatterIndex++;

                        strikerId = nextBatter.id;

                        console.log(
                            `New batter: ${nextBatter.name}`
                        );
                    }

                } else if (!isWide) {

                    // Rotate after odd batter runs
                    if (outcome.runs % 2 !== 0) {
                        rotateStrike();
                    }
                }

                // Rotate at end of over only after a legal sixth ball
                if (!isWide && !isNoBall && ballNumber === 6) {
                    rotateStrike();
                }

                // Save current batting state in PostgreSQL
                await updateBattingState(
                    inningsId,
                    strikerId,
                    nonStrikerId,
                    nextBatterIndex
                );

                const ball = {
                    type: "ball",
                    seq: sequence,
                    outcome: isWicket
                        ? "W"
                        : isWide
                            ? "WD"
                            : isNoBall
                                ? "NB"
                                : isBye
                                    ? "B"
                                    : isLegBye
                                        ? "LB"
                                        : outcome.label,
                    runs: isWicket
                        ? 0
                        : isWide
                            ? 1
                            : isNoBall
                                ? outcome.runs + 1
                                : outcome.runs,
                    isWicket,
                    wicketType,
                    overNumber,
                    ballNumber,
                    strikerId: currentStriker,
                    nextStrikerId: strikerId,
                    bowlerId: currentBowler.id,
                    bowlerName: currentBowler.name,
                    delivery: result.delivery,
                    score: result.score
                };

                const nextState = {
                    runs: Number(result.score.runs),
                    wickets: Number(result.score.wickets),
                    overs: String(result.score.overs)
                };

                await saveBall(ball, nextState);

                // Display every delivery in backend terminal
                console.log(
                    `[${overNumber}.${ballNumber}] ${ball.outcome} | ` +
                    `Runs: ${ball.runs} | ` +
                    `Score: ${nextState.runs}/${nextState.wickets}`
                );

                await publish(ball);

            } catch (error) {
                console.error("SIMULATOR ERROR:", error.message);
                running = false;
                break;
            }

            await delay(delayMs);
        }
    }

    return {
        start() {
            if (running) return;

            running = true;

            run().catch(error => {
                running = false;
                console.error("Simulator failed:", error);
            });
        },

        stop() {
            running = false;
        },

        isRunning() {
            return running;
        }
    };
}
