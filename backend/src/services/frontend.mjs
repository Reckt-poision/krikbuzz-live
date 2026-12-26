import express from "express";
import { resolve } from "node:path";

export function installFrontend(app, directory) {
    const root = resolve(directory);
    app.use(express.static(root,{setHeaders(res,path){
        if(path.endsWith('index.html')||path.endsWith('sw.js'))res.setHeader('Cache-Control','no-store');
    }}));
    app.get(/.*/, (req, res, next) => {
        if (req.path === "/api" || req.path.startsWith("/api/") || req.path === "/ws") return next();
        res.set('Cache-Control','no-store').sendFile(resolve(root, "index.html"));
    });
}
