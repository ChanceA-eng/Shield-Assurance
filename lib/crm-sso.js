import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const adminPath = "/admin/";
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const defaultOrigins = ["https://shield-assurance-crm.vercel.app"];
const digest = value => createHash("sha256").update(value).digest("hex");

export function verifyCrmHandoff(token, secret, now = Date.now()) {
    const parts = String(token || "").split(".");
    if (parts.length !== 3 || parts[0] !== "v1" || !secret || secret.length < 32) return null;
    const expected = createHmac("sha256", secret).update(`${parts[0]}.${parts[1]}`).digest();
    const actual = Buffer.from(parts[2], "base64url");
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
    let payload;
    try { payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")); }
    catch { return null; }
    const seconds = Math.floor(now / 1000);
    const email = String(payload?.email || "").trim().toLowerCase();
    if (payload?.iss !== "shield-crm" || payload.aud !== "shield-website-admin") return null;
    if (!Number.isInteger(payload.iat) || !Number.isInteger(payload.exp) || payload.exp <= seconds || payload.iat > seconds + 30 || payload.exp - payload.iat > 120) return null;
    if (typeof payload.jti !== "string" || payload.jti.length < 16 || email.length > 254 || !emailPattern.test(email)) return null;
    return { email, jti: payload.jti, crmUserId: String(payload.sub || "") };
}

const readToken = (body) => {
    if (body && typeof body === "object") return String(body.token || "");
    return new URLSearchParams(String(body || "")).get("token") || "";
};

export function crmSsoHandler() {
    return async (req, res) => {
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("Referrer-Policy", "no-referrer");
        const fail = (reason) => { res.statusCode = 303; res.setHeader("Location", `${adminPath}?sso=${reason}`); return res.end(); };
        if (req.method !== "POST") { res.setHeader("Allow", "POST"); res.statusCode = 405; return res.end(); }
        const origins = new Set([...defaultOrigins, ...String(process.env.CRM_SSO_ALLOWED_ORIGINS || "").split(",").map(value => value.trim()).filter(Boolean)]);
        if (!origins.has(String(req.headers.origin || ""))) return fail("expired");
        const base = process.env.SUPABASE_URL;
        const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
        const claims = verifyCrmHandoff(readToken(req.body), process.env.CRM_SSO_SECRET || "");
        if (!base || !key || !process.env.CRM_SSO_SECRET) return fail("unavailable");
        if (!claims) return fail("expired");
        const headers = { apikey: key, ...(/^sb_secret_/.test(key) ? {} : { Authorization: `Bearer ${key}` }), "Content-Type": "application/json" };
        const request = async (path, options = {}) => {
            const response = await fetch(`${base}${path}`, { ...options, headers: { ...headers, ...options.headers } });
            if (!response.ok) throw new Error(`Account service failed (${response.status}).`);
            const text = await response.text();
            return text ? JSON.parse(text) : null;
        };
        const reserve = (value, limit, seconds) => request("/rest/v1/rpc/reserve_account_email", {
            method: "POST", body: JSON.stringify({ p_key: digest(value), p_limit: limit, p_seconds: seconds })
        });
        try {
            if (!(await reserve(`crm-sso:${claims.jti}`, 1, 600))) return fail("expired");
            if (!(await reserve(`crm-sso-email:${claims.email}`, 30, 3600))) return fail("busy");
            const [profile] = await request(`/rest/v1/profiles?email=eq.${encodeURIComponent(claims.email)}&select=id,active`);
            if (!profile?.active) return fail("no-access");
            const generated = await request("/auth/v1/admin/generate_link", { method: "POST", body: JSON.stringify({ type: "magiclink", email: claims.email }) });
            const userId = generated?.id || generated?.user?.id;
            const hash = generated?.hashed_token || generated?.properties?.hashed_token;
            if (!hash || userId !== profile.id) return fail("no-access");
            await request("/rest/v1/account_audit", {
                method: "POST", headers: { Prefer: "return=minimal" },
                body: JSON.stringify({ subject_id: profile.id, actor_id: profile.id, action: "crm_sign_in", details: { crm_user_id: claims.crmUserId } })
            }).catch(error => console.error("CRM sign-in audit could not be saved.", error.message));
            const nonce = randomBytes(16).toString("base64");
            const handoff = JSON.stringify({ hash, at: Date.now() }).replace(/</g, "\\u003c");
            res.statusCode = 200;
            res.setHeader("Content-Type", "text/html; charset=utf-8");
            res.setHeader("Content-Security-Policy", `default-src 'none'; script-src 'nonce-${nonce}'; base-uri 'none'; frame-ancestors 'none'`);
            res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
            res.setHeader("X-Robots-Tag", "noindex, nofollow");
            return res.end(`<!doctype html><meta charset="utf-8"><title>Opening admin</title><script nonce="${nonce}">try{sessionStorage.setItem("shield-crm-sso",JSON.stringify(${handoff}))}catch(e){}location.replace("${adminPath}")</script>`);
        } catch (error) {
            console.error("CRM sign-in handoff failed.", error.message);
            return fail("unavailable");
        }
    };
}
