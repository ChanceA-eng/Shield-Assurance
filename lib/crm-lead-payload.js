const record = (value) => (value && typeof value === "object" && !Array.isArray(value) ? value : {});
const text = (value, max = 500) => {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
};
const first = (...values) => values.map((value) => text(value)).find(Boolean) || "";
const titleCase = (value) => text(value).replace(/[-_]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
const optional = (entries) => Object.fromEntries(entries.filter(([, value]) => value !== "" && value != null && !(Array.isArray(value) && !value.length)));

const COVERAGE_LINES = { home: "Home", auto: "Auto", both: "Home + Auto", business: "Commercial", commercial: "Commercial" };
const INSURANCE_LINES = { commercial: "Commercial", property: "Property", "auto-fleet": "Auto", auto: "Auto", home: "Home" };

export function crmLineOfBusiness(lead) {
  const metadata = record(lead?.metadata);
  const personalCoverage = text(metadata.coverage || record(metadata.personalReview).coverage).toLowerCase();
  if (COVERAGE_LINES[personalCoverage]) return COVERAGE_LINES[personalCoverage];
  const guideCategory = text(record(metadata.guide).category).toLowerCase();
  if (guideCategory) return COVERAGE_LINES[guideCategory] || titleCase(guideCategory);
  const line = text(lead?.insurance_line).toLowerCase();
  return INSURANCE_LINES[line] || titleCase(line);
}

const primaryCoverage = (metadata) => {
  const personal = text(metadata.coverage || record(metadata.personalReview).coverage).toLowerCase();
  if (personal) return { home: "Home", auto: "Auto", both: "Home and auto" }[personal] || titleCase(personal);
  const guide = record(metadata.guide);
  const label = titleCase(guide.label || guide.category);
  if (label) return [label, text(guide.tier)].filter(Boolean).join(" - ");
  const interest = text(metadata.coverageInterest);
  return interest && !/^not sure/i.test(interest) ? interest : "";
};

const vehicleDetails = (metadata) => {
  const personal = record(metadata.personalReview);
  const auto = record(record(metadata.assets).auto);
  const vehicle = [auto.year, auto.make, auto.model].map((value) => text(value)).filter(Boolean).join(" ");
  const vin = first(personal.vin, auto.vin);
  const drivers = text(personal.drivers);
  return [vehicle, vin ? `VIN ${vin}` : "", drivers ? `${drivers} driver${drivers === "1" ? "" : "s"}` : ""].filter(Boolean).join(" | ");
};

const bundles = (metadata) => {
  const assets = record(metadata.assets);
  const list = Array.isArray(assets.bundleSelections) ? assets.bundleSelections : record(metadata.routingContext).bundleLines;
  return Array.isArray(list) ? [...new Set(list.map((item) => titleCase(item)).filter(Boolean))] : [];
};

export const crmEndpoint = (env = process.env) => text(env.CRM_LEAD_WEBHOOK_URL || env.CRM_ENDPOINT || "", 500);

export async function sendLeadToCrm(lead, { push = false, env = process.env, timeoutMs = 8000 } = {}) {
  const endpoint = crmEndpoint(env);
  if (!endpoint) return { forwarded: false, reason: "crm_webhook_not_configured" };
  const headers = { "Content-Type": "application/json" };
  const apiKey = text(env.CRM_LEAD_API_KEY || "", 500);
  if (apiKey) headers["x-api-key"] = apiKey;
  const syncToken = text(env.WEBSITE_SYNC_TOKEN || "", 500);
  if (push) {
    if (!syncToken) return { forwarded: false, reason: "sync_token_not_configured" };
    headers.Authorization = `Bearer ${syncToken}`;
  }
  const response = await fetch(endpoint, {
    method: "POST",
    signal: AbortSignal.timeout(timeoutMs),
    headers,
    body: JSON.stringify(push ? { ...buildCrmPayload(lead), pipeline_push: true } : buildCrmPayload(lead))
  });
  const body = await response.text();
  let data = {};
  try { data = body ? JSON.parse(body) : {}; } catch { data = {}; }
  if (!response.ok) {
    const error = new Error(`CRM returned ${response.status}: ${text(data.message || data.error || body, 300) || response.statusText}`);
    error.status = response.status;
    throw error;
  }
  const result = data.resubmission ? "merged" : data.duplicate ? (data.updatedFields?.length ? "updated" : "already_in_crm") : response.status === 201 ? "created" : "accepted";
  return { forwarded: true, status: response.status, result, crmLeadId: text(data.id || data.leadId, 80) || null, updatedFields: Array.isArray(data.updatedFields) ? data.updatedFields : [] };
}

export function buildCrmPayload(lead) {
  const metadata = record(lead?.metadata);
  const business = record(metadata.businessReview);
  const personal = record(metadata.personalReview);
  const routing = record(metadata.routing);
  const industry = first(business.activity, titleCase(business.industry), metadata.businessType, record(record(metadata.assets).business).industry);
  return {
    id: lead.id,
    submission_id: lead.submission_id,
    full_name: lead.client_name,
    fullName: lead.client_name,
    name: lead.client_name,
    email: lead.email,
    phone: lead.phone,
    line: lead.insurance_line,
    line_of_business: crmLineOfBusiness(lead),
    requirements: lead.risk_details,
    message: lead.risk_details,
    details: lead.risk_details,
    source: lead.source,
    from: lead.source_page,
    intake_route: lead.intake_route,
    needs_enrichment: lead.needs_enrichment,
    ai_status: lead.ai_status,
    metadata: lead.metadata,
    lead_context: lead.lead_context,
    submitted_at: lead.submission_date || lead.created_at,
    ...optional([
      ["zip", first(metadata.zip, business.zip, personal.zip, routing.zipCode)],
      ["state", first(metadata.state, business.state, personal.state)],
      ["address", first(personal.address, record(record(metadata.assets).home).address)],
      ["business", first(metadata.businessName, business.businessName)],
      ["industry", industry],
      ["primaryCoverage", primaryCoverage(metadata)],
      ["vehicleDetails", vehicleDetails(metadata)],
      ["bundles", bundles(metadata)],
      ["preferredContactMethod", first(metadata.preferredContactMethod, business.contactMethod, personal.contactMethod)]
    ])
  };
}
