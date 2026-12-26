import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { externalTestConfig } from "../src/config/externalTests.mjs";
import { createRedisBus } from "../src/services/redisBus.mjs";
import { setTimeout as delay } from "node:timers/promises";

// Connectivity preflight only; it does not establish AI feature acceptance.
let bus;
try {
    const root = fileURLToPath(new URL("../../", import.meta.url));
    if (execFileSync("git", ["ls-files", "--", "backend/.env"], { cwd: root, encoding: "utf8", windowsHide: true }).trim()) {
        throw new Error("backend/.env must not be tracked");
    }
    const config = externalTestConfig();
    if(!config.rotationConfirmed)throw new Error('Missing configuration in ignored backend/.env: AI_KEY_ROTATION_CONFIRMED=true');
    const missing = [["REDIS_TEST_URL", config.redisUrl], ["LLM_API_KEY", config.apiKey], ["LLM_MODEL", config.model]]
        .filter(([, value]) => !value).map(([name]) => name);
    if (missing.length) throw new Error(`Missing configuration in ignored backend/.env: ${missing.join(", ")}`);
    bus = createRedisBus({ url: config.redisUrl, prefix: "krikbuzz:external-preflight:" });
    const deadline = Date.now() + 10000;
    while (!bus.ready() && Date.now() < deadline) await delay(100);
    if (!bus.ready()) throw new Error("Redis connectivity failed (details redacted)");
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.model.replace(/^models\//, ""))}:generateContent`, {
        method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": config.apiKey },
        body: JSON.stringify({ contents: [{ parts: [{ text: 'Return exactly {"connected":true} as JSON.' }] }],
            generationConfig: { responseMimeType: "application/json" } }), signal: AbortSignal.timeout(20000)
    });
    if (!response.ok) throw new Error("Gemini connectivity failed (details redacted)");
    const result = await response.json();
    const output = JSON.parse(result.candidates?.[0]?.content?.parts?.map(part => part.text || "").join(""));
    if (output.connected !== true) throw new Error("Gemini structured response validation failed");
    console.log(JSON.stringify({ redis: "VERIFIED connectivity", gemini: "VERIFIED connectivity", featureAcceptance: "PENDING" }));
} catch (error) {
    const safe = error.message.startsWith("Missing configuration") || error.message.startsWith("backend/.env must")
        ? error.message : "External integration preflight failed; diagnostic details redacted";
    console.error(safe);
    process.exitCode = 1;
} finally { await bus?.close(); }
