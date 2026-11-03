const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const root = path.join(__dirname, "..");
const mapper = () => import("../lib/crm-lead-payload.js");

const businessLead = {
    id: 61, submission_id: "sub-business", client_name: "Dana Builder", email: "dana@example.com",
    phone: "5205550100", insurance_line: "commercial", risk_details: "Business Coverage Review Request", source: "guided-business-review",
    source_page: "/business-review/", intake_route: "business-review-v1", submission_date: "2026-10-31T09:32:47Z",
    metadata: { zip: "85719", businessName: "Dana Painting", preferredContactMethod: "email",
        businessReview: { zip: "85719", industry: "contractor", activity: "Painting and Landscaping", businessName: "Dana Painting", contactMethod: "email" } }
};
const personalLead = {
    id: 62, submission_id: "sub-personal", client_name: "Pat Home", email: "pat@example.com",
    insurance_line: "property", risk_details: "Personal Coverage Review Request", source: "guided-personal-review", intake_route: "personal-review-v1",
    metadata: { zip: "85705", coverage: "both", personalReview: { vin: "1HGCM82633A004352", drivers: "1", address: "1 Main St, Tucson AZ", contactMethod: "email" } }
};
const guideLead = {
    id: 63, client_name: "Gee Guide", insurance_line: "property", risk_details: "Coverage Plan Review Request",
    source: "website", intake_route: "coverage-guide-intake-v3",
    metadata: { guide: { category: "home", label: "home", tier: "Balanced Plan" }, routing: { zipCode: "85719" },
        assets: { auto: { vin: "", make: "", model: "", year: "" }, home: { address: "2 Oak Ave" }, business: { industry: "" }, bundleSelections: ["home", "business"] } }
};
const adLead = {
    id: 64, client_name: "Ada Shop", insurance_line: "commercial", source: "ad-landing-page",
    metadata: { zip: "85705", businessName: "Ada Retail", businessType: "Retail or hospitality", coverageInterest: "Not sure yet" }
};

test("CRM payload maps real submission fields for every intake route without inventing values", async () => {
    const { buildCrmPayload } = await mapper();
    const business = buildCrmPayload(businessLead);
    assert.equal(business.id, businessLead.id);
    assert.equal(business.submission_id, "sub-business");
    assert.equal(business.full_name, "Dana Builder");
    assert.equal(business.line_of_business, "Commercial");
    assert.equal(business.zip, "85719");
    assert.equal(business.business, "Dana Painting");
    assert.equal(business.industry, "Painting and Landscaping");
    assert.equal(business.preferredContactMethod, "email");
    assert.equal(business.details, "Business Coverage Review Request");
    assert.equal(business.submitted_at, "2026-10-31T09:32:47Z");
    assert.equal("state" in business, false);
    assert.equal("primaryCoverage" in business, false);

    const personal = buildCrmPayload(personalLead);
    assert.equal(personal.line_of_business, "Home + Auto");
    assert.equal(personal.primaryCoverage, "Home and auto");
    assert.equal(personal.zip, "85705");
    assert.equal(personal.address, "1 Main St, Tucson AZ");
    assert.equal(personal.vehicleDetails, "VIN 1HGCM82633A004352 | 1 driver");

    const guide = buildCrmPayload(guideLead);
    assert.equal(guide.line_of_business, "Home");
    assert.equal(guide.primaryCoverage, "Home - Balanced Plan");
    assert.equal(guide.zip, "85719");
    assert.deepEqual(guide.bundles, ["Home", "Business"]);
    assert.equal("vehicleDetails" in guide, false);

    const ad = buildCrmPayload(adLead);
    assert.equal(ad.line_of_business, "Commercial");
    assert.equal(ad.business, "Ada Retail");
    assert.equal(ad.industry, "Retail or hospitality");
    assert.equal("primaryCoverage" in ad, false, "'Not sure yet' is not a coverage");
});

