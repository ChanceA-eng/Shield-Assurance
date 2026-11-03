import { createHash } from "node:crypto";
import access from "../access-control.js";

const origins = new Set(["https://www.shield-assurance.com", "https://shield-assurance.com", "http://127.0.0.1:8000", "http://localhost:8000"]);
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const canonical = "https://www.shield-assurance.com/admin/";
const digest = value => createHash("sha256").update(value).digest("hex");

export function accountEmailHandler({ recoveryOnly = false } = {}) {
    return async (req, res) => {
        const origin = String(req.headers.origin || "");
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("Vary", "Origin");
        if (origins.has(origin)) res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
        if (req.method === "OPTIONS") return res.status(204).end();
        if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed." });
        if (origin && !origins.has(origin)) return res.status(403).json({ error: "This origin is not allowed." });
        const base = process.env.SUPABASE_URL;
        const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
        const mailKey = process.env.SENDGRID_API_KEY;
        const from = process.env.SENDGRID_FROM_EMAIL;
        if (!base || !key || !mailKey || !from) return res.status(503).json({ error: "Account email is not configured. Contact the site owner." });
        const serviceHeaders = { apikey: key, ...(/^sb_secret_/.test(key) ? {} : { Authorization: `Bearer ${key}` }), "Content-Type": "application/json" };
        const request = async (path, options = {}) => {
            const response = await fetch(`${base}${path}`, { ...options, headers: { ...serviceHeaders, ...options.headers } });
            if (!response.ok) {
                const error = await response.json().catch(() => ({}));
                throw new Error(error.message || error.msg || error.error_description || `Account service failed (${response.status}).`);
            }
            const text = await response.text();
            return text ? JSON.parse(text) : null;
        };
        const audit = (subject, action, details = {}, actor = null) => request("/rest/v1/account_audit", {
            method: "POST", headers: { Prefer: "return=minimal" },
            body: JSON.stringify({ subject_id: subject, actor_id: actor, action, details })
        });
        const reserve = async (key, limit, seconds) => request("/rest/v1/rpc/reserve_account_email", {
            method: "POST", body: JSON.stringify({ p_key: digest(key), p_limit: limit, p_seconds: seconds })
        });
        let subject = null;
        let actor = null;
        let mailAccepted = false;
        try {
            const body = req.body && typeof req.body === "object" ? req.body : {};
            const email = String(body.email || "").trim().toLowerCase();
            if (email.length > 254 || !emailPattern.test(email)) return res.status(400).json({ error: "Enter a valid email address." });
            const action = recoveryOnly ? "reset" : body.action || "invite";
            if (!["invite", "resend", "reset"].includes(action)) return res.status(400).json({ error: "Unknown account email action." });
            if (!recoveryOnly) {
                const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
                if (!token) return res.status(401).json({ error: "Sign in again." });
                const callerResponse = await fetch(`${base}/auth/v1/user`, { headers: { apikey: key, Authorization: `Bearer ${token}` } });
                if (!callerResponse.ok) return res.status(401).json({ error: "Sign in again." });
                const caller = await callerResponse.json();
                const [profile] = await request(`/rest/v1/profiles?id=eq.${encodeURIComponent(caller.id)}&select=id,is_owner,active`);
                if (!profile?.is_owner || !profile.active) return res.status(403).json({ error: "Only the owner can manage account emails." });
                actor = caller.id;
            } else {
                const ip = String(req.headers["x-vercel-forwarded-for"] || req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "unknown").split(",")[0].trim();
                if (!(await reserve(`recovery-ip:${ip}`, 10, 3600))) return res.status(429).json({ error: "Too many requests. Please try again later." });
            }
            if (!(await reserve(`account-email:${email}`, 3, 3600))) return res.status(429).json({ error: "Too many emails requested for this address. Wait an hour before retrying." });
            const [existing] = await request(`/rest/v1/profiles?email=eq.${encodeURIComponent(email)}&select=id,active,is_owner,role_title`);
            if (recoveryOnly && (!existing || !existing.active)) return res.status(200).json({ ok: true, message: "If this address has active access, a reset email will be requested." });
            if (!recoveryOnly && action !== "invite" && !existing) return res.status(404).json({ error: "Team account not found. Invite this person first." });
            if (!recoveryOnly && action === "invite" && existing) return res.status(409).json({ error: "This account already exists. Use Resend setup or Send reset link." });
            if (existing && !existing.active) return res.status(409).json({ error: "Restore this account's access before sending setup or recovery mail." });
            let permissions = [];
            let title = "";
            if (action === "invite") {
                if (!Array.isArray(body.permissions || []) || (body.permissions || []).some(permission => !access.keys.includes(permission))) {
                    return res.status(400).json({ error: "Choose only supported permissions." });
                }
                permissions = access.normalize(body.permissions || []);
                title = String(body.roleTitle || "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, 80);
            }
            subject = existing?.id || null;
            const fullName = String(body.fullName || "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, 120);
            const type = action === "invite" ? "invite" : "recovery";
            const generated = await request(`/auth/v1/admin/generate_link?redirect_to=${encodeURIComponent(canonical)}`, {
                method: "POST", body: JSON.stringify({ type, email, ...(action === "invite" ? { data: { full_name: fullName } } : {}) })
            });
            subject = generated.id || generated.user?.id || subject;
            const hash = generated.hashed_token || generated.properties?.hashed_token;
            if (!subject || !hash) throw new Error("The account service did not return a setup link.");
            if (action === "invite") {
                await request("/rest/v1/profiles", {
                    method: "POST", headers: { Prefer: "return=minimal" },
                    body: JSON.stringify({ id: subject, email, full_name: fullName, role: "author", role_title: title, permissions, active: true, invited_by: actor })
                });
            }
            await audit(subject, "email_requested", { kind: action }, actor);
            const link = `${canonical}?auth=${type}#token_hash=${encodeURIComponent(hash)}`;
            const setup = action !== "reset";
            const response = await fetch("https://api.sendgrid.com/v3/mail/send", {
                method: "POST",
                headers: { Authorization: `Bearer ${mailKey}`, "Content-Type": "application/json" },
                body: JSON.stringify({
                    personalizations: [{ to: [{ email }], subject: setup ? "Set up your Shield Assurance account" : "Reset your Shield Assurance password" }],
                    from: { email: from, name: process.env.SENDGRID_FROM_NAME || "Shield Assurance" },
                    tracking_settings: { click_tracking: { enable: false, enable_text: false }, open_tracking: { enable: false } },
                    content: [{ type: "text/plain", value: `Hello${fullName ? ` ${fullName}` : ""},\n\n${setup ? "Create your password to finish setting up your account." : "Choose a new password for your account."}\n\n${link}\n\nThis is a one-time link. If it has expired, request a fresh link from the live sign-in page. If you did not request this, ignore this email.\n\nShield Assurance` }]
                })
            });
            if (!response.ok) throw new Error(`The email provider rejected the request (${response.status}). The owner should check the verified sender, provider configuration, and email activity.`);
            mailAccepted = true;
            await audit(subject, "email_provider_accepted", { kind: action, provider: "sendgrid", message_id: response.headers.get("x-message-id") || null }, actor);
            return res.status(200).json({ ok: true, ...(recoveryOnly ? { message: "If this address has active access, a reset email will be requested." } : { id: subject, email, status: "provider_accepted" }) });
        } catch (error) {
            console.error("Account email request failed.", { message: error.message, subject, mailAccepted });
            if (subject && !mailAccepted) {
                try { await audit(subject, "email_failed", { message: error.message }, actor); }
                catch (auditError) { console.error("Account email failure audit could not be saved.", auditError.message); }
            }
            return res.status(502).json({ error: mailAccepted
                ? "The email provider accepted the message, but status recording failed. Do not retry immediately; check the recipient's inbox."
                : recoveryOnly ? "The email request could not be completed. Try again later or contact the site owner."
                    : `${error.message}${subject ? " The account may already exist; reload Team and use Resend setup after correcting the issue." : ""}` });
        }
    };
}
