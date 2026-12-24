import pool from "./config/db.mjs";
import { createHttpApp, installErrorHandlers } from "./http.mjs";
import { createRealtimeHub } from "./services/realtime.mjs";
import { createRedisBus } from "./services/redisBus.mjs";
import { installFrontend } from "./services/frontend.mjs";
import { createSimulator } from "./simulator/simulator.mjs";
import {
    initializeBattingState
} from "./services/deliveryService.mjs";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import teamRouter from "./routes/teamRoutes.mjs";
import playerRouter from "./routes/playerRoutes.mjs";
import matchRouter from "./routes/matchRoutes.mjs";
import inningsRouter from "./routes/inningsRoutes.mjs";
import deliveryRouter from "./routes/deliveryRoutes.mjs";
import scorecardRouter from "./routes/scorecardRoutes.mjs";
import { createAuth } from "./auth/auth.mjs";
import { createTokenService } from "./auth/security.mjs";
import { createDemoRouter } from "./routes/matchStateRoutes.mjs";
import { createPredictionRouter } from "./routes/predictionRoutes.mjs";
import { createChatRouter } from "./routes/chatRoutes.mjs";
import { createGemini } from "./services/gemini.mjs";
import { createAskRouter } from "./routes/askRoutes.mjs";

dotenv.config({ path: fileURLToPath(new URL("../.env", import.meta.url)) });

const allowedOrigins = (process.env.ALLOWED_ORIGINS || "http://localhost:5173,http://127.0.0.1:5173")
    .split(",").map(origin => origin.trim()).filter(Boolean);
const app = createHttpApp({ allowedOrigins, logger: entry => console.log(JSON.stringify(entry)) });
const auth = createAuth({ db: pool, tokens: createTokenService({
    secret: process.env.JWT_SECRET,
    issuer: process.env.JWT_ISSUER || "krikbuzz-live",
    ttlMinutes: Number(process.env.JWT_TTL_MINUTES || 60)
}) });
app.use("/api/auth", auth.router);
app.use("/api/matches", createPredictionRouter(pool, auth));
let bus;
const aiProvider=createGemini();
app.use("/api/matches", createChatRouter(pool, auth, {limiter:id=>bus.takeChatSlot(id),moderator:aiProvider}));
app.use("/api/matches", createAskRouter(pool,{provider:aiProvider,limiter:id=>bus.takeChatSlot(id)}));
app.get('/api/admin/overview',auth.authenticate,auth.requireAdmin,async(req,res,next)=>{
    try{
        const counts=(await pool.query(`SELECT (SELECT COUNT(*)::int FROM users WHERE role='fan') AS fans,
            (SELECT COUNT(*)::int FROM balls) AS deliveries,(SELECT COUNT(*)::int FROM predictions) AS predictions,
            (SELECT COUNT(*)::int FROM chat_messages) AS approved_messages,
            (SELECT COUNT(*)::int FROM ai_jobs WHERE status!='done') AS pending_ai_jobs`)).rows[0];
        const demo=(await pool.query("SELECT public_id,last_seq,producer_heartbeat_at,last_ball_at FROM matches WHERE public_id='demo'")).rows[0]||null;
        res.set('Cache-Control','no-store').json({counts,demo,database:'connected',redisReady:bus.ready(),connections:hub.metrics().activeConnections});
    }catch(error){next(error);}
});
app.use("/api", auth.guardWrites);
app.use("/api/matches", createDemoRouter(pool));
app.use("/api/teams", teamRouter);
app.use("/api/players", playerRouter);
app.use("/api/matches", matchRouter);
app.use("/api/innings", inningsRouter);
app.use("/api/deliveries", deliveryRouter);
app.use("/api/scorecards", scorecardRouter);

// Start HTTP server
const port = Number(process.env.PORT) || 5000;
const server = app.listen(port, () => {
    console.log(`Server running on port ${port}`);
});

bus = createRedisBus({ logger: entry => console.error(JSON.stringify(entry)) });
const hub = createRealtimeHub({ server, db: pool, bus, allowedOrigins,
    logger: entry => console.error(JSON.stringify(entry)) });
app.get("/api/realtime", (req, res) => res.json({ ...hub.metrics(), redisReady: bus.ready() }));

let lastBall = undefined;

let simulator = null;
let activeInningsId = null;

