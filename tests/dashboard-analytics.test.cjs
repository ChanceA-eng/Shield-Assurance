const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");
const dashboard = require("../admin/dashboard.js");
const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "app.js"), "utf8");

function reportFixture(days) {
    const end = new Date("2026-10-29T00:00:00Z");
    const series = Array.from({ length: days }, (_, index) => {
        const day = new Date(end);
        day.setUTCDate(end.getUTCDate() - days + 1 + index);
        return { day: day.toISOString().slice(0, 10), visitors: 1, views: 2, starts: 1, leads: 0 };
    });
    const current = { visitors: 1, views: days * 2, sessions: days, starts: days, leads: 0,
        selections: 0, faq_opens: 0, converting: 0, engaged: 0, seconds: 0, errors: 0 };
    return {
        days, start: series[0].day, end: series[days - 1].day,
        timezone: "UTC", generatedAt: end.toISOString(), current,
        previous: Object.fromEntries(Object.keys(current).map((key) => [key, 0])),
        series, breakdowns: {}
    };
}

function collector({ consent = true, skip = false, pathname = "/quote/", search = "", referrer = "", stored = null } = {}) {
    const saved = new Map(stored ? Object.entries(stored) : []);
    const sessions = new Map();
    const events = [];
    const warnings = [];
    const storage = (map) => ({
        getItem: (key) => map.get(key) || null,
        setItem: (key, value) => map.set(key, value),
        removeItem: (key) => map.delete(key)
    });
    let id = 0;
    const window = {
        location: { pathname, search, hostname: "www.shield-assurance.com" },
        crypto: { randomUUID: () => `00000000-0000-4000-8000-${String(++id).padStart(12, "0")}` },
        screen: { width: 390 },
        ShieldBackend: { async recordAnalyticsEvent(event) { events.push(event); } },
        addEventListener() {}
    };
    const document = {
        body: { getAttribute: () => skip ? "true" : null },
        referrer, addEventListener() {}, dispatchEvent() {}, querySelectorAll: () => []
    };
    const context = vm.createContext({
        window, document, localStorage: storage(saved), sessionStorage: storage(sessions),
        console: { warn: (...args) => warnings.push(args) },
        CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail; } },
        URL, URLSearchParams
    });
    vm.runInContext(source, context);
    window.__shieldAnalyticsConsent = consent;
    return { window, context, events, saved, sessions, warnings, site: window.ShieldSite };
}

test("all supported periods produce bounded, valid daily charts and unique-browser summaries", () => {
    for (const days of [7, 28, 90]) {
        const data = reportFixture(days);
        assert.equal(dashboard.validateReport(data, days), data);
        assert.equal(data.series.length, days);
        assert.equal(data.end, "2026-10-29");
        assert.ok(data.current.visitors < data.series.reduce((sum, row) => sum + row.visitors, 0));
        for (const metric of ["visitors", "views", "starts", "leads"]) {
            const svg = dashboard.chartSvg(data.series, metric);
            assert.ok(!/NaN|Infinity|undefined/.test(svg));
            assert.match(svg, /role="img"/);
        }
    }
});

test("FAQ openings use a distinct consented analytics event and sanitized question key", async () => {
    const h = collector({ pathname: "/services/" });
    h.site.trackAnalyticsEvent("faq_open", "services-faq:What does general liability cover?");
    await Promise.resolve();
    assert.equal(h.events.length, 1);
    assert.equal(h.events[0].event_type, "faq_open");
    assert.equal(h.events[0].detail, "services-faq:What does general liability cover");
    const analytics = JSON.parse(h.saved.get("shield-site-analytics"));
    assert.equal(analytics.faqOpensByQuestion["services-faq:What does general liability cover?"], 1);
});

