import express from "express";
import cors from "cors";
import healthRouter from "./routes/health.js";

export function createHttpApp({ allowedOrigins = ["http://localhost:5173"], logger } = {}) {
    const app = express();
    app.disable("x-powered-by");
    app.use((req, res, next) => {
        const started = performance.now();
        const path = req.path;
        if (logger) res.on("finish", () => logger({
            method: req.method,
            path,
            status: res.statusCode,
            durationMs: Math.round(performance.now() - started)
        }));
        const origin = req.get("Origin");
        if (origin && !allowedOrigins.includes(origin)) {
            return res.status(403).json({ detail: "Origin is not allowed", code: "ORIGIN_DENIED" });
        }
        next();
    });
    app.use(cors({ origin: allowedOrigins, exposedHeaders: ['X-Match-Seq','X-Match-Answer-Source','Retry-After'] }));
    // Auth treats valid JSON scalars/null as schema errors (422), not syntax errors.
    app.use("/api/auth", express.json({ limit: "32kb", strict: false }));
    app.use('/api/voice/transcribe',express.raw({type:'audio/wav',limit:'2mb'}));
    app.use(express.json({ limit: "32kb" }));
    app.use("/api", healthRouter);
    return app;
}

// Install after API routes so malformed requests have one stable error shape.
export function installErrorHandlers(app) {
    app.use((req, res) => res.status(404).json({ detail: "Route not found", code: "NOT_FOUND" }));
    app.use((error, req, res, next) => {
        if (res.headersSent) return next(error);
        const status = error.status === 413 ? 413 : error.status === 400 ? 400 : 500;
        res.status(status).json({
            detail: status === 413 ? "Request body is too large" : status === 400 ? "Invalid request body" : "Internal server error",
            code: status === 413 ? "BODY_TOO_LARGE" : status === 400 ? "INVALID_BODY" : "INTERNAL_ERROR"
        });
    });
}