async function startSecondInnings(firstInningsId) {
    console.log("SECOND INNINGS CALLBACK TRIGGERED:", firstInningsId);

    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        // Get first innings details
        const firstInningsResult = await client.query(
            `SELECT *
             FROM innings
             WHERE id = $1
             FOR UPDATE`,
            [firstInningsId]
        );

        if (firstInningsResult.rows.length === 0) {
            throw new Error("First innings not found");
        }

        const firstInnings = firstInningsResult.rows[0];

        // Mark first innings as completed
        await client.query(
            `UPDATE innings
             SET status = 'completed'
             WHERE id = $1`,
            [firstInningsId]
        );

        // Only create innings 2 after innings 1
        if (Number(firstInnings.innings_number) !== 1) {
            await client.query("ROLLBACK");
            return;
        }

        // Check whether second innings already exists
        const existingSecondInnings = await client.query(
            `SELECT id
             FROM innings
             WHERE match_id = $1
             AND innings_number = 2`,
            [firstInnings.match_id]
        );

        if (existingSecondInnings.rows.length > 0) {
            await client.query("ROLLBACK");
            return;
        }

        // Create second innings with teams reversed
        const secondInningsResult = await client.query(
            `INSERT INTO innings (
                match_id,
                batting_team_id,
                bowling_team_id,
                innings_number,
                total_runs,
                wickets,
                overs,
                legal_balls,
                status
            )
            VALUES ($1, $2, $3, 2, 0, 0, 0, 0, 'in_progress')
            RETURNING *`,
            [
                firstInnings.match_id,
                firstInnings.bowling_team_id,
                firstInnings.batting_team_id
            ]
        );

        await client.query("COMMIT");

        const secondInnings = secondInningsResult.rows[0];

        // Initialize batting state
        await initializeBattingState(secondInnings.id);

        // Switch active innings
        activeInningsId = Number(secondInnings.id);

        // Start second innings simulator
        simulator = createMatchSimulator(activeInningsId);
        simulator.start();

        console.log(
            `Second innings started automatically: ${secondInnings.id}`
        );

    } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        console.error("Second innings creation error:", error);

    } finally {
        client.release();
    }
}

function createMatchSimulator(inningsId) {
    return createSimulator({
        inningsId,
        lastBall: async () => lastBall,

        saveBall: async (ball, nextState) => {
            lastBall = {
                seq: ball.seq,
                nextState
            };
        },

        publish: async (ball) => {
            // Legacy fixture deliveries have no durable global sequence. They must
            // not enter subscribed demo streams; only committed balls are replayed.
            console.log(
                `Ball ${ball.seq} | ${ball.score.overs} | ${ball.score.runs}/${ball.score.wickets}`
            );
        },

        delayMs: 2000,

        onInningsComplete: async (completedInningsId) => {
            console.log("CALLBACK RECEIVED:", completedInningsId);
            await startSecondInnings(completedInningsId);
        }
    });
}

console.log("WebSocket ready at /ws");

// START SIMULATOR
app.post("/api/simulator/start", async (req, res) => {
    try {
        const { inningsId } = req.body || {};

        if (!inningsId) {
            return res.status(400).json({
                success: false,
                message: "inningsId is required"
            });
        }

        if (simulator?.isRunning()) {
            return res.status(400).json({
                success: false,
                message: "Simulator is already running"
            });
        }

        // Find the match associated with this innings
        const inningsResult = await pool.query(
            `SELECT i.match_id, m.public_id, m.status FROM innings i
             JOIN matches m ON m.id=i.match_id WHERE i.id = $1`,
            [inningsId]
        );

        if (inningsResult.rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Innings not found"
            });
        }

        const matchId = inningsResult.rows[0].match_id;
        if (inningsResult.rows[0].public_id === "demo" || inningsResult.rows[0].status === "completed") {
            return res.status(409).json({
                detail: "Completed matches cannot restart; the demo requires the Phase 2 controlled producer",
                code: "SIMULATOR_UNAVAILABLE"
            });
        }

        // Update match status
        await pool.query(
            "UPDATE matches SET status = 'live' WHERE id = $1",
            [matchId]
        );

        activeInningsId = Number(inningsId);

        simulator = createMatchSimulator(activeInningsId);
        simulator.start();

        res.json({
            success: true,
            message: `Cricket simulator started for innings ${activeInningsId}`,
            matchId,
            status: "live"
        });

    } catch (error) {
        console.error("Simulator start error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to start simulator"
        });
    }
});

// STOP SIMULATOR
app.post("/api/simulator/stop", (req, res) => {
    if (simulator) {
        simulator.stop();
    }

    res.json({
        success: true,
        message: "Cricket simulator stopped"
    });
});

// SIMULATOR STATUS
app.get("/api/simulator/status", (req, res) => {
    res.json({
        success: true,
        running: simulator?.isRunning() ?? false,
        inningsId: activeInningsId
    });
});

if (process.env.FRONTEND_DIST) installFrontend(app, process.env.FRONTEND_DIST);
installErrorHandlers(app);

console.log("Legacy simulator ready; demo uses the independent simulator and publisher workers.");

let stopping = false;
async function shutdown() {
    if (stopping) return;
    stopping = true;
    simulator?.stop();
    await hub.close();
    await bus.close();
    await new Promise(resolve => server.close(resolve));
    await pool.end();
}
process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());
