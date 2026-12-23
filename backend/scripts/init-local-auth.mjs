import { readFile, writeFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import dotenv from "dotenv";

const path = new URL("../.env", import.meta.url);
let contents;
try { contents = await readFile(path, "utf8"); }
catch (error) {
    if (error.code !== "ENOENT") throw error;
    contents = await readFile(new URL("../.env.example", import.meta.url), "utf8");
}
const parsed = dotenv.parse(contents);
if (parsed.JWT_SECRET) {
    if (Buffer.byteLength(parsed.JWT_SECRET) < 32) throw new Error("Existing JWT_SECRET is too short; update the local secret explicitly");
    console.log("Existing local JWT secret preserved.");
} else {
    const setting = `JWT_SECRET=${randomBytes(48).toString("base64url")}`;
    const updated = /^JWT_SECRET\s*=.*$/m.test(contents)
        ? contents.replace(/^JWT_SECRET\s*=.*$/m, setting)
        : `${contents.trimEnd()}\n${setting}\n`;
    await writeFile(path, updated, { mode: 0o600 });
    console.log("Local JWT secret generated in ignored backend/.env; value was not printed.");
}
