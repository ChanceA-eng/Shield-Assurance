import { createHash } from "node:crypto";

const ALLOWED_ORIGINS = new Set([
  "https://www.shield-assurance.com",
  "https://shield-assurance.com",
  "http://127.0.0.1:8000",
  "http://localhost:8000"
]);
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TOKEN_PATTERN = /^[a-f0-9]{64}$/i;
const FIELD_LIMITS = {
  full_name: 160,
  email: 160,
  phone: 30,
  zip: 5,
  coverage_interest: 100,
  business_name: 160,
  business_type: 120,
  additional_details: 1200,
  submission_id: 36
};
let lastExpiryCleanupAt = 0;

const setCors = (req, res) => {
  const origin = String(req.headers?.origin || "").trim();
  res.setHeader("Access-Control-Allow-Origin", ALLOWED_ORIGINS.has(origin) ? origin : "https://www.shield-assurance.com");
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
};

const parseBody = (req) => {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") {
    try { return JSON.parse(req.body); } catch (_) { return null; }
  }
  return {};
};

const cleanText = (value, limit) => String(value || "")
  .replace(/[\u0000-\u001f\u007f]+/g, " ")
  .replace(/\s+/g, " ")
  .trim()
  .slice(0, limit);

const getTokenHash = (token) => createHash("sha256").update(token).digest("hex");
const getSupabaseServerKey = () => process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "";

const databaseRequest = async (url, serviceKey, path, options = {}) => {
  const response = await fetch(`${url.replace(/\/$/, "")}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: serviceKey,
      ...(/^sb_secret_/.test(serviceKey) ? {} : { Authorization: `Bearer ${serviceKey}` }),
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 500);
    throw new Error(`Draft storage failed (${response.status}): ${detail}`);
  }
  if (response.status === 204) return null;
  return response.json().catch(() => null);
};

const removeExpiredDrafts = async (url, serviceKey) => {
  const params = new URLSearchParams({ expires_at: `lt.${new Date().toISOString()}` });
  await databaseRequest(url, serviceKey, `ad_lead_drafts?${params.toString()}`, { method: "DELETE" });
};

const sanitizeAttribution = (value) => {
  const input = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const touch = (value) => {
    const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    const output = {};
    ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"].forEach((key) => {
      const text = cleanText(source[key], 200);
      if (text) output[key] = text;
    });
    const ids = source.clickIds && typeof source.clickIds === "object" && !Array.isArray(source.clickIds) ? source.clickIds : {};
    const clickIds = {};
    ["gclid", "gbraid", "wbraid", "fbclid", "msclkid", "ttclid"].forEach((key) => {
      const text = cleanText(ids[key], 500);
      if (text) clickIds[key] = text;
    });
    if (Object.keys(clickIds).length) output.clickIds = clickIds;
    if (String(source.landingPage || "").startsWith("/")) output.landingPage = cleanText(source.landingPage, 300);
    const referrer = cleanText(source.referrer, 500);
    if (referrer) output.referrer = referrer;
    const capturedAt = cleanText(source.capturedAt, 40);
    if (capturedAt) output.capturedAt = capturedAt;
    return output;
  };
  return {
    firstTouch: touch(input.firstTouch),
    lastTouch: touch(input.lastTouch),
    landingKind: cleanText(input.landingKind, 40)
  };
};

const sanitizePayload = (kind, value) => {
  const allowed = kind === "business"
    ? ["full_name", "email", "phone", "zip", "coverage_interest", "business_name", "business_type", "additional_details", "submission_id", "campaign_attribution"]
    : ["full_name", "email", "phone", "zip", "coverage_interest", "additional_details", "submission_id", "campaign_attribution"];
  const input = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  return Object.fromEntries(allowed.map((key) => [key, key === "campaign_attribution"
    ? sanitizeAttribution(input[key])
    : cleanText(input[key], FIELD_LIMITS[key] || 200)]));
};

const writeDraft = async (url, serviceKey, tokenHash, kind, payload, expiresAt) => {
  const row = {
    token_hash: tokenHash,
    landing_kind: kind,
    draft_payload: payload,
    expires_at: expiresAt,
    updated_at: new Date().toISOString()
  };
  await databaseRequest(url, serviceKey, "ad_lead_drafts?on_conflict=token_hash", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(row)
  });
};

const sendResumeEmail = async (email, kind, token) => {
  const apiKey = process.env.SENDGRID_API_KEY;
  if (!apiKey) throw new Error("Resume email is temporarily unavailable.");
  const configuredSiteUrl = String(process.env.SENDGRID_WEBSITE_URL || "www.shield-assurance.com").trim();
  const siteUrl = (/^https?:\/\//i.test(configuredSiteUrl) ? configuredSiteUrl : `https://${configuredSiteUrl}`).replace(/\/$/, "");
  const resumeUrl = `${siteUrl}/${kind}-coverage/?resume=${encodeURIComponent(token)}`;
  const fromEmail = process.env.SENDGRID_FROM_EMAIL || "camani@shield-assurance.com";
  const fromName = process.env.SENDGRID_FROM_NAME || "Shield Assurance LLC";
  const response = await fetch("https://api.sendgrid.com/v3/mail/send", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      personalizations: [{ to: [{ email }], subject: "Your secure Shield Assurance coverage request link" }],
      from: { email: fromEmail, name: fromName },
      reply_to: { email: process.env.SENDGRID_TO_EMAIL || "camani@shield-assurance.com", name: fromName },
      content: [{
        type: "text/plain",
        value: `Use this secure link to continue your ${kind} coverage request. It expires in 30 days.\n\n${resumeUrl}\n\nIf you did not request this link, you can ignore this email.`
      }]
    })
  });
  if (!response.ok) throw new Error("The resume link could not be sent. Please try again.");
};

