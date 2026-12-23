import pool from "../config/db.mjs";
import { recordDelivery } from "../services/deliveryService.mjs";

// GET ALL DELIVERIES
export const getDeliveries = async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                d.*,
                b.name AS batter_name,
                bw.name AS bowler_name
            FROM deliveries d
            LEFT JOIN players b ON d.batter_id = b.id
            LEFT JOIN players bw ON d.bowler_id = bw.id
            ORDER BY d.id ASC
        `);

        res.json({
            success: true,
            deliveries: result.rows
        });

    } catch (error) {
        console.error("GET DELIVERIES ERROR:", error.message);
        res.status(500).json({
            success: false,
            message: "Failed to fetch deliveries"
        });
    }
};

// CREATE DELIVERY
export const createDelivery = async (req, res) => {
    try {
        const result = await recordDelivery(req.body);

        res.status(201).json({
            success: true,
            message: "Delivery recorded and scorecard updated",
            delivery: result.delivery,
            score: result.score,
            match: result.match
        });

    } catch (error) {
        console.error("DELIVERY ERROR:", error.message);

        const statusCode =
            error.message === "Innings not found" ||
            error.message === "Match not found" ||
            error.message === "First innings not found" ? 404 :
            error.message === "Invalid batter or bowler for this innings" ? 400 :
            error.message === "Demo state is managed by its producer" ||
            error.message === "Match already completed" ||
            error.message === "First innings not completed" ? 409 :
            500;

        res.status(statusCode).json({
            success: false,
            message: error.message || "Failed to record delivery"
        });
    }
};

// GET DELIVERIES BY INNINGS
export const getDeliveriesByInnings = async (req, res) => {
    try {
        const { innings_id } = req.params;

        const result = await pool.query(
            `SELECT * FROM deliveries
             WHERE innings_id = $1
             ORDER BY over_number, ball_number`,
            [innings_id]
        );

        res.json({
            success: true,
            deliveries: result.rows
        });

    } catch (error) {
        console.error("GET INNINGS DELIVERIES ERROR:", error.message);
        res.status(500).json({
            success: false,
            message: "Failed to fetch innings deliveries"
        });
    }
};
