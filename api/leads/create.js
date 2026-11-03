import { randomUUID } from "node:crypto";
import { sendLeadEmails } from "../send-lead-notification.js";
import { sendLeadToCrm } from "../../lib/crm-lead-payload.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_DIGIT_PATTERN = /\d/g;
const ALLOWED_AI_STATUSES = new Set(["pending", "processing", "complete", "failed", "not_requested"]);
const ALLOWED_ORIGINS = new Set([
  "https://www.shield-assurance.com",
  "https://shield-assurance.com",
  "http://127.0.0.1:8000",
  "http://localhost:8000"
]);

const getSupabaseServerKey = () => process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const supabaseApiHeaders = (key) => ({
  apikey: key,
  ...(/^sb_secret_/.test(key) ? {} : { Authorization: `Bearer ${key}` })
});

const applyCorsHeaders = (req, res) => {
  const origin = String((req && req.headers && req.headers.origin) || "").trim();
  const allowOrigin = ALLOWED_ORIGINS.has(origin) ? origin : "https://www.shield-assurance.com";
  res.setHeader("Access-Control-Allow-Origin", allowOrigin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, x-api-key");
};

const readJsonBody = (req) => {
  if (!req || req.body == null) {
    return {};
  }

  if (typeof req.body === "string") {
    try {
      return JSON.parse(req.body || "{}");
    } catch (_) {
      return null;
    }
  }

  if (typeof req.body === "object") {
    return req.body;
  }

  return null;
};

const sanitizeText = (value, maxLength = 2000) => {
  return String(value || "")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
};

const sanitizeOptionalObject = (value) => {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
};

const sanitizeCampaignAttribution = (value) => {
  const input = sanitizeOptionalObject(value);
  const cleanTouch = (touchValue) => {
    const touch = sanitizeOptionalObject(touchValue);
    const cleaned = {};
    ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"].forEach((key) => {
      const field = sanitizeText(touch[key], 200);
      if (field) cleaned[key] = field;
    });
    const inputClickIds = sanitizeOptionalObject(touch.clickIds);
    const clickIds = {};
    ["gclid", "gbraid", "wbraid", "fbclid", "msclkid", "ttclid"].forEach((key) => {
      const field = sanitizeText(inputClickIds[key], 500);
      if (field) clickIds[key] = field;
    });
    if (Object.keys(clickIds).length) cleaned.clickIds = clickIds;
    const landingPage = sanitizeText(touch.landingPage, 300);
    if (landingPage.startsWith("/")) cleaned.landingPage = landingPage;
    const referrer = sanitizeText(touch.referrer, 500);
    if (referrer) cleaned.referrer = referrer;
    const capturedAt = sanitizeText(touch.capturedAt, 40);
    if (capturedAt) cleaned.capturedAt = capturedAt;
    return cleaned;
  };
  return {
    firstTouch: cleanTouch(input.firstTouch),
    lastTouch: cleanTouch(input.lastTouch),
    landingKind: sanitizeText(input.landingKind, 40)
  };
};

const normalizeInsuranceLine = (value) => {
  const normalized = sanitizeText(value, 120).toLowerCase();

  if (!normalized) {
    return "general";
  }

  if (normalized.includes("business") || normalized.includes("commercial")) {
    return "commercial";
  }

  if (normalized.includes("home") || normalized.includes("property") || normalized === "personal") {
    return "property";
  }

  if (normalized.includes("auto") || normalized.includes("fleet") || normalized.includes("vehicle")) {
    return "auto-fleet";
  }

  if (normalized.includes("bundle")) {
    return "bundle";
  }

  return normalized;
};

const normalizeStatus = (value, needsEnrichment) => {
  const normalized = sanitizeText(value, 60).toLowerCase();

  if (normalized === "in progress" || normalized === "in_progress" || normalized === "inprogress") {
    return "In Progress";
  }

  if (normalized === "quoted") {
    return "Quoted";
  }

  if (normalized === "enriched") {
    return "Enriched";
  }

  return needsEnrichment ? "New" : "New";
};

const normalizeAiStatus = (value, needsEnrichment) => {
  const normalized = sanitizeText(value, 40).toLowerCase();
  if (ALLOWED_AI_STATUSES.has(normalized)) {
    return normalized;
  }
  return needsEnrichment ? "pending" : "not_requested";
};

