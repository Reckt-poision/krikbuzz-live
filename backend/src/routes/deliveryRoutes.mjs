import express from "express";

import {
    getDeliveries,
    createDelivery,
    getDeliveriesByInnings
} from "../controllers/deliveryController.mjs";

const router = express.Router();

router.get("/", getDeliveries);
router.post("/", createDelivery);
router.get("/innings/:innings_id", getDeliveriesByInnings);

export default router;
