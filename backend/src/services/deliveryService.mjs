import pool from "../config/db.mjs";

const getMaxLegalBalls = (matchType) => {
    const limits = {
        "T10": 60,
        "T20": 120,
        "ODI": 300,
        "TEST": null
    };

    return limits[matchType?.toUpperCase()] ?? null;
};

export const recordDelivery = async (data) => {
    const client = await pool.connect();
    let transactionStarted = false;

    try {
        const managed = await client.query(`SELECT m.public_id,m.simulation_managed FROM innings i
            JOIN matches m ON m.id=i.match_id WHERE i.id=$1`, [data.innings_id]);
        if (managed.rows[0]?.public_id === "demo"||managed.rows[0]?.simulation_managed) throw new Error("Demo state is managed by its producer");
        const {
            innings_id,
            over_number,
            ball_number,
            batter_id,
            bowler_id,
            runs_scored = 0,
            extras = 0,
            extra_type = null,
            is_wicket = false,
            wicket_type = null,
            commentary = null
        } = data;

        await client.query("BEGIN");
        transactionStarted = true;

        const inningsResult = await client.query(
            "SELECT * FROM innings WHERE id = $1 FOR UPDATE",
            [innings_id]
        );

        if (!inningsResult.rows.length) {
            throw new Error("Innings not found");
        }

        const innings = inningsResult.rows[0];

        const matchResult = await client.query(
            `SELECT
                m.id,
                m.match_type,
                m.status,
                first_innings.total_runs AS first_innings_runs
             FROM matches m
             LEFT JOIN innings first_innings
                ON first_innings.match_id = m.id
                AND first_innings.innings_number = 1
             WHERE m.id = $1
             FOR UPDATE OF m`,
            [innings.match_id]
        );

        if (!matchResult.rows.length) {
            throw new Error("Match not found");
        }

        const match = matchResult.rows[0];

        if (match.status === "completed") {
            throw new Error("Match already completed");
        }

        if (Number(innings.innings_number) === 2) {
            const firstInningsResult = await client.query(
                `SELECT wickets, legal_balls
                 FROM innings
                 WHERE match_id = $1
                 AND innings_number = 1`,
                [innings.match_id]
            );

            if (!firstInningsResult.rows.length) {
                throw new Error("First innings not found");
            }

            const firstInnings = firstInningsResult.rows[0];

            const firstInningsCompleted =
                Number(firstInnings.wickets) >= 10 ||
                (
                    getMaxLegalBalls(match.match_type) !== null &&
                    Number(firstInnings.legal_balls) >=
                        getMaxLegalBalls(match.match_type)
                );

            if (!firstInningsCompleted) {
                throw new Error("First innings not completed");
            }
        }

        const playersResult = await client.query(
            `SELECT id, team_id
             FROM players
             WHERE id = ANY($1::int[])`,
            [[batter_id, bowler_id]]
        );

        const players = playersResult.rows;

        if (
            players.length !== 2 ||
            !players.some(p =>
                Number(p.id) === Number(batter_id) &&
                Number(p.team_id) === Number(innings.batting_team_id)
            ) ||
            !players.some(p =>
                Number(p.id) === Number(bowler_id) &&
                Number(p.team_id) === Number(innings.bowling_team_id)
            )
        ) {
            throw new Error("Invalid batter or bowler for this innings");
        }

        const type = extra_type?.toLowerCase() ?? null;

        const isWide = type === "wide";
        const isNoBall = type === "no-ball" || type === "noball";

        const isBye = type === "bye";
        const isLegBye = type === "leg-bye" || type === "legbye";

        const legalBall = !isWide && !isNoBall;

        // Total runs added to the team
        const totalRuns = Number(runs_scored) + Number(extras);

        // Runs credited to batter
        const batterRuns = isWide || isBye || isLegBye
            ? 0
            : Number(runs_scored);

        // Runs charged to bowler
        const bowlerRuns = isBye || isLegBye
            ? 0
            : totalRuns;

        const deliveryResult = await client.query(
            `INSERT INTO deliveries (
                innings_id, over_number, ball_number,
                batter_id, bowler_id, runs_scored,
                extras, extra_type, is_wicket,
                wicket_type, commentary
            )
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
            RETURNING *`,
            [
                innings_id, over_number, ball_number,
                batter_id, bowler_id, runs_scored,
                extras, extra_type, is_wicket,
                wicket_type, commentary
            ]
        );

        const updatedInnings = await client.query(
            `UPDATE innings
             SET total_runs = total_runs + $1,
                 wickets = wickets + $2,
                 legal_balls = legal_balls + $3,
                 overs = FLOOR((legal_balls + $3) / 6)
                        + MOD(legal_balls + $3, 6) / 10.0
             WHERE id = $4
             RETURNING *`,
            [
                totalRuns,
                is_wicket ? 1 : 0,
                legalBall ? 1 : 0,
                innings_id
            ]
        );

        const currentScore = updatedInnings.rows[0];

        let matchCompleted = false;
        let winnerTeamId = null;
        let resultMessage = null;

        const maxLegalBalls = getMaxLegalBalls(match.match_type);

        const firstInningsRuns = Number(match.first_innings_runs);

        const target = firstInningsRuns + 1;

        const isSecondInnings = Number(innings.innings_number) === 2;

        if (isSecondInnings) {
            const allOut = Number(currentScore.wickets) >= 10;

            const targetReached = Number(currentScore.total_runs) >= target;

            const oversCompleted =
                maxLegalBalls !== null &&
                Number(currentScore.legal_balls) >= maxLegalBalls;

            if (
                match.first_innings_runs !== null &&
                targetReached
            ) {
                matchCompleted = true;
                winnerTeamId = innings.batting_team_id;
                resultMessage = "won by wickets";
            } else if (allOut || oversCompleted) {
                matchCompleted = true;

                if (
                    Number(currentScore.total_runs) <
                    Number(match.first_innings_runs)
                ) {
                    winnerTeamId = innings.bowling_team_id;
                    resultMessage = "won by runs";
                } else {
                    resultMessage = "Match tied";
                }
            }
        }

        await client.query(
            `INSERT INTO scorecards (
                innings_id, player_id,
                runs_scored, balls_faced, fours, sixes
            )
            VALUES ($1,$2,$3,$4,$5,$6)
            ON CONFLICT (innings_id, player_id)
            DO UPDATE SET
                runs_scored = scorecards.runs_scored + EXCLUDED.runs_scored,
                balls_faced = scorecards.balls_faced + EXCLUDED.balls_faced,
                fours = scorecards.fours + EXCLUDED.fours,
                sixes = scorecards.sixes + EXCLUDED.sixes`,
            [
                innings_id,
                batter_id,
                batterRuns,
                isWide || isNoBall ? 0 : 1,
                batterRuns === 4 ? 1 : 0,
                batterRuns === 6 ? 1 : 0
            ]
        );

        const creditedWicket = is_wicket &&
            ["bowled", "caught", "lbw", "stumped", "hit wicket"]
                .includes(wicket_type?.toLowerCase());

        await client.query(
            `INSERT INTO scorecards (
                innings_id, player_id,
                wickets_taken, runs_conceded
            )
            VALUES ($1,$2,$3,$4)
            ON CONFLICT (innings_id, player_id)
            DO UPDATE SET
                wickets_taken = scorecards.wickets_taken + EXCLUDED.wickets_taken,
                runs_conceded = scorecards.runs_conceded + EXCLUDED.runs_conceded`,
            [
                innings_id,
                bowler_id,
                creditedWicket ? 1 : 0,
                bowlerRuns
            ]
        );

        if (matchCompleted) {
            await client.query(
                `UPDATE matches
                 SET status = 'completed',
                     winner_team_id = $1
                 WHERE id = $2`,
                [winnerTeamId, innings.match_id]
            );

            if (winnerTeamId === null) {
                resultMessage = "Match tied";
            } else if (
                Number(winnerTeamId) === Number(innings.batting_team_id)
            ) {
                const wicketsRemaining = 10 - Number(currentScore.wickets);
                resultMessage = `won by ${wicketsRemaining} wickets`;
            } else {
                const runsMargin =
                    Number(match.first_innings_runs) -
                    Number(currentScore.total_runs);

                resultMessage = `won by ${runsMargin} runs`;
            }
        }

        await client.query("COMMIT");
        transactionStarted = false;

        return {
            delivery: deliveryResult.rows[0],
            score: {
                runs: updatedInnings.rows[0].total_runs,
                wickets: updatedInnings.rows[0].wickets,
                overs: updatedInnings.rows[0].overs
            },
            match: {
                completed: matchCompleted,
                winner_team_id: winnerTeamId,
                result: resultMessage
            }
        };

    } catch (error) {
        if (transactionStarted) {
            await client.query("ROLLBACK");
        }

        throw error;

    } finally {
        client.release();
    }
};