export default async function handler(req, res) {
  setCors(req, res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = getSupabaseServerKey();
  if (!supabaseUrl || !serviceKey) return res.status(500).json({ error: "Draft storage is unavailable." });

  const body = parseBody(req);
  if (!body || !["personal", "business"].includes(body.kind)) return res.status(400).json({ error: "Invalid draft request." });
  const token = String(body.token || "");
  if (!TOKEN_PATTERN.test(token)) return res.status(400).json({ error: "Invalid resume token." });
  const tokenHash = getTokenHash(token);
  const params = new URLSearchParams({ token_hash: `eq.${tokenHash}`, select: "token_hash,landing_kind,draft_payload,expires_at,resume_email_sent_at", limit: "1" });

  try {
    if ((body.action === "load" || body.action === "send-link") && Date.now() - lastExpiryCleanupAt > 6 * 60 * 60 * 1000) {
      try {
        await removeExpiredDrafts(supabaseUrl, serviceKey);
        lastExpiryCleanupAt = Date.now();
      } catch (cleanupError) {
        console.warn("Expired ad draft cleanup failed.", cleanupError.message || cleanupError);
      }
    }
    if (body.action === "load") {
      const rows = await databaseRequest(supabaseUrl, serviceKey, `ad_lead_drafts?${params.toString()}`, { method: "GET" });
      const draft = Array.isArray(rows) ? rows[0] : null;
      if (!draft || draft.landing_kind !== body.kind || new Date(draft.expires_at).getTime() <= Date.now()) {
        return res.status(404).json({ error: "This resume link is expired or unavailable." });
      }
      return res.status(200).json({ ok: true, kind: draft.landing_kind, draft: draft.draft_payload });
    }

    if (body.action === "delete") {
      await databaseRequest(supabaseUrl, serviceKey, `ad_lead_drafts?token_hash=eq.${tokenHash}`, { method: "DELETE" });
      return res.status(200).json({ ok: true });
    }

    if (body.action !== "save" && body.action !== "send-link") return res.status(400).json({ error: "Invalid draft action." });
    const payload = sanitizePayload(body.kind, body.draft);
    if (body.action === "send-link") {
      const email = cleanText(body.email || payload.email, 160).toLowerCase();
      if (!EMAIL_PATTERN.test(email)) return res.status(400).json({ error: "Enter a valid email before requesting a resume link." });
      const rows = await databaseRequest(supabaseUrl, serviceKey, `ad_lead_drafts?${params.toString()}`, { method: "GET" });
      const existing = Array.isArray(rows) ? rows[0] : null;
      if (existing && existing.resume_email_sent_at && Date.now() - new Date(existing.resume_email_sent_at).getTime() < 60_000) {
        return res.status(429).json({ error: "A resume link was sent recently. Please check your inbox." });
      }
      payload.email = email;
      const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
      await writeDraft(supabaseUrl, serviceKey, tokenHash, body.kind, payload, expiresAt);
      await sendResumeEmail(email, body.kind, token);
      const updateParams = new URLSearchParams({ token_hash: `eq.${tokenHash}` });
      await databaseRequest(supabaseUrl, serviceKey, `ad_lead_drafts?${updateParams.toString()}`, {
        method: "PATCH",
        body: JSON.stringify({ resume_email_sent_at: new Date().toISOString() })
      });
      return res.status(200).json({ ok: true });
    }

    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    await writeDraft(supabaseUrl, serviceKey, tokenHash, body.kind, payload, expiresAt);
    return res.status(200).json({ ok: true });
  } catch (error) {
    console.error("Ad draft operation failed.", error.message || error);
    return res.status(500).json({ error: "We could not save this draft. Keep this tab open and try again." });
  }
}
