import { readFileSync } from "node:fs";
import { parse } from "dotenv";

// External test credentials come exclusively from this ignored file. Do not
// fall back to ambient environment variables or include values in diagnostics.
export function externalTestConfig() {
    let values = {};
    try { values = parse(readFileSync(new URL("../../.env", import.meta.url))); }
    catch (error) { if (error.code !== "ENOENT") throw new Error("Cannot read ignored backend/.env"); }
    const rotationConfirmed=values.AI_KEY_ROTATION_CONFIRMED==='true';
    return {rotationConfirmed,redisUrl:values.REDIS_TEST_URL||'',apiKey:rotationConfirmed?values.LLM_API_KEY||'':'',model:values.LLM_MODEL||'',interactiveModel:values.LLM_INTERACTIVE_MODEL||''};
}