export const getInningsProgress = async (inningsId) => {
    const result = await pool.query(
        `SELECT
            i.id,
            i.total_runs,
            i.wickets,
            i.legal_balls,
            i.overs,
            i.match_id,
            m.match_type,
            m.status AS match_status
         FROM innings i
         JOIN matches m
            ON m.id = i.match_id
         WHERE i.id = $1`,
        [inningsId]
    );

    if (!result.rows.length) {
        throw new Error("Innings not found");
    }

    return result.rows[0];
};

export const getBattingPlayers = async (inningsId) => {
    const result = await pool.query(
        `SELECT p.id, p.name, p.role
         FROM players p
         JOIN innings i
         ON p.team_id = i.batting_team_id
         WHERE i.id = $1
         ORDER BY p.id ASC`,
        [inningsId]
    );

    return result.rows;
};

export const getBowlingPlayers = async (inningsId) => {
    const result = await pool.query(
        `SELECT p.id, p.name, p.role
         FROM players p
         JOIN innings i
             ON p.team_id = i.bowling_team_id
         WHERE i.id = $1
         AND p.role IN ('Bowler', 'All-Rounder')
         ORDER BY p.id ASC`,
        [inningsId]
    );

    return result.rows;
};

export const getBattingState = async (inningsId) => {
    const result = await pool.query(
        `SELECT *
         FROM innings_batting_state
         WHERE innings_id = $1`,
        [inningsId]
    );

    if (!result.rows.length) {
        throw new Error("Batting state not found");
    }

    return result.rows[0];
};