const normalizePhone = (value) => {
  const digits = String(value || "").match(PHONE_DIGIT_PATTERN) || [];
  const normalized = digits.join("").slice(0, 15);
  return normalized;
};

const insertRow = async (supabaseUrl, serviceKey, tableName, payload) => {
  const response = await fetch(`${supabaseUrl}/rest/v1/${tableName}`, {
    method: "POST",
    signal: AbortSignal.timeout(tableName === "operations_log" ? 2000 : 5000),
    headers: {
      ...supabaseApiHeaders(serviceKey),
      "Content-Type": "application/json",
      Prefer: "return=representation"
    },
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    const body = await response.text();
    const error = new Error(`Supabase ${tableName} insert failed (${response.status}): ${body}`);
    error.status = response.status;
    throw error;
  }

  const rows = await response.json();
  return Array.isArray(rows) ? rows[0] : rows;
};

const getLeadBySubmissionId = async (supabaseUrl, serviceKey, submissionId) => {
  const query = new URLSearchParams({
    select: "*",
    submission_id: `eq.${submissionId}`,
    limit: "1"
  });
  const response = await fetch(`${supabaseUrl}/rest/v1/leads?${query.toString()}`, {
    signal: AbortSignal.timeout(5000),
    headers: supabaseApiHeaders(serviceKey)
  });
  if (!response.ok) return null;
  const rows = await response.json();
  return Array.isArray(rows) ? rows[0] || null : null;
};

const insertLeadOnce = async (supabaseUrl, serviceKey, payload) => {
  try {
    return { lead: await insertRow(supabaseUrl, serviceKey, "leads", payload), created: true };
  } catch (error) {
    const existing = await getLeadBySubmissionId(supabaseUrl, serviceKey, payload.submission_id).catch(() => null);
    if (existing) return { lead: existing, created: false };
    throw error;
  }
};

const logOperationSafely = async (supabaseUrl, serviceKey, payload) => {
  try {
    await insertRow(supabaseUrl, serviceKey, "operations_log", payload);
  } catch (error) {
    console.error("Lead operation log write failed.", error.message || error);
  }
};

const triggerEnrichment = async (supabaseUrl, serviceKey, lead) => {
  const endpoint = sanitizeText(process.env.LEAD_ENRICHMENT_WEBHOOK_URL || "", 500);
  if (!endpoint || !lead.needs_enrichment) {
    return { triggered: false };
  }

  const response = await fetch(endpoint, {
    method: "POST",
    signal: AbortSignal.timeout(5000),
    headers: {
      "Content-Type": "application/json",
      "x-internal-token": sanitizeText(process.env.LEAD_ENRICHMENT_WEBHOOK_TOKEN || "", 500)
    },
    body: JSON.stringify({
      leadId: lead.id,
      source: lead.source,
      ai_status: lead.ai_status,
      supabaseUrl,
      hasServiceRole: Boolean(serviceKey)
    })
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Lead enrichment trigger failed (${response.status}): ${body}`);
  }

  return { triggered: true };
};

export default async function handler(req, res) {
  applyCorsHeaders(req, res);

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = getSupabaseServerKey();
  if (!supabaseUrl || !serviceKey) {
    return res.status(500).json({ error: "Server misconfiguration: missing Supabase env vars" });
  }

  const body = readJsonBody(req);
  if (!body) {
    return res.status(400).json({ error: "Invalid JSON body" });
  }

  if (sanitizeText(body.website, 200)) {
    return res.status(200).json({ ok: true, accepted: true, spam: true });
  }

  const metadata = { ...sanitizeOptionalObject(body.metadata) };
  delete metadata.notification;
  if (metadata.campaignAttribution) {
    metadata.campaignAttribution = sanitizeCampaignAttribution(metadata.campaignAttribution);
  }
  const leadContext = sanitizeOptionalObject(body.lead_context);
  const requestedSubmissionId = sanitizeText(body.submission_id || body.submissionId, 36);
  if (requestedSubmissionId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestedSubmissionId)) {
    return res.status(400).json({ error: "Invalid submission ID" });
  }
  const submissionId = requestedSubmissionId || randomUUID();
  const clientName = sanitizeText(body.client_name || body.clientName || body.fullName || body.name, 160);
  const email = sanitizeText(body.email, 160).toLowerCase();
  const phone = normalizePhone(body.phone);
  const insuranceLine = normalizeInsuranceLine(body.insurance_line || body.insuranceLine || body.coverage_type || body.coverageType);
  let riskDetails = sanitizeText(body.risk_details || body.riskDetails || body.requirements || body.message, 8000);
  const intakeRoute = sanitizeText(body.intake_route || body.intakeRoute || "general", 160);
  const sourcePage = sanitizeText(body.source_page || body.sourcePage || req.headers.referer || "website", 500);
  const source = sanitizeText(body.source || metadata.crmSource || "website", 120) || "website";
  const producerId = sanitizeText(body.producer_id || body.producerId, 120) || null;
  const needsEnrichment = body.needs_enrichment === false || body.needsEnrichment === false ? false : true;
  const aiStatus = normalizeAiStatus(body.ai_status || body.aiStatus, needsEnrichment);
  const status = normalizeStatus(body.status, needsEnrichment);

  if (!clientName) {
    return res.status(400).json({ error: "Client name is required" });
  }

  const businessReview = intakeRoute === "business-review-v1" && insuranceLine === "commercial";
  const personalReview = intakeRoute === "personal-review-v1";
  const guidedReview = businessReview || intakeRoute === "coverage-guide-intake-v3" || personalReview;
  if (personalReview && !["home", "auto", "both"].includes(metadata.coverage)) {
    return res.status(400).json({ error: "Choose the personal coverage you would like to discuss." });
  }
  if (guidedReview) {
    const consent = sanitizeOptionalObject(metadata.contactConsent);
    if (consent.accepted !== true || consent.version !== "2026-10-26") {
      return res.status(400).json({ error: "Please read and accept the contact agreement before submitting." });
    }
    metadata.contactConsent = {
      accepted: true, version: "2026-10-26", recordedAt: new Date().toISOString(),
      privacyPolicy: "/privacy-policy/", termsOfUse: "/terms-of-use/",
      scope: "Phone or email contact about this request"
    };
    riskDetails = String(body.risk_details || body.riskDetails || "")
      .split(/\r?\n/).map((line) => sanitizeText(line, 1600)).join("\n").trim().slice(0, 8000);
  }
  const preferredContactMethod = metadata.preferredContactMethod;
  if ((businessReview || personalReview) && !["email", "phone"].includes(preferredContactMethod)) {
    return res.status(400).json({ error: "Choose a preferred contact method" });
  }
  if (!EMAIL_PATTERN.test(email)) {
    return res.status(400).json({ error: "A valid email address is required" });
  }

  if (phone.length < 10 || phone.length > 15) {
    return res.status(400).json({ error: "A valid phone number is required" });
  }

  if (!riskDetails) {
    return res.status(400).json({ error: "Risk details are required" });
  }

  const submittedAt = new Date().toISOString();
  const leadPayload = {
    submission_id: submissionId,
    submission_date: submittedAt,
    client_name: clientName,
    email,
    phone,
    insurance_line: insuranceLine,
    risk_details: riskDetails,
    status,
    intake_route: intakeRoute,
    source_page: sourcePage,
    source,
    needs_enrichment: needsEnrichment,
    ai_status: aiStatus,
    lead_context: leadContext,
    producer_id: producerId,
    metadata
  };

  try {
    const insertResult = await insertLeadOnce(supabaseUrl, serviceKey, leadPayload);
    const insertedLead = insertResult.lead;
    if (!insertResult.created && !guidedReview) {
      return res.status(200).json({ ok: true, lead: insertedLead, duplicate: true, crmForwarded: false, enrichmentTriggered: false });
    }

    const notify = async () => {
      if (!guidedReview) return { warning: "", confirmationSent: false };
      try {
        const previous = insertedLead.metadata?.notification || {};
        const confirmationAlreadySent = previous.confirmationSent === true && insertedLead.email === email;
        if (confirmationAlreadySent && previous.internalSent === true) return { warning: "", confirmationSent: true };
        const notification = await sendLeadEmails({
          fullName: clientName, primaryLabel: businessReview ? "Business Coverage Review"
            : personalReview ? ({ home: "Home Coverage Review", auto: "Auto Coverage Review", both: "Home and Auto Coverage Review" }[metadata.coverage] || "Personal Coverage Review") : insuranceLine,
          email, phone, azZip: metadata.zip || metadata.routing?.zipCode || "",
          summary: riskDetails, riskDetails, submissionId, sourcePage, businessReview,
          skipInternal: previous.internalSent === true, skipConfirmation: confirmationAlreadySent
        });
        const saveNotification = await fetch(`${supabaseUrl}/rest/v1/leads?id=eq.${encodeURIComponent(insertedLead.id)}`, {
          method: "PATCH", signal: AbortSignal.timeout(3000),
          headers: { ...supabaseApiHeaders(serviceKey), "Content-Type": "application/json" },
          body: JSON.stringify({
            email,
            metadata: { ...insertedLead.metadata, notification: {
              internalSent: notification.internalSent, confirmationSent: notification.confirmationSent,
              attemptedAt: new Date().toISOString()
            } }
          })
        });
        if (!saveNotification.ok) throw new Error(`Email receipt update failed (${saveNotification.status}).`);
        const notificationWarning = notification.warning || "";
        if (notificationWarning) {
          await logOperationSafely(supabaseUrl, serviceKey, {
            lead_id: insertedLead.id, event_type: "lead_notification_failed", status: "error",
            source, details: notification.details || notificationWarning,
            payload: { intakeRoute, internalSent: notification.internalSent, confirmationSent: notification.confirmationSent }
          });
        }
        return { warning: notificationWarning, confirmationSent: notification.confirmationSent };
      } catch (notificationError) {
        console.error("Saved lead email notification failed.", notificationError.message);
        await logOperationSafely(supabaseUrl, serviceKey, {
          lead_id: insertedLead.id, event_type: "lead_notification_failed", status: "error",
          source, details: notificationError.message || "Unknown notification error", payload: { intakeRoute }
        });
        return { warning: "Your request was received but email notification could not be confirmed.", confirmationSent: false };
      }
    };
    const forward = async () => {
      if (!insertResult.created) return { forwarded: false };
      try {
        return await sendLeadToCrm(insertedLead, { timeoutMs: 5000 });
      } catch (crmError) {
        await logOperationSafely(supabaseUrl, serviceKey, {
          lead_id: insertedLead.id, event_type: "crm_forward_failed", status: "error",
          source, details: crmError.message || "Unknown CRM forwarding error", payload: { sourcePage, intakeRoute }
        });
        return { forwarded: false };
      }
    };
    const enrich = async () => {
      if (!insertResult.created) return { triggered: false };
      try {
        return await triggerEnrichment(supabaseUrl, serviceKey, insertedLead);
      } catch (enrichmentError) {
        await logOperationSafely(supabaseUrl, serviceKey, {
          lead_id: insertedLead.id, event_type: "lead_enrichment_trigger_failed", status: "error",
          source, details: enrichmentError.message || "Unknown enrichment trigger error", payload: { needsEnrichment }
        });
        return { triggered: false };
      }
    };
    const [notification, crmForward, enrichment] = await Promise.all([notify(), forward(), enrich()]);

    await logOperationSafely(supabaseUrl, serviceKey, {
      lead_id: insertedLead.id,
      event_type: insertResult.created ? "lead_created" : "lead_confirmation_retried",
      status: "success",
      source,
      details: insertResult.created ? `Lead created from ${sourcePage}` : `Confirmation retried from ${sourcePage}`,
      payload: {
        insurance_line: insertedLead.insurance_line,
        intake_route: insertedLead.intake_route,
        crmForwarded: crmForward.forwarded,
        crmResult: crmForward.result || crmForward.reason || null,
        crmLeadId: crmForward.crmLeadId || null,
        enrichmentTriggered: enrichment.triggered,
        needs_enrichment: insertedLead.needs_enrichment,
        ai_status: insertedLead.ai_status
      }
    });

    return res.status(200).json({
      ok: true,
      lead: insertedLead,
      duplicate: !insertResult.created,
      notificationWarning: notification.warning,
      confirmationSent: notification.confirmationSent,
      crmForwarded: Boolean(crmForward.forwarded),
      enrichmentTriggered: Boolean(enrichment.triggered)
    });
  } catch (error) {
    return res.status(500).json({ error: error.message || "Failed to create lead" });
  }
}