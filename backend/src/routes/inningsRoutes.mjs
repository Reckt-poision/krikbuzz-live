import express from "express";

import {
    getInnings,
    createInnings,
    getInningsByMatch
} from "../controllers/inningsController.mjs";

const router = express.Router();

router.get("/", getInnings);
router.post("/", createInnings);
router.get("/match/:match_id", getInningsByMatch);

export default router;