test("empty reports chart a real zero baseline, not fabricated traffic", () => {
    const data = reportFixture(7);
    for (const summary of [data.current, data.previous]) Object.keys(summary).forEach((key) => { summary[key] = 0; });
    data.series.forEach((row) => ["visitors", "views", "starts", "leads"].forEach((key) => { row[key] = 0; }));
    assert.match(dashboard.insights(data)[0].title, /baseline/);
    assert.equal(dashboard.rate(data.current), 0);
    assert.equal(dashboard.delta(0, 0), "No change");
    assert.equal(dashboard.delta(4, 0), "New activity");
    assert.ok(!/NaN|Infinity/.test(dashboard.chartSvg(data.series, "visitors")));
});

test("invalid service reports are errors rather than success-shaped zero data", () => {
    const data = reportFixture(7);
    assert.throws(() => dashboard.validateReport({}, 7), /invalid/);
    assert.throws(() => dashboard.validateReport(data, 28), /invalid/);
    data.current.converting = data.current.starts + 1;
    assert.throws(() => dashboard.validateReport(data, 7), /invalid/);
});

test("dashboard has no generated-data mode or local authentication bypass", () => {
    const dashboardSource = fs.readFileSync(path.join(root, "admin", "dashboard.js"), "utf8");
    const adminSource = fs.readFileSync(path.join(root, "admin", "admin.js"), "utf8");
    assert.doesNotMatch(dashboardSource, /demoReport|isLocalPreview|dashboard-preview|sample data|DESIGN PREVIEW/i);
    assert.doesNotMatch(adminSource, /isLocalPreview|dashboard-preview/);
    assert.match(dashboardSource, /validateReport\(analyticsResult\.value, days\)/);
    assert.match(dashboardSource, /backend\.getLeadReport\(days\)/);
});

test("collection is blocked without consent and on admin or skipped pages", () => {
    for (const options of [{ consent: false }, { skip: true }, { pathname: "/admin/" }]) {
        const { site, events, saved } = collector(options);
        site.trackAnalyticsEvent("page_view", "/");
        assert.equal(events.length, 0);
        assert.equal(saved.has("shield-analytics-visitor"), false);
    }
});

test("session attribution uses campaign tags without sending query strings or contact fields", () => {
    const { site, events, window } = collector({
        search: "?utm_source=google&utm_medium=cpc&utm_campaign=fall-review&gclid=private-click-id&email=private@example.test"
    });
    site.trackAnalyticsEvent("page_view", "/quote/?email=private@example.test");
    site.trackAnalyticsEvent("form_start", "personal-coverage-form");
    window.location.search = "";
    site.trackAnalyticsEvent("page_view", "/about/");
    assert.equal(events.length, 3);
    assert.equal(events[0].source, "google");
    assert.equal(events[0].medium, "cpc");
    assert.equal(events[0].campaign, "fall-review");
    assert.equal(events[0].device, "Mobile");
    assert.equal(events[0].visitor_id, events[2].visitor_id);
    assert.equal(events[0].session_id, events[2].session_id);
    assert.equal(events[2].source, "google");
    assert.ok(!JSON.stringify(events).includes("private"));
    assert.ok(!JSON.stringify(events).includes("gclid"));
});

test("organic, referral, direct, and paid search acquisition are classified", () => {
    for (const [options, sourceName, medium] of [
        [{ referrer: "https://www.google.com/search?q=insurance" }, "google.com", "organic"],
        [{ referrer: "https://example.test/article?secret=yes" }, "example.test", "referral"],
        [{ referrer: "https://www.shield-assurance.com/services/" }, "direct", "none"],
        [{ search: "?msclkid=hidden" }, "bing", "cpc"]
    ]) {
        const { site, events } = collector(options);
        site.trackAnalyticsEvent("page_view", "/");
        assert.equal(events[0].source, sourceName);
        assert.equal(events[0].medium, medium);
    }
});