test("CRM sender checks the HTTP result and authenticates manual pushes", async () => {
    const { sendLeadToCrm } = await mapper();
    const original = global.fetch;
    const env = { CRM_LEAD_WEBHOOK_URL: "https://crm.example/api/leads", CRM_LEAD_API_KEY: "key", WEBSITE_SYNC_TOKEN: "sync" };
    try {
        let seen;
        global.fetch = async (url, options) => { seen = { url, options }; return new Response(JSON.stringify({ id: "crm-1", duplicate: true, updatedFields: ["zip"] }), { status: 200 }); };
        const pushed = await sendLeadToCrm(businessLead, { push: true, env });
        assert.equal(seen.url, env.CRM_LEAD_WEBHOOK_URL);
        assert.equal(seen.options.headers.Authorization, "Bearer sync");
        assert.equal(seen.options.headers["x-api-key"], "key");
        assert.equal(JSON.parse(seen.options.body).pipeline_push, true);
        assert.deepEqual({ result: pushed.result, crmLeadId: pushed.crmLeadId }, { result: "updated", crmLeadId: "crm-1" });

        await sendLeadToCrm(businessLead, { env });
        assert.equal(seen.options.headers.Authorization, undefined, "automatic intake does not claim push authority");
        assert.equal(JSON.parse(seen.options.body).pipeline_push, undefined);

        global.fetch = async () => new Response(JSON.stringify({ message: "full_name is required." }), { status: 400 });
        await assert.rejects(sendLeadToCrm(businessLead, { push: true, env }), /CRM returned 400: full_name is required/);
        assert.deepEqual(await sendLeadToCrm(businessLead, { env: {} }), { forwarded: false, reason: "crm_webhook_not_configured" });
        assert.deepEqual(await sendLeadToCrm(businessLead, { push: true, env: { CRM_LEAD_WEBHOOK_URL: env.CRM_LEAD_WEBHOOK_URL } }), { forwarded: false, reason: "sync_token_not_configured" });
    } finally {
        global.fetch = original;
    }
});

function response() {
    const res = { statusCode: 200, headers: {}, body: null };
    res.setHeader = (key, value) => { res.headers[key] = value; };
    res.status = (code) => { res.statusCode = code; return res; };
    res.json = (body) => { res.body = body; return res; };
    res.end = () => res;
    return res;
}

async function runPush({ method = "POST", profile, crm, lead = businessLead, token = "user-token" }) {
    const handler = (await import("../api/leads/push.js")).default;
    const saved = { patches: [], logs: [] };
    const env = { SUPABASE_URL: "https://db.example", SUPABASE_SECRET_KEY: "sb_secret_test", CRM_LEAD_WEBHOOK_URL: "https://crm.example/api/leads", WEBSITE_SYNC_TOKEN: "sync" };
    const previousEnv = { ...process.env };
    Object.assign(process.env, env);
    const original = global.fetch;
    global.fetch = async (url, options = {}) => {
        if (url.endsWith("/auth/v1/user")) return new Response(JSON.stringify({ id: "user-1", email: "owner@example.com" }), { status: 200 });
        if (url.includes("/rest/v1/profiles")) return new Response(JSON.stringify([profile]), { status: 200 });
        if (url.includes("/rest/v1/leads?id=eq.") && (options.method || "GET") === "GET") return new Response(JSON.stringify(lead ? [lead] : []), { status: 200 });
        if (url.includes("/rest/v1/leads?id=eq.") && options.method === "PATCH") { saved.patches.push(JSON.parse(options.body)); return new Response("", { status: 204 }); }
        if (url.includes("/rest/v1/operations_log") && options.method === "POST") { saved.logs.push(JSON.parse(options.body)); return new Response("", { status: 201 }); }
        if (url.includes("/rest/v1/operations_log")) return new Response(JSON.stringify([{ event_type: "lead_created", created_at: "2026-10-31T09:33:00Z", payload: { crmForwarded: true, crmResult: "created" } }]), { status: 200 });
        if (url === env.CRM_LEAD_WEBHOOK_URL) { saved.crmRequest = JSON.parse(options.body); return crm(); }
        throw new Error(`Unexpected fetch ${url}`);
    };
    try {
        const res = response();
        await handler({ method, headers: { origin: "https://www.shield-assurance.com", authorization: token ? `Bearer ${token}` : "" },
            body: { id: lead?.id || businessLead.id }, query: { id: lead?.id || businessLead.id } }, res);
        return { res, saved };
    } finally {
        global.fetch = original;
        process.env = previousEnv;
    }
}

const owner = { id: "user-1", email: "owner@example.com", is_owner: true, active: true, permissions: [] };

test("push endpoint requires a signed-in account with lead edit access", async () => {
    assert.equal((await runPush({ profile: owner, token: "", crm: () => new Response("{}") })).res.statusCode, 401);
    const viewer = { ...owner, is_owner: false, permissions: ["leads.view"] };
    const denied = await runPush({ profile: viewer, crm: () => { throw new Error("must not reach the CRM"); } });
    assert.equal(denied.res.statusCode, 403);
    assert.equal(denied.saved.crmRequest, undefined);
    const editor = { ...owner, is_owner: false, permissions: ["leads.view", "leads.edit"] };
    assert.equal((await runPush({ profile: editor, crm: () => new Response(JSON.stringify({ id: "crm-9" }), { status: 201 }) })).res.statusCode, 200);
    assert.equal((await runPush({ profile: owner, lead: { ...businessLead, id: "1,2" }, crm: () => new Response("{}") })).res.statusCode, 400);
});

