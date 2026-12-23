export function validateCredentials(body, signup = false) {
    if (!body || typeof body !== "object" || Array.isArray(body)) return null;
    const allowed = signup ? ["email", "password", "name"] : ["email", "password"];
    if (Object.keys(body).some(key => !allowed.includes(key))) return null;
    if (typeof body.email !== "string" || typeof body.password !== "string") return null;
    const email = body.email.trim().toLowerCase();
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || /[\x00-\x1f\x7f]/.test(email)) return null;
    const password = body.password;
    if (password.length < (signup ? 12 : 1) || password.length > 128) return null;
    if (!signup) return { email, password };
    if (typeof body.name !== "string") return null;
    const name = body.name.trim();
    if (name.length < 2 || name.length > 80 || /[\x00-\x1f\x7f]/.test(name)) return null;
    return { email, password, name };
}

export const publicUser = row => ({ id: row.id, name: row.name, email: row.email, role: row.role });
