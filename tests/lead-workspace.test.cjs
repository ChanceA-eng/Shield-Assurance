const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const { test } = require("node:test");
const source = fs.readFileSync(path.join(__dirname, "..", "backend.js"), "utf8");

function setup(error = null) {
    const calls = [];
    const client = {
        from(table) {
            const call = { table, operations: [] };
            calls.push(call);
            const query = {};
            for (const method of ["select", "order", "range", "eq", "or", "gte", "lt"]) query[method] = (...args) => { call.operations.push([method, ...args]); return query; };
            query.then = (resolve, reject) => Promise.resolve({ data: [], count: 302, error }).then(resolve, reject);
            return query;
        }
    };
    const window = { location: { hash: "" }, SHIELD_SUPABASE_CONFIG: { url: "https://example.invalid", anonKey: "test" },
        supabase: { createClient: () => client }, addEventListener() {}, setTimeout() {} };
    vm.runInNewContext(source, { window });
    return { api: window.ShieldBackend, calls };
}

test("lead pagination uses exact shared counts, stable ordering and server-side ranges beyond 250", async () => {
    const { api, calls } = setup();
    const result = await api.listLeadPage({ page: 12, status: "New" });
    assert.equal(result.total, 302);
    assert.equal(result.pageSize, 25);
    assert.equal(calls.length, 4);
    assert.deepEqual(calls[0].operations.find(([name]) => name === "range"), ["range", 275, 299]);
    assert.ok(calls[0].operations.some(([name, field]) => name === "order" && field === "id"));
    assert.equal(calls[0].operations[0][2].count, "exact");
    assert.equal(result.counts.Quoted, 302);
});

test("all status totals honor search, dates, coverage and source but use their own status", async () => {
    const { api, calls } = setup();
    await api.listLeadPage({ query: 'Jane,(New)"', line: "auto", source: "website", from: "2026-10-01", to: "2026-10-29", status: "Quoted" });
    for (const call of calls) {
        assert.ok(call.operations.some(([name, field, value]) => name === "eq" && field === "insurance_line" && value === "auto"));
        assert.ok(call.operations.some(([name, field, value]) => name === "eq" && field === "source" && value === "website"));
        assert.ok(call.operations.some(([name, field, value]) => name === "lt" && field === "submission_date" && value === "2026-10-30T00:00:00.000Z"));
        assert.ok(call.operations.find(([name]) => name === "or")[1].includes("utm_campaign"));
    }
    assert.deepEqual(calls.slice(1).map((call) => call.operations.find(([name, field]) => name === "eq" && field === "status")[2]), ["New", "In Progress", "Quoted"]);
});

test("invalid dates, invalid statuses and service errors are surfaced", async () => {
    const { api } = setup();
    await assert.rejects(api.listLeadPage({ from: "2026-02-31" }), /valid date/);
    await assert.rejects(api.listLeadPage({ from: "2026-10-29", to: "2026-10-01" }), /Start date/);
    await assert.rejects(api.listLeadPage({ status: "unknown" }), /Invalid lead status/);
    const failed = setup(new Error("Database unavailable"));
    await assert.rejects(failed.api.listLeadPage(), /Database unavailable/);
});

test("lead workspace contains no browser-only analytics or abandoned prospect table", () => {
    const html = fs.readFileSync(path.join(__dirname, "..", "admin", "index.html"), "utf8");
    const panel = html.slice(html.indexOf('<div data-admin-panel="leads-pipeline"'), html.indexOf('<section data-admin-panel="integrations"'));
    assert.doesNotMatch(panel, /analytics-form-starts|analytics-incomplete-body|Partial Prospect Capture/);
    assert.match(panel, /Export current page/);
    assert.match(panel, /leads-results/);
});