export const updateBattingState = async (
    inningsId,
    strikerId,
    nonStrikerId,
    nextBatterIndex
) => {
    await pool.query(
        `UPDATE innings_batting_state
         SET striker_id = $1,
             non_striker_id = $2,
             next_batter_index = $3,
             updated_at = CURRENT_TIMESTAMP
         WHERE innings_id = $4`,
        [
            strikerId,
            nonStrikerId,
            nextBatterIndex,
            inningsId
        ]
    );
};

export const initializeBattingState = async (inningsId) => {
    const existingState = await pool.query(
        `SELECT id
         FROM innings_batting_state
         WHERE innings_id = $1`,
        [inningsId]
    );

    if (existingState.rows.length > 0) {
        return existingState.rows[0];
    }

    const players = await getBattingPlayers(inningsId);

    if (players.length < 2) {
        throw new Error(
            "At least two batting players are required"
        );
    }

    const result = await pool.query(
        `INSERT INTO innings_batting_state (
            innings_id,
            striker_id,
            non_striker_id,
            next_batter_index,
            updated_at
        )
        VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)
        RETURNING *`,
        [
            inningsId,
            players[0].id,
            players[1].id,
            2
        ]
    );

    return result.rows[0];
};

export const getBowlerOvers = async (inningsId) => {
    const result = await pool.query(
        `SELECT
            bowler_id,
            COUNT(DISTINCT over_number)::int AS overs_bowled,
            MAX(over_number) AS last_over
         FROM deliveries
         WHERE innings_id = $1
         GROUP BY bowler_id`,
        [inningsId]
    );

    return result.rows;
};

export const getCurrentOverBowler = async (inningsId, overNumber) => {
    const result = await pool.query(
        `SELECT
            d.bowler_id,
            p.name,
            p.role
         FROM deliveries d
         JOIN players p ON p.id = d.bowler_id
         WHERE d.innings_id = $1
         AND d.over_number = $2
         ORDER BY d.id DESC
         LIMIT 1`,
        [inningsId, overNumber]
    );

    return result.rows[0] ?? null;
};
