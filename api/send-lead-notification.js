import { emailConfigured, sendEmail } from "../lib/email.js";

const ALLOWED_ORIGINS = new Set([
  "https://www.shield-assurance.com",
  "https://shield-assurance.com",
  "http://127.0.0.1:8000",
  "http://localhost:8000"
]);

const applyCorsHeaders = (req, res) => {
  const origin = String((req && req.headers && req.headers.origin) || "").trim();
  const allowOrigin = ALLOWED_ORIGINS.has(origin) ? origin : "https://www.shield-assurance.com";
  res.setHeader("Access-Control-Allow-Origin", allowOrigin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, x-api-key");
};

export default async function handler(req, res) {
  applyCorsHeaders(req, res);

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const result = await sendLeadEmails(req.body && typeof req.body === "object" ? req.body : {});
    return res.status(result.internalSent ? 200 : 502).json(result);
  } catch (error) {
    console.error("Lead notification failed.", error.message);
    return res.status(500).json({ error: error.message || "Failed to send lead notification" });
  }
}

export async function sendLeadEmails(body) {
  const fromName = process.env.EMAIL_FROM_NAME || "Shield Assurance LLC";
  const toEmail = process.env.EMAIL_NOTIFICATION_TO || process.env.RESEND_REPLY_TO || "camani@shield-assurance.com";
  const officePhone = process.env.EMAIL_OFFICE_PHONE || "520.783.6332";
  const mailingAddress = process.env.EMAIL_POSTAL_ADDRESS || "1718 E Speedway Blvd, Tucson, AZ 85719 (mailing only)";
  const websiteUrl = process.env.SITE_URL || "https://www.shield-assurance.com";
  const senderCategory = process.env.EMAIL_SENDER_CATEGORY || "Shield Assurance Team";
  if (!emailConfigured()) throw new Error("Server misconfiguration: missing RESEND_API_KEY or RESEND_FROM_EMAIL, or sending is disabled.");

  const fullName = String(body.fullName || "Unknown").trim();
  const primaryLabel = String(body.primaryLabel || body.insuranceLine || "General Inquiry").trim();
  const azZip = String(body.azZip || "").trim();
  const phone = String(body.phone || "").trim();
  const email = String(body.email || "").trim();
  const summary = String(body.summary || body.riskDetails || "No additional details provided.").trim();
  const riskDetails = String(body.riskDetails || body.summary || "No additional details provided.").trim();
  const submissionId = String(body.submissionId || "").trim();
  const sourcePage = String(body.sourcePage || "").trim();
  const attribution = body.campaignAttribution && typeof body.campaignAttribution === "object" ? body.campaignAttribution : {};
  const lastTouch = attribution.lastTouch && typeof attribution.lastTouch === "object" ? attribution.lastTouch : {};
  const campaignLine = [lastTouch.utm_source, lastTouch.utm_medium, lastTouch.utm_campaign].filter(Boolean).join(" / ") || "Not tagged";

  const internalMsg = {
    to: toEmail,
    subject: `New Lead Captured: ${fullName} (${primaryLabel})`,
    text:
`You have received a new consultation submission from your website.

Client Name: ${fullName}
Line of Insurance: ${primaryLabel}
ZIP Code: ${azZip || "Not provided"}
Phone: ${phone || "Not provided"}
Email: ${email || "Not provided"}
Submission ID: ${submissionId || "Not provided"}
Source Page: ${sourcePage || "Not provided"}
Campaign: ${campaignLine}

Coverage Summary:
${summary}

Full Submission Details:
${riskDetails}`
  };

  const prospectName = fullName && fullName !== "Unknown" ? fullName : "there";
  const prospectSubject = body.businessReview ? "We received your business review request - Shield Assurance LLC" : "We received your quote request - Shield Assurance LLC";
  const prospectMsg = {
    to: email,
    subject: prospectSubject,
    replyTo: process.env.RESEND_REPLY_TO || toEmail,
    text:
`Hi ${prospectName},

Thank you for requesting a coverage review with Shield Assurance LLC. We received your information.

What happens next?
${body.businessReview ? "An advisor will review your business information and follow up using your preferred contact method. This request is not an instant quote and does not bind coverage." : "Our team is reviewing your details and matching options from our independent carriers. An advisor will reach out shortly."}

If you have updates before we call, reply to this email or call ${officePhone}.

Best regards,
${fromName}
${senderCategory}
${mailingAddress}
${websiteUrl}`
  };

  const results = await Promise.allSettled([
    body.skipInternal ? Promise.resolve() : sendEmail(internalMsg),
    ...(email ? [body.skipConfirmation ? Promise.resolve() : sendEmail(prospectMsg)] : [])
  ]);
  const internalSent = results[0].status === "fulfilled";
  const confirmationSent = Boolean(email) && results[1].status === "fulfilled";
  const failures = results.flatMap((result, index) => result.status === "rejected"
    ? [`${index === 0 ? "Agency notification" : "Customer confirmation"}: ${result.reason.message}`] : []);
  if (failures.length) {
    console.error("Lead email delivery failed.", failures.join("; "));
    return {
      ok: false, internalSent, confirmationSent,
      warning: "One or more submission emails could not be sent.",
      details: failures.join("; ")
    };
  }
  return { ok: true, internalSent, confirmationSent };
}
