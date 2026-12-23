import pool from "../config/db.mjs";
import { calculateMatchResult } from "../services/matchResult.mjs";

export const getMatchResult = async (req, res) => {
    try {
        const { match_id } = req.params;

        // Fetch match details
        const matchResult = await pool.query(`
            SELECT
                m.id,
                m.match_type,
                m.max_overs,
                m.venue,
                m.status,
                m.winner_team_id,
                m.team1_id,
                m.team2_id,
                t1.name AS team1_name,
                t2.name AS team2_name
            FROM matches m
            JOIN teams t1 ON m.team1_id = t1.id
            JOIN teams t2 ON m.team2_id = t2.id
            WHERE m.id = $1
        `, [match_id]);

        if (matchResult.rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Match not found"
            });
        }

        const match = matchResult.rows[0];

        // Prevent showing a result for incomplete matches
        if (match.status !== "completed") {
            return res.json({
                success: true,
                match: {
                    ...match,
                    winner_team_id: null
                },
                innings: [],
                result_available: false,
                message: "Match is not completed yet"
            });
        }

        // Fetch innings scores
        const inningsResult = await pool.query(`
            SELECT
                i.*,
                t.name AS batting_team
            FROM innings i
            JOIN teams t ON i.batting_team_id = t.id
            WHERE i.match_id = $1
            ORDER BY i.innings_number
        `, [match_id]);

        const result = calculateMatchResult(match, inningsResult.rows);

        res.json({
            success: true,
            match: { ...match, winner_team_id: result.winner_team_id },
            innings: inningsResult.rows,
            result_available: result.available,
            message: result.message
        });

    } catch (error) {
        console.error("GET MATCH RESULT ERROR:", error.message);

        res.status(500).json({
            success: false,
            message: "Failed to fetch match result"
        });
    }
};
