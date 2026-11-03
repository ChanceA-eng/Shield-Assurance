const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const operations = require("../admin/operations.js");
const backendSource = fs.readFileSync(path.join(__dirname, "..", "backend.js"), "utf8");
const profiles = [
    { id: "one", full_name: "Agency Admin", email: "admin@example.org", active: true, role: "admin", is_owner: true, created_at: "2026-01-01" },
    { id: "two", full_name: "Policy Writer", email: "writer@example.org", active: true, role: "author", created_at: "2026-02-01" },
    { id: "three", full_name: "Former Writer", email: "former@example.org", active: false, role: "author", created_at: "2026-03-01" }
];

test("team counts reflect access rather than invitation acceptance and combined filters preserve totals", () => {
    assert.deepEqual(operations.summarizeTeam(profiles), { total: 3, admins: 1, writers: 1, inactive: 1 });
    assert.deepEqual(operations.filterTeam(profiles, { search: "WRITER", role: "author", access: "active" }).map(row => row.id), ["two"]);
    assert.equal(operations.filterTeam(profiles, { access: "inactive" }).length, 1);
    assert.equal(operations.summarizeTeam(profiles).total, 3);
});

test("integration endpoints allow empty disables and HTTP(S) but reject credentials and non-web schemes", () => {
    for (const value of ["", "https://example.org/hook", "http://localhost:8000/hook"]) assert.equal(operations.validateEndpoint(value), true);
    for (const value of ["javascript:alert(1)", "/hook", "https://user:password@example.org/", "not a URL"]) assert.equal(operations.validateEndpoint(value), false);
});

test("route saves patch only route fields and never clear CRM keys or webhook destinations", async () => {
    const writes = [];
    const client = { from: table => ({ upsert: async payload => { writes.push({ table, payload }); return { error: null }; } }) };
    const start = backendSource.indexOf("    const saveIntegrationSettings =");
    const end = backendSource.indexOf("    const getRuntimeSettings =", start);
    const save = vm.runInNewContext(`${backendSource.slice(start, end)}\nsaveIntegrationSettings;`, {
        client, getSessionUser: async () => ({ id: "admin" }), singletonKey: "primary", URL, Date,
        mapTableError: error => new Error(error.message)
    });
    await save({ carrierUrlAuto: "https://example.org/auto" });
    assert.equal(writes.length, 1);
    assert.equal(writes[0].table, "public_runtime_settings");
    assert.equal(writes[0].payload.carrier_url_auto, "https://example.org/auto");
    assert.equal(Object.hasOwn(writes[0].payload, "crm_webhook_url"), false);
    await assert.rejects(save({ carrierUrlHome: "javascript:alert(1)" }), /HTTP/);
    assert.equal(writes.length, 1);
    client.from = table => ({ upsert: async () => ({ error: table === "public_runtime_settings" ? { message: "Denied" } : null }) });
    await assert.rejects(save({ crmApiKey: "updated", crmWebhookUrl: "https://example.org/hook" }), /private API key was saved.*Retry/);
});

test("team backend uses the owner-only complete lifecycle report and rejects invalid responses", async () => {
    const all = Array.from({ length: 27 }, (_, index) => ({ ...profiles[0], id: String(index) }));
    let incomplete = false;
    const client = { rpc: async (name) => {
        assert.equal(name, "get_team_accounts");
        return { data: incomplete ? null : all, error: null };
    } };
    const start = backendSource.indexOf("    const listProfiles =");
    const end = backendSource.indexOf("    const updateProfile =", start);
    const list = vm.runInNewContext(`${backendSource.slice(start, end)}\nlistProfiles;`, {
        client, requireUser: async () => ({}), mapTableError: error => new Error(error.message)
    });
    assert.equal((await list()).length, 27);
    incomplete = true;
    await assert.rejects(list(), /invalid response/);
});