test("manual review starts and successes deduplicate by flow, not by step", () => {
    const { site, events } = collector();
    site.trackAnalyticsEvent("review_start", "personal-review:reason");
    site.trackAnalyticsEvent("review_start", "personal-review:coverage");
    site.trackAnalyticsEvent("review_submit_success", "personal-review:review");
    site.trackAnalyticsEvent("review_submit_success", "personal-review:review");
    assert.deepEqual(events.map((event) => event.event_type), ["form_start", "form_submit"]);
    assert.equal(events[0].detail, "personal-review");
    assert.equal(events[1].detail, "personal-review");
});

test("submit attempts are not conversions and visible-time payloads are bounded", () => {
    const { site, events } = collector();
    site.trackAnalyticsEvent("form_submit_attempt", "contact");
    assert.equal(events.length, 0);
    site.trackAnalyticsEvent("time_on_page", { path: "/quote/?email=private", seconds: 10000 });
    assert.equal(events[0].seconds, 60);
    assert.equal(events[0].path, "/quote/");
});

test("expired sessions get a new ID while retaining the browser identifier", () => {
    const { site, sessions, events } = collector();
    site.trackAnalyticsEvent("page_view", "/");
    const session = JSON.parse(sessions.get("shield-analytics-session"));
    session.updatedAt = 0;
    sessions.set("shield-analytics-session", JSON.stringify(session));
    site.trackAnalyticsEvent("page_view", "/");
    assert.notEqual(events[0].session_id, events[1].session_id);
    assert.equal(events[0].visitor_id, events[1].visitor_id);
});

test("consent withdrawal clears the new analytics identifiers", () => {
    const { site, context, saved, sessions } = collector();
    site.trackAnalyticsEvent("page_view", "/");
    vm.runInContext('applyCookieConsent("declined")', context);
    assert.equal(saved.has("shield-analytics-visitor"), false);
    assert.equal(sessions.has("shield-analytics-session"), false);
});

test("collector errors are visible in the console", async () => {
    const { window, site, warnings } = collector();
    window.ShieldBackend.recordAnalyticsEvent = async () => { throw new Error("Missing schema"); };
    site.trackAnalyticsEvent("page_view", "/");
    await new Promise((resolve) => setImmediate(resolve));
    assert.match(warnings[0][0], /not saved/);
});

test("public script ordering loads the backend before site analytics", () => {
    const folders = ["", "about", "services", "claims", "coverage-review-process", "quote", "get-a-quote",
        "personal-coverage", "business-coverage", "resources", "articles", "schedule", "privacy-policy", "terms-of-use", "thank-you"];
    folders.forEach((folder) => {
        const html = fs.readFileSync(path.join(root, folder, "index.html"), "utf8");
        assert.ok(html.indexOf("backend.js") >= 0, `${folder}: backend present`);
        assert.ok(html.indexOf("backend.js") < html.indexOf("app.js"), `${folder}: backend before app`);
        assert.match(html, /backend\.js\?v=20261029-analytics1/, `${folder}: fresh analytics transport`);
        assert.match(html, /app\.js\?v=20261029-visual1/, `${folder}: fresh shared collector and content renderer`);
    });
});

test("analytics transport uses only the public key and supports navigation", async () => {
    const requests = [];
    const window = {
        location: { hash: "", hostname: "www.shield-assurance.com", search: "" },
        SHIELD_SUPABASE_CONFIG: { url: "https://project.invalid", anonKey: "sb_publishable_test" },
        supabase: { createClient: () => ({}) },
        addEventListener() {}, setTimeout() {}
    };
    const context = vm.createContext({
        window, console, URL,
        fetch: async (url, options) => { requests.push({ url, options }); return { ok: true }; }
    });
    vm.runInContext(fs.readFileSync(path.join(root, "backend.js"), "utf8"), context);
    await window.ShieldBackend.recordAnalyticsEvent({ id: "example", consent: true });
    assert.equal(requests[0].url, "https://project.invalid/rest/v1/rpc/record_analytics_event");
    assert.equal(requests[0].options.keepalive, true);
    assert.equal(requests[0].options.headers.apikey, "sb_publishable_test");
    assert.equal(requests[0].options.headers.Authorization, undefined);
    assert.deepEqual(JSON.parse(requests[0].options.body), { p_event: { id: "example", consent: true } });
    context.fetch = async () => ({ ok: false, status: 404 });
    await assert.rejects(window.ShieldBackend.recordAnalyticsEvent({}), /Apply analytics-schema.sql/);
});

