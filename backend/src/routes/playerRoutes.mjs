import express from "express";

import {
    getPlayers,
    createPlayer,
    deletePlayer
} from "../controllers/playerController.mjs";

const router = express.Router();

router.get("/", getPlayers);
router.post("/", createPlayer);
router.delete("/:id", deletePlayer);

export default router;
