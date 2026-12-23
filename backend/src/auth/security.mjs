import argon2 from "argon2";
import { SignJWT, jwtVerify } from "jose";

export const hashPassword = password => argon2.hash(password, {
    type: argon2.argon2id, memoryCost: 65536, timeCost: 3, parallelism: 1
});
export async function verifyPassword(hash, password) {
    try { return await argon2.verify(hash, password); }
    catch { return false; }
}

export function createTokenService({ secret, issuer = "krikbuzz-live", ttlMinutes = 60 } = {}) {
    if (typeof secret !== "string" || Buffer.byteLength(secret) < 32) {
        throw new Error("JWT_SECRET must contain at least 32 bytes; supply it through backend/.env or process secrets");
    }
    if (!Number.isInteger(Number(ttlMinutes)) || ttlMinutes < 1 || ttlMinutes > 60) {
        throw new Error("JWT_TTL_MINUTES must be an integer between 1 and 60");
    }
    if (typeof issuer !== "string" || !issuer.trim()) throw new Error("JWT_ISSUER must not be empty");
    const key = new TextEncoder().encode(secret);
    const audience = "krikbuzz-fans";
    const expiresIn = Number(ttlMinutes) * 60;
    return {
        expiresIn,
        issue: user => new SignJWT({})
            .setProtectedHeader({ alg: "HS256", typ: "JWT" })
            .setSubject(String(user.id)).setIssuer(issuer).setAudience(audience)
            .setIssuedAt().setExpirationTime(`${expiresIn}s`).sign(key),
        async verify(token) {
            const { payload } = await jwtVerify(token, key, {
                algorithms: ["HS256"], issuer, audience,
                requiredClaims: ["sub", "iss", "aud", "iat", "exp"], maxTokenAge: `${expiresIn}s`
            });
            if (!/^[1-9]\d*$/.test(payload.sub) || !Number.isSafeInteger(Number(payload.sub))) {
                throw new Error("Invalid token subject");
            }
            return payload.sub;
        }
    };
}