test("localhost always initializes real authentication even with the retired preview flag", () => {
    let clients = 0;
    const window = {
        location: { hash: "", hostname: "localhost", search: "?dashboard-preview=1" },
        SHIELD_SUPABASE_CONFIG: { url: "https://project.invalid", anonKey: "test" },
        ShieldDashboard: dashboard,
        supabase: { createClient: () => { clients++; return {}; } },
        addEventListener() {}, setTimeout() {}
    };
    vm.runInNewContext(fs.readFileSync(path.join(root, "backend.js"), "utf8"), { window });
    assert.equal(clients, 1);
    assert.equal(window.ShieldBackend.isConfigured, true);
});

function leadFixture(analytics, counts = {}) {
    return {
        days: analytics.days, start: analytics.start, end: analytics.end, timezone: "UTC",
        current: 29, previous: 0, allTime: 29, sinceTracking: 1, trackingSince: "2026-10-30T00:14:00Z",
        series: analytics.series.map((row, index) => ({ day: row.day, leads: index === analytics.series.length - 1 ? 29 : 0 })),
        sources: [{ label: "website", leads: 20 }, { label: "guided-business-review", leads: 9 }], ...counts
    };
}

test("lead totals come from the CRM report, separate from consent-tracked confirmations", () => {
    const analytics = dashboard.validateReport(reportFixture(28), 28);
    analytics.current.leads = 0;
    const leads = dashboard.validateLeadReport(leadFixture(analytics), analytics);
    const merged = dashboard.mergeLeadReport(analytics, leads);
    assert.equal(merged.current.leads, 29);
    assert.equal(merged.current.confirmations, 0);
    assert.equal(merged.series.at(-1).leads, 29);
    assert.equal(merged.series.at(-1).confirmations, 0);
    const html = dashboard.funnelHtml(merged);
    assert.match(html, /Leads received[\s\S]*<strong>29<\/strong>/);
    assert.match(html, /Tracked success confirmations[\s\S]*<strong>0<\/strong>/);
    assert.match(html, /1 of 29 all-time leads arrived after it/);
    assert.match(html, /guided-business-review<\/span><b>9<\/b>/);
    const first = dashboard.insights(merged)[0];
    assert.match(first.title, /29 leads received/);
    assert.ok(!dashboard.insights(merged).some((item) => /not becoming requests/.test(item.title)));
});

test("completion is not reported as 0% when no tracked request started", () => {
    const analytics = reportFixture(7);
    analytics.current.starts = 0;
    analytics.current.converting = 0;
    assert.equal(dashboard.completionText(analytics.current), "No tracked starts");
    const merged = dashboard.mergeLeadReport(analytics, leadFixture(analytics));
    assert.match(dashboard.funnelHtml(merged), /No consented request starts/);
    analytics.current.starts = 4;
    analytics.current.converting = 1;
    assert.equal(dashboard.completionText(analytics.current), "25.0%");
});

test("invalid or missing lead reports never fall back to tracked confirmations as lead totals", () => {
    const analytics = reportFixture(7);
    for (const bad of [{ current: -1 }, { current: 40, allTime: 29 }, { series: [] }, { start: "2026-01-01" }, { sources: [{ label: 1, leads: 1 }] }, { trackingSince: "nope" }]) {
        assert.throws(() => dashboard.validateLeadReport(leadFixture(analytics, bad), analytics), /lead report is invalid/);
    }
    analytics.current.leads = 3;
    const merged = dashboard.mergeLeadReport(analytics, null);
    assert.equal(merged.current.leads, null);
    assert.equal(merged.current.confirmations, 3);
    assert.match(dashboard.funnelHtml(merged), /Lead totals are unavailable/);
});
