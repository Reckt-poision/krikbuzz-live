import express from "express";

import {
    getMatches,
    createMatch,
    updateMatchStatus
} from "../controllers/matchController.mjs";

import {
    getMatchResult
} from "../controllers/matchResultController.mjs";

const router = express.Router();

router.get("/", getMatches);
router.post("/", createMatch);
router.patch("/:id/status", updateMatchStatus);

// GET MATCH RESULT
router.get("/:match_id/result", getMatchResult);

export default router;
