import pool from "../config/db.mjs";

// GET ALL INNINGS
export const getInnings = async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                i.*,
                m.match_type,
                bt.name AS batting_team,
                bw.name AS bowling_team
            FROM innings i
            JOIN matches m ON i.match_id = m.id
            JOIN teams bt ON i.batting_team_id = bt.id
            JOIN teams bw ON i.bowling_team_id = bw.id
            ORDER BY i.id ASC
        `);

        res.json({
            success: true,
            innings: result.rows
        });

    } catch (error) {
        console.error("GET INNINGS ERROR:", error.message);

        res.status(500).json({
            success: false,
            message: "Failed to fetch innings"
        });
    }
};

// CREATE INNINGS
export const createInnings = async (req, res) => {
    try {
        const {
            match_id,
            batting_team_id,
            bowling_team_id,
            innings_number
        } = req.body;

        if (!match_id || !batting_team_id || !bowling_team_id || !innings_number) {
            return res.status(400).json({
                success: false,
                message: "All fields are required"
            });
        }

        if (Number(batting_team_id) === Number(bowling_team_id)) {
            return res.status(400).json({
                success: false,
                message: "Batting and bowling teams must be different"
            });
        }

        if (![1, 2].includes(Number(innings_number))) {
            return res.status(400).json({
                success: false,
                message: "Innings number must be 1 or 2"
            });
        }

        const match = await pool.query(
            "SELECT * FROM matches WHERE id = $1",
            [match_id]
        );

        if (match.rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Match not found"
            });
        }

        const matchData = match.rows[0];
        if ((matchData.public_id === "demo" || matchData.simulation_managed)) {
            return res.status(409).json({ detail: "Demo state is managed by its producer", code: "DEMO_MANAGED" });
        }

        const validTeams = [
            Number(matchData.team1_id),
            Number(matchData.team2_id)
        ];

        if (
            !validTeams.includes(Number(batting_team_id)) ||
            !validTeams.includes(Number(bowling_team_id))
        ) {
            return res.status(400).json({
                success: false,
                message: "Teams must belong to the selected match"
            });
        }

        const result = await pool.query(`
            INSERT INTO innings (
                match_id,
                batting_team_id,
                bowling_team_id,
                innings_number
            )
            VALUES ($1, $2, $3, $4)
            RETURNING *
        `, [
            match_id,
            batting_team_id,
            bowling_team_id,
            innings_number
        ]);

        res.status(201).json({
            success: true,
            message: "Innings created successfully",
            innings: result.rows[0]
        });

    } catch (error) {
        console.error("CREATE INNINGS ERROR:", error.message);
        res.status(500).json({
            success: false,
            message: "Failed to create innings"
        });
    }
};

// GET INNINGS BY MATCH ID
export const getInningsByMatch = async (req, res) => {
    try {
        const { match_id } = req.params;

        const result = await pool.query(
            "SELECT * FROM innings WHERE match_id = $1 ORDER BY innings_number",
            [match_id]
        );

        res.json({
            success: true,
            innings: result.rows
        });

    } catch (error) {
        console.error("GET MATCH INNINGS ERROR:", error.message);
        res.status(500).json({
            success: false,
            message: "Failed to fetch match innings"
        });
    }
};
