import express from "express";

import {
    getScorecard
} from "../controllers/scorecardController.mjs";

const router = express.Router();

router.get("/:innings_id", getScorecard);

export default router;
