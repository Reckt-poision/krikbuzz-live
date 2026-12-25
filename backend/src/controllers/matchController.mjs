import pool from "../config/db.mjs";
import { calculateMatchResult } from "../services/matchResult.mjs";
import { publicMatch } from "../services/publicMatch.mjs";

// Get all matches
export const getMatches = async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                m.*,
                t1.name AS team1_name,
                t2.name AS team2_name
            FROM matches m
            JOIN teams t1 ON m.team1_id = t1.id
            JOIN teams t2 ON m.team2_id = t2.id
            WHERE m.status != 'cancelled'
              AND m.is_test = FALSE
            ORDER BY m.id DESC
        `);

        const inningsResult = await pool.query(
            "SELECT * FROM innings WHERE match_id = ANY($1::int[])",
            [result.rows.map(match => match.id)]
        );
        const inningsByMatch = new Map();
        for (const innings of inningsResult.rows) {
            const key = Number(innings.match_id);
            if (!inningsByMatch.has(key)) inningsByMatch.set(key, []);
            inningsByMatch.get(key).push(innings);
        }

        res.set('Cache-Control','no-store').json(result.rows.map(match => publicMatch({
                ...match,
                winner_team_id: match.status === "completed"
                    ? calculateMatchResult(match, inningsByMatch.get(Number(match.id)) ?? []).winner_team_id
                    : null
            }, inningsByMatch.get(Number(match.id)) ?? [])));

    } catch (error) {
        console.error("GET MATCHES ERROR:", error.message);

        res.status(500).json({
            success: false,
            message: "Failed to fetch matches"
        });
    }
};

// Create match
export const createMatch = async (req, res) => {
    try {
        const { team1_id, team2_id, match_type, venue } = req.body;

        if (!team1_id || !team2_id) {
            return res.status(400).json({
                success: false,
                message: "Both team IDs are required"
            });
        }

        if (Number(team1_id) === Number(team2_id)) {
            return res.status(400).json({
                success: false,
                message: "A team cannot play against itself"
            });
        }

        const result = await pool.query(`
            INSERT INTO matches
            (team1_id, team2_id, match_type, venue)
            VALUES ($1, $2, $3, $4)
            RETURNING *
        `, [
            team1_id,
            team2_id,
            match_type || "T20",
            venue || "Not specified"
        ]);

        res.status(201).json({
            success: true,
            message: "Match created successfully",
            match: result.rows[0]
        });

    } catch (error) {
        console.error("CREATE MATCH ERROR:", error.message);

        res.status(500).json({
            success: false,
            message: "Failed to create match"
        });
    }
};

// Update match status
export const updateMatchStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { status, winner_team_id } = req.body;

        if (!["scheduled", "live", "completed"].includes(status)) {
            return res.status(400).json({
                success: false,
                message: "Invalid match status"
            });
        }

        const matchResult = await pool.query("SELECT * FROM matches WHERE id = $1", [id]);
        if (!matchResult.rows.length) {
            return res.status(404).json({ success: false, message: "Match not found" });
        }

        let calculatedWinner = null;
        if ((matchResult.rows[0].public_id === "demo" || matchResult.rows[0].simulation_managed)) {
            return res.status(409).json({ detail: "Demo state is managed by its producer", code: "DEMO_MANAGED" });
        }
        if (status === "completed") {
            const inningsResult = await pool.query(`
                SELECT *
                FROM innings
                WHERE match_id = $1
            `, [id]);

            const result = calculateMatchResult(matchResult.rows[0], inningsResult.rows);
            if (!result.available) {
                return res.status(400).json({
                    success: false,
                    message: result.message
                });
            }

            calculatedWinner = result.winner_team_id;
            if (winner_team_id !== undefined &&
                (winner_team_id === null ? calculatedWinner !== null :
                    calculatedWinner === null || Number(winner_team_id) !== calculatedWinner)) {
                return res.status(400).json({
                    success: false,
                    message: "Winner team ID does not match the innings scores"
                });
            }
        }

        const result = await pool.query(`
            UPDATE matches
            SET status = $1,
                winner_team_id = $2
            WHERE id = $3
            RETURNING *
        `, [
            status,
            calculatedWinner,
            id
        ]);

        if (result.rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Match not found"
            });
        }

        res.json({
            success: true,
            message: "Match updated successfully",
            match: result.rows[0]
        });

    } catch (error) {
        console.error("UPDATE MATCH ERROR:", error.message);

        res.status(500).json({
            success: false,
            message: "Failed to update match"
        });
    }
};
