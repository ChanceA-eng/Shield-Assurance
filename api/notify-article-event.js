import { emailConfigured, sendEmail } from "../lib/email.js";

const ALLOWED_ORIGINS = new Set([
  "https://www.shield-assurance.com",
  "https://shield-assurance.com",
  "http://127.0.0.1:8000",
  "http://localhost:8000"
]);

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const getJwtClaims = (token) => {
  try {
    return JSON.parse(Buffer.from(String(token).split(".")[1], "base64url").toString("utf8"));
  } catch (_) {
    return {};
  }
};

const getProjectRef = (url) => {
  try {
    return new URL(url).hostname.split(".")[0];
  } catch (_) {
    return "";
  }
};

const applyCorsHeaders = (req, res) => {
  const origin = String((req && req.headers && req.headers.origin) || "").trim();
  const allowOrigin = ALLOWED_ORIGINS.has(origin) ? origin : "https://www.shield-assurance.com";
  res.setHeader("Access-Control-Allow-Origin", allowOrigin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  return allowOrigin;
};

export default async function handler(req, res) {
  const origin = applyCorsHeaders(req, res);

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey || !emailConfigured()) {
    return res.status(500).json({ error: "Server misconfiguration: missing email or Supabase settings." });
  }

  const isSecretKey = /^sb_secret_/.test(serviceKey);
  const serviceRef = isSecretKey ? getProjectRef(supabaseUrl) : String(getJwtClaims(serviceKey).ref || "");
  if (!serviceRef || serviceRef !== getProjectRef(supabaseUrl)) {
    return res.status(500).json({ error: "The server Supabase URL and service key must belong to the same project." });
  }

  const serviceHeaders = { apikey: serviceKey, ...(!isSecretKey ? { Authorization: `Bearer ${serviceKey}` } : {}) };
  const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) {
    return res.status(401).json({ error: "Sign in again to continue." });
  }

  const callerResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { apikey: serviceKey, Authorization: `Bearer ${token}` }
  });
  if (!callerResponse.ok) {
    return res.status(401).json({ error: "Sign in again to continue." });
  }
  const caller = await callerResponse.json();
  const callerIssuer = String(getJwtClaims(token).iss || "");
  if (getProjectRef(callerIssuer) !== serviceRef) {
    return res.status(401).json({ error: "Your session belongs to a different Supabase project. Sign in to this site again." });
  }

  const body = req.body && typeof req.body === "object" ? req.body : {};
  const ids = (Array.isArray(body.notificationIds) ? body.notificationIds : [])
    .map((value) => String(value))
    .filter((value) => UUID_PATTERN.test(value))
    .slice(0, 20);
  if (!ids.length) {
    return res.status(400).json({ error: "No notifications to send." });
  }

  // Only alerts the caller created and that have not been emailed yet can be sent.
  const notificationResponse = await fetch(
    `${supabaseUrl}/rest/v1/notifications?id=in.(${ids.join(",")})&created_by=eq.${encodeURIComponent(caller.id)}&emailed_at=is.null&select=id,user_id,title,body,link`,
    { headers: serviceHeaders }
  );
  if (!notificationResponse.ok) {
    console.error("Article notifications could not be loaded.", { status: notificationResponse.status });
    return res.status(502).json({ error: "Notifications could not be loaded. No emails were sent." });
  }
  const notifications = await notificationResponse.json();
  if (!notifications.length) {
    return res.status(200).json({ ok: true, sent: 0 });
  }

  const recipientIds = [...new Set(notifications.map((item) => item.user_id))];
  const recipientResponse = await fetch(
    `${supabaseUrl}/rest/v1/profiles?id=in.(${recipientIds.join(",")})&active=eq.true&select=id,email,full_name`,
    { headers: serviceHeaders }
  );
  if (!recipientResponse.ok) {
    console.error("Article notification recipients could not be loaded.", { status: recipientResponse.status });
    return res.status(502).json({ error: "Notification recipients could not be loaded. No emails were sent." });
  }
  const recipients = await recipientResponse.json();
  const recipientById = new Map(recipients.map((person) => [person.id, person]));

  const fromName = process.env.EMAIL_FROM_NAME || "Shield Assurance LLC";
  const dashboardBase = `${origin}/admin/`;

  const sentIds = [];
  const failedIds = [];
  for (const item of notifications) {
    const person = recipientById.get(item.user_id);
    if (!person || !person.email) continue;

    const greeting = person.full_name ? `Hi ${person.full_name},` : "Hello,";
    const link = item.link ? `\n\nOpen it here: ${dashboardBase}${item.link}` : "";
    try {
      await sendEmail({
        to: person.email,
        subject: item.title,
        text: `${greeting}\n\n${item.body}${link}\n\n${fromName}`
      });
      sentIds.push(item.id);
    } catch (error) {
      console.error("Article notification email failed.", { notificationId: item.id, message: error.message });
      failedIds.push(item.id);
    }
  }

  if (sentIds.length) {
    const recorded = await fetch(`${supabaseUrl}/rest/v1/notifications?id=in.(${sentIds.join(",")})`, {
      method: "PATCH",
      headers: { ...serviceHeaders, "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify({ emailed_at: new Date().toISOString() })
    });
    if (!recorded.ok) {
      console.error("Article notification email status could not be saved.", { status: recorded.status, sentIds });
      return res.status(502).json({ ok: false, sent: sentIds.length, error: "Emails were accepted, but status recording failed. Do not retry immediately." });
    }
  }

  return res.status(failedIds.length ? 502 : 200).json({
    ok: failedIds.length === 0, sent: sentIds.length,
    ...(failedIds.length ? { error: "One or more notification emails could not be sent.", failedIds } : {})
  });
}
