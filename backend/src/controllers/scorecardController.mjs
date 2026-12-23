import pool from "../config/db.mjs";

export const getScorecard = async (req, res) => {
    try {
        const { innings_id } = req.params;

        const inningsResult = await pool.query(
            "SELECT * FROM innings WHERE id = $1",
            [innings_id]
        );

        if (inningsResult.rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Innings not found"
            });
        }

        const innings = inningsResult.rows[0];

        const result = await pool.query(
            `SELECT
                p.id AS player_id,
                p.name AS player_name,
                p.team_id,
                p.role,

                dismissal.wicket_type AS dismissal_type,
                dismissal.bowler_name AS bowler_name,

                COALESCE(sc.runs_scored, 0) AS runs_scored,
                COALESCE(sc.balls_faced, 0) AS balls_faced,
                COALESCE(sc.fours, 0) AS fours,
                COALESCE(sc.sixes, 0) AS sixes,

                CASE
                    WHEN COALESCE(sc.balls_faced, 0) > 0
                    THEN ROUND(
                        sc.runs_scored * 100.0 / sc.balls_faced, 2
                    )
                    ELSE 0
                END AS strike_rate,

                COALESCE(sc.wickets_taken, 0) AS wickets_taken,
                COALESCE(sc.runs_conceded, 0) AS runs_conceded,

                COALESCE(bs.legal_balls, 0) AS balls_bowled,

                CONCAT(
                    COALESCE(bs.legal_balls, 0) / 6,
                    '.',
                    MOD(COALESCE(bs.legal_balls, 0), 6)
                ) AS overs_bowled,

                CASE
                    WHEN COALESCE(bs.legal_balls, 0) > 0
                    THEN ROUND(
                        COALESCE(sc.runs_conceded, 0) * 6.0
                        / bs.legal_balls, 2
                    )
                    ELSE 0
                END AS economy_rate

            FROM players p

            LEFT JOIN scorecards sc
                ON sc.player_id = p.id
                AND sc.innings_id = $1

            LEFT JOIN (
                SELECT DISTINCT ON (d.batter_id)
                    d.batter_id,
                    d.wicket_type,
                    bowler.name AS bowler_name
                FROM deliveries d
                LEFT JOIN players bowler
                    ON bowler.id = d.bowler_id
                WHERE d.innings_id = $1
                AND d.is_wicket = TRUE
                ORDER BY d.batter_id, d.id ASC
            ) dismissal
                ON dismissal.batter_id = p.id

            LEFT JOIN (
                SELECT
                    bowler_id,
                    COUNT(*) FILTER (
                        WHERE extra_type IS DISTINCT FROM 'wide'
                        AND extra_type IS DISTINCT FROM 'no-ball'
                    ) AS legal_balls
                FROM deliveries
                WHERE innings_id = $1
                GROUP BY bowler_id
            ) bs ON bs.bowler_id = p.id

            WHERE p.team_id IN ($2, $3)

            ORDER BY
                CASE WHEN p.team_id = $2 THEN 1 ELSE 2 END,
                sc.runs_scored DESC NULLS LAST,
                p.id ASC`,
            [
                innings_id,
                innings.batting_team_id,
                innings.bowling_team_id
            ]
        );

        const extrasResult = await pool.query(
            `SELECT
                COALESCE(SUM(CASE WHEN extra_type = 'wide' THEN extras ELSE 0 END), 0) AS wides,

                COALESCE(SUM(CASE WHEN extra_type = 'no-ball' THEN extras ELSE 0 END), 0) AS no_balls,

                COALESCE(SUM(CASE WHEN extra_type = 'bye' THEN extras ELSE 0 END), 0) AS byes,

                COALESCE(SUM(CASE WHEN extra_type = 'leg-bye' THEN extras ELSE 0 END), 0) AS leg_byes,

                COALESCE(SUM(extras), 0) AS total_extras
            FROM deliveries
            WHERE innings_id = $1`,
            [innings_id]
        );

        const fallOfWicketsResult = await pool.query(
            `SELECT
                ROW_NUMBER() OVER (ORDER BY d.id) AS wicket_number,
                p.name AS player_name,
                d.wicket_type,
                d.over_number,
                d.ball_number,
                d.team_score
            FROM (
                SELECT
                    deliveries.*,
                    SUM(
                        COALESCE(runs_scored, 0) +
                        COALESCE(extras, 0)
                    ) OVER (
                        ORDER BY id
                        ROWS BETWEEN UNBOUNDED PRECEDING
                        AND CURRENT ROW
                    ) AS team_score
                FROM deliveries
                WHERE innings_id = $1
            ) d
            JOIN players p ON p.id = d.batter_id
            WHERE d.is_wicket = TRUE
            ORDER BY d.id`,
            [innings_id]
        );

        const legalBalls = Number(innings.legal_balls);

        const runRate = legalBalls > 0
            ? Number(
                (Number(innings.total_runs) * 6 / legalBalls).toFixed(2)
            )
            : 0;

        const summary = {
            total_runs: innings.total_runs,
            wickets: innings.wickets,
            overs: innings.overs,
            legal_balls: legalBalls,
            total_extras: Number(extrasResult.rows[0].total_extras),
            run_rate: runRate
        };

        res.json({
            success: true,
            innings_id: Number(innings_id),

            batting_team_id: innings.batting_team_id,
            bowling_team_id: innings.bowling_team_id,

            summary: summary,
            extras: extrasResult.rows[0],
            fall_of_wickets: fallOfWicketsResult.rows,
            scorecard: result.rows
        });

    } catch (error) {
        console.error("Scorecard Error:", error);

        res.status(500).json({
            success: false,
            message: "Failed to fetch scorecard"
        });
    }
};
