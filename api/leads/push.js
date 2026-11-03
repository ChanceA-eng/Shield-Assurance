import access from "../../access-control.js";
import { crmEndpoint, sendLeadToCrm } from "../../lib/crm-lead-payload.js";

const origins = new Set(["https://www.shield-assurance.com", "https://shield-assurance.com", "http://127.0.0.1:8000", "http://localhost:8000"]);
const leadIdPattern = /^[1-9]\d{0,17}$/;
const RESULT_MESSAGES = {
  created: "Added to the CRM pipeline as a new lead.",
  updated: "Already in the CRM. Missing details on the card were filled in from this submission.",
  already_in_crm: "Already in the CRM pipeline. The card already has these details.",
  merged: "Added to the existing CRM card for this contact. The earlier details were kept in its history.",
  accepted: "The CRM accepted this lead."
};

export const pushMessage = (result) => RESULT_MESSAGES[result] || RESULT_MESSAGES.accepted;

export function pipelineStatus(lead, logs = []) {
  const manual = lead?.metadata?.pipeline && typeof lead.metadata.pipeline === "object" ? lead.metadata.pipeline : null;
  const created = logs.find((row) => row.event_type === "lead_created");
  const failed = logs.find((row) => row.event_type === "crm_forward_failed");
  const automatic = created
    ? { at: created.created_at, forwarded: created.payload?.crmForwarded === true, result: created.payload?.crmResult || null, error: failed?.details || null }
    : null;
  return { manual, automatic };
}

export default async function handler(req, res) {
  const origin = String(req.headers.origin || "");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Vary", "Origin");
  if (origins.has(origin)) res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (!["GET", "POST"].includes(req.method)) return res.status(405).json({ error: "Method not allowed." });
  if (origin && !origins.has(origin)) return res.status(403).json({ error: "This origin is not allowed." });

  const base = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) return res.status(503).json({ error: "Lead storage is not configured." });
  const serviceHeaders = { apikey: key, ...(/^sb_secret_/.test(key) ? {} : { Authorization: `Bearer ${key}` }), "Content-Type": "application/json" };
  const request = async (path, options = {}) => {
    const response = await fetch(`${base}${path}`, { ...options, signal: AbortSignal.timeout(5000), headers: { ...serviceHeaders, ...options.headers } });
    if (!response.ok) throw new Error(`Lead storage request failed (${response.status}).`);
    const body = await response.text();
    return body ? JSON.parse(body) : null;
  };

  const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!token) return res.status(401).json({ error: "Sign in again." });
  const callerResponse = await fetch(`${base}/auth/v1/user`, { headers: { apikey: key, Authorization: `Bearer ${token}` } });
  if (!callerResponse.ok) return res.status(401).json({ error: "Sign in again." });
  const caller = await callerResponse.json();
  const [profile] = await request(`/rest/v1/profiles?id=eq.${encodeURIComponent(caller.id)}&select=id,email,is_owner,active,permissions`);
  const permission = req.method === "GET" ? "leads.view" : "leads.edit";
  if (!access.can(profile, permission)) return res.status(403).json({ error: "Your account cannot route requests to the pipeline." });

  const leadId = String((req.method === "GET" ? req.query?.id : req.body?.id) || "").trim();
  if (!leadIdPattern.test(leadId)) return res.status(400).json({ error: "Choose a saved request." });
  const [lead] = await request(`/rest/v1/leads?id=eq.${leadId}&select=*`);
  if (!lead) return res.status(404).json({ error: "This request no longer exists." });
  const configured = Boolean(crmEndpoint());

  if (req.method === "GET") {
    const logs = await request(`/rest/v1/operations_log?lead_id=eq.${leadId}&event_type=in.(lead_created,crm_forward_failed)&select=event_type,created_at,details,payload&order=created_at.desc&limit=5`).catch(() => []);
    return res.status(200).json({ configured, ...pipelineStatus(lead, logs || []) });
  }

  if (!configured) return res.status(503).json({ error: "The CRM connection is not configured on the server." });
  const at = new Date().toISOString();
  let outcome;
  try {
    const sent = await sendLeadToCrm(lead, { push: true, timeoutMs: 10000 });
    if (!sent.forwarded) throw new Error(sent.reason === "sync_token_not_configured" ? "The CRM sync token is not configured on the server." : "The CRM connection is not configured on the server.");
    outcome = { ok: true, at, by: profile.email || caller.email || null, result: sent.result, crmLeadId: sent.crmLeadId, updatedFields: sent.updatedFields, message: pushMessage(sent.result) };
  } catch (error) {
    outcome = { ok: false, at, by: profile.email || caller.email || null, error: String(error.message || "The CRM did not respond.").slice(0, 300) };
  }

  const pipeline = { ...(lead.metadata?.pipeline || {}), lastAttemptAt: at, lastAttemptBy: outcome.by, lastResult: outcome.ok ? outcome.result : "failed", lastError: outcome.ok ? null : outcome.error };
  if (outcome.ok) Object.assign(pipeline, { lastPushedAt: at, lastPushedBy: outcome.by, crmLeadId: outcome.crmLeadId || pipeline.crmLeadId || null });
  const saved = await request(`/rest/v1/leads?id=eq.${leadId}`, {
    method: "PATCH", headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ metadata: { ...(lead.metadata || {}), pipeline } })
  }).then(() => true, () => false);
  await request("/rest/v1/operations_log", {
    method: "POST", headers: { Prefer: "return=minimal" },
    body: JSON.stringify({
      lead_id: leadId, event_type: "pipeline_push", status: outcome.ok ? "success" : "error", source: "admin",
      details: outcome.ok ? outcome.message : outcome.error,
      payload: { by: outcome.by, result: outcome.result || "failed", crmLeadId: outcome.crmLeadId || null, updatedFields: outcome.updatedFields || [] }
    })
  }).catch(() => null);

  if (!outcome.ok) return res.status(502).json({ error: `Not pushed. ${outcome.error}`, pipeline });
  return res.status(200).json({ ok: true, result: outcome.result, crmLeadId: outcome.crmLeadId, updatedFields: outcome.updatedFields, message: outcome.message, pipeline, statusSaved: saved });
}