class Element {
    constructor() {
        this.value = ""; this.children = []; this.listeners = {}; this.dataset = {}; this.type = "password";
        const classes = new Set();
        this.classList = { add: key => classes.add(key), remove: key => classes.delete(key) };
    }
    append(...children) { this.children.push(...children); }
    appendChild(child) { this.append(child); }
    replaceChildren(...children) { this.children = children; }
    querySelectorAll() { return []; }
    showModal() { this.open = true; }
    close() { this.open = false; }
    setAttribute(key, value) { this[key] = value; }
    addEventListener(type, listener) { this.listeners[type] = listener; }
    fire(type, event = {}) { return this.listeners[type]?.(event); }
}
function harness(backend) {
    const nodes = new Map();
    const get = id => {
        if (!nodes.has(id)) nodes.set(id, new Element());
        return nodes.get(id);
    };
    const window = { addEventListener() {}, confirm: () => true, ShieldAccess: require("../access-control.js") };
    const source = fs.readFileSync(path.join(__dirname, "..", "admin", "operations.js"), "utf8");
    vm.runInNewContext(source, {
        window, document: { body: new Element(), getElementById: get, querySelectorAll: () => [], createElement: () => new Element(), createTextNode: text => ({ textContent: text }) }, URL, Date
    });
    const statuses = [];
    const api = window.ShieldOperations.create({
        backend, getProfile: () => profiles[0],
        setStatus: (node, message, tone) => statuses.push({ message, tone })
    });
    return { ...api, get, statuses };
}
const settle = () => new Promise(resolve => setImmediate(resolve));

test("integration cards use saved state, isolate drafts, and guard duplicate saves", async () => {
    let release;
    const writes = [];
    const h = harness({
        getIntegrationSettings: async () => ({ crmWebhookUrl: "https://example.org/hook", carrierUrlAuto: "https://example.org/auto" }),
        saveIntegrationSettings: payload => { writes.push(payload); return new Promise(resolve => { release = resolve; }); }
    });
    await h.loadIntegrations();
    assert.equal(h.get("integrations-webhooks-count").textContent, 1);
    assert.equal(h.get("integrations-routes-count").textContent, 1);
    h.get("carrier-home").value = "https://example.org/home";
    h.get("carrier-form").fire("input");
    assert.equal(h.get("integrations-routes-count").textContent, 1);
    assert.equal(h.get("carrier-save").disabled, false);
    h.get("carrier-form").fire("submit", { preventDefault() {} });
    h.get("carrier-form").fire("submit", { preventDefault() {} });
    assert.equal(writes.length, 1);
    assert.equal(Object.hasOwn(writes[0], "crmApiKey"), false);
    assert.equal(h.get("integration-form").inert, true);
    release();
    await settle();
    assert.equal(h.get("integrations-routes-count").textContent, 2);
    assert.equal(h.get("carrier-save").disabled, true);
});

test("team loading, filtered pagination, self-protection and explicit load errors use real profiles", async () => {
    let fail = false;
    const rows = [...profiles, ...Array.from({ length: 20 }, (_, index) => ({ ...profiles[1], id: `writer-${index}` }))];
    const h = harness({ listProfiles: async () => { if (fail) throw new Error("Team denied"); return rows; }, listAccountAudit: async () => [] });
    await h.loadTeam();
    assert.equal(h.get("team-total-count").textContent, 23);
    assert.equal(h.get("team-list").children.length, 20);
    const ownControls = h.get("team-list").children[0].children[1].children;
    assert.equal(ownControls[0].disabled, true);
    assert.equal(ownControls[2].disabled, true);
    h.get("team-next").fire("click");
    assert.equal(h.get("team-list").children.length, 3);
    h.get("team-access-filter").value = "inactive";
    h.get("team-access-filter").fire("change");
    assert.equal(h.get("team-list").children.length, 1);
    assert.match(h.get("team-results").textContent, /1 of 23/);
    fail = true;
    await h.loadTeam();
    assert.match(h.statuses.at(-1).message, /Team denied/);
    assert.equal(h.get("team-total-count").textContent, 23);
});
