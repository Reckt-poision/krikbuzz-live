import pool from "../config/db.mjs";

// Get all teams
export const getTeams = async (req, res) => {
    try {
        const result = await pool.query(
            "SELECT * FROM teams ORDER BY id ASC"
        );

        res.json({
            success: true,
            teams: result.rows
        });

    } catch (error) {
        console.error(error);

        res.status(500).json({
            success: false,
            message: "Failed to fetch teams"
        });
    }
};

// Add new team
export const createTeam = async (req, res) => {
    try {
        const { name, short_name } = req.body;

        if (!name || !short_name) {
            return res.status(400).json({
                success: false,
                message: "Team name and short name are required"
            });
        }

        const result = await pool.query(
            `INSERT INTO teams (name, short_name)
             VALUES ($1, $2)
             RETURNING *`,
            [name.trim(), short_name.trim().toUpperCase()]
        );

        res.status(201).json({
            success: true,
            message: "Team created successfully",
            team: result.rows[0]
        });

    } catch (error) {
        console.error(error);

        res.status(500).json({
            success: false,
            message: "Failed to create team"
        });
    }
};

// Delete team
export const deleteTeam = async (req, res) => {
    try {
        const { id } = req.params;

        const result = await pool.query(
            "DELETE FROM teams WHERE id = $1 RETURNING *",
            [id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Team not found"
            });
        }

        res.json({
            success: true,
            message: "Team deleted successfully",
            team: result.rows[0]
        });

    } catch (error) {
        console.error("DELETE TEAM ERROR:", error.message);

        res.status(500).json({
            success: false,
            message: "Failed to delete team"
        });
    }
};
