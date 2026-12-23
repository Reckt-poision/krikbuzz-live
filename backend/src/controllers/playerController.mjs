import pool from "../config/db.mjs";

// Get all players
export const getPlayers = async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                players.*,
                teams.name AS team_name,
                teams.short_name AS team_short_name
            FROM players
            JOIN teams ON players.team_id = teams.id
            ORDER BY players.id
        `);

        res.json({
            success: true,
            players: result.rows
        });

    } catch (error) {
        console.error("GET PLAYERS ERROR:", error.message);

        res.status(500).json({
            success: false,
            message: "Failed to fetch players"
        });
    }
};

// Create player
export const createPlayer = async (req, res) => {
    try {
        const { name, team_id, role } = req.body;

        if (!name || !team_id || !role) {
            return res.status(400).json({
                success: false,
                message: "Name, team_id and role are required"
            });
        }

        const result = await pool.query(`
            INSERT INTO players (name, team_id, role)
            VALUES ($1, $2, $3)
            RETURNING *
        `, [name.trim(), team_id, role]);

        res.status(201).json({
            success: true,
            message: "Player created successfully",
            player: result.rows[0]
        });

    } catch (error) {
        console.error("CREATE PLAYER ERROR:", error.message);

        res.status(500).json({
            success: false,
            message: "Failed to create player"
        });
    }
};

// Delete player
export const deletePlayer = async (req, res) => {
    try {
        const { id } = req.params;

        const result = await pool.query(
            "DELETE FROM players WHERE id = $1 RETURNING *",
            [id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Player not found"
            });
        }

        res.json({
            success: true,
            message: "Player deleted successfully"
        });

    } catch (error) {
        console.error("DELETE PLAYER ERROR:", error.message);

        res.status(500).json({
            success: false,
            message: "Failed to delete player"
        });
    }
};
