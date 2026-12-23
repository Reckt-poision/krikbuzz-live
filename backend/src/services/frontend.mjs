import express from "express";
import { resolve } from "node:path";

export function installFrontend(app, directory) {
    const root = resolve(directory);
    app.use(express.static(root));
    app.get(/.*/, (req, res, next) => {
        if (req.path === "/api" || req.path.startsWith("/api/") || req.path === "/ws") return next();
        res.sendFile(resolve(root, "index.html"));
    });
}