test("push endpoint reports the CRM's real outcome and records it on the request", async () => {
    const ok = await runPush({ profile: owner, crm: () => new Response(JSON.stringify({ id: "crm-7", duplicate: true, updatedFields: ["zip", "business"] }), { status: 200 }) });
    assert.equal(ok.res.statusCode, 200);
    assert.equal(ok.res.body.result, "updated");
    assert.match(ok.res.body.message, /Missing details on the card were filled in/);
    assert.equal(ok.saved.crmRequest.pipeline_push, true);
    assert.equal(ok.saved.crmRequest.zip, "85719");
    const pipeline = ok.saved.patches[0].metadata.pipeline;
    assert.equal(ok.saved.patches[0].metadata.zip, "85719", "existing metadata is preserved");
    assert.deepEqual({ result: pipeline.lastResult, crm: pipeline.crmLeadId, by: pipeline.lastPushedBy }, { result: "updated", crm: "crm-7", by: "owner@example.com" });
    assert.equal(ok.saved.logs[0].event_type, "pipeline_push");
    assert.equal(ok.saved.logs[0].status, "success");

    const failed = await runPush({ profile: owner, crm: () => new Response("Not found", { status: 404 }) });
    assert.equal(failed.res.statusCode, 502);
    assert.match(failed.res.body.error, /^Not pushed\. CRM returned 404/);
    assert.equal(failed.saved.patches[0].metadata.pipeline.lastResult, "failed");
    assert.equal(failed.saved.patches[0].metadata.pipeline.lastPushedAt, undefined);
    assert.equal(failed.saved.logs[0].status, "error");

    const status = await runPush({ method: "GET", profile: owner, crm: () => { throw new Error("status must not push"); } });
    assert.equal(status.res.statusCode, 200);
    assert.deepEqual(status.res.body.automatic, { at: "2026-10-31T09:33:00Z", forwarded: true, result: "created", error: null });
    assert.equal(status.res.body.configured, true);
});

test("lead intake forwards through the shared mapper and the drawer shows real pipeline status", () => {
    const create = fs.readFileSync(path.join(root, "api", "leads", "create.js"), "utf8");
    assert.match(create, /import \{ sendLeadToCrm \} from "\.\.\/\.\.\/lib\/crm-lead-payload\.js"/);
    assert.doesNotMatch(create, /const buildCrmPayload/);
    const backend = fs.readFileSync(path.join(root, "backend.js"), "utf8");
    assert.doesNotMatch(backend, /shield-assurance-crm-api|postWebhook|pipelineWebhookUrl \|\| runtimeSettings\.crmWebhookUrl/);
    assert.match(backend, /getApiEndpoint\("\/api\/leads\/push"\)/);
    const html = fs.readFileSync(path.join(root, "admin", "index.html"), "utf8");
    assert.doesNotMatch(html, /pipeline-webhook-url/);

    const listeners = {};
    const window = { ShieldBackend: {}, ShieldAccess: { can: () => true } };
    vm.runInNewContext(fs.readFileSync(path.join(root, "admin", "leads.js"), "utf8"), {
        window, document: { addEventListener: (name, fn) => { listeners[name] = fn; }, getElementById: () => null }, setTimeout, clearTimeout
    });
    const text = window.ShieldLeads.pipelineText;
    assert.match(text({ configured: true, automatic: { at: "2026-10-31T09:33:00Z", forwarded: true } }), /Sent to the CRM automatically/);
    assert.match(text({ configured: true, manual: { lastResult: "failed", lastAttemptAt: "2026-10-31T10:00:00Z", lastError: "CRM returned 404" } }), /Last push failed .*CRM returned 404/);
    assert.match(text({ configured: true, manual: { lastResult: "updated", lastPushedAt: "2026-10-31T10:00:00Z", lastPushedBy: "owner@example.com" } }), /In the CRM pipeline\. Last pushed .* by owner@example\.com/);
    assert.match(text({ configured: false }), /No CRM delivery recorded.*not configured/);
});

test("serverless functions stay within the Hobby limit and password recovery keeps its public URL", () => {
    const count = (dir) => fs.readdirSync(dir, { withFileTypes: true }).reduce((total, entry) => total + (entry.isDirectory()
        ? count(path.join(dir, entry.name)) : /\.js$/.test(entry.name) && !entry.name.startsWith("_") ? 1 : 0), 0);
    assert.ok(count(path.join(root, "api")) <= 12);
    const config = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));
    assert.ok(config.rewrites.some((rule) => rule.source === "/api/account-recovery" && rule.destination === "/api/invite-user?flow=recovery"));
    assert.match(fs.readFileSync(path.join(root, "api", "invite-user.js"), "utf8"), /flow === "recovery" \? recovery : invite/);
});

test("lead routes display without the word intake", () => {
  const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "admin", "leads.js"), "utf8");
  assert.match(src, /coverage-guide-intake-v3/);
  assert.match(src, /Coverage guide/);
  const html = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "admin", "index.html"), "utf8");
  const visible = html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, " ");
  assert.doesNotMatch(visible, /\bintake\b/i);
});
