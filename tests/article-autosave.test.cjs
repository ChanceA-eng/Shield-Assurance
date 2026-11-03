const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const autosave = require("../admin/article-autosave.js");

function storage() {
    const values = new Map();
    return {
        get length() { return values.size; }, key: i => [...values.keys()][i],
        setItem: (key, value) => values.set(key, value),
        getItem: key => values.get(key) ?? null,
        removeItem: key => values.delete(key)
    };
}
function harness(overrides = {}) {
    const local = overrides.storage || storage();
    let text = { title: "Homeowners Insurance", contentHtml: "<p>My work</p>" };
    const calls = [], statuses = [], saved = [];
    let timer;
    const options = {
        storage: local, userId: "writer-1", clientId: "client-1",
        capture: () => ({ ...text }),
        save: async draft => { calls.push(draft); return { id: "draft-1", updated_at: "v1" }; },
        saved: (...args) => saved.push(args), status: (...args) => statuses.push(args),
        timers: { clearTimeout() { timer = null; }, setTimeout(fn) { timer = fn; return 1; } },
        ...overrides
    };
    const controller = autosave.create(options);
    return { controller, local, calls, statuses, saved, options, edit: next => { text = { ...text, ...next }; controller.change(); }, timer: () => timer };
}

test("each change immediately persists an account-scoped recovery copy, including incomplete work", () => {
    const h = harness();
    h.edit({ title: "", contentHtml: "<p>Unfinished sentence</p>" });
    const copy = autosave.recoveries(h.local, "writer-1")[0];
    assert.equal(copy.draft.title, "");
    assert.equal(copy.draft.contentHtml, "<p>Unfinished sentence</p>");
    assert.deepEqual(autosave.recoveries(h.local, "someone-else"), []);
    assert.equal(h.calls.length, 0);
    assert.equal(typeof h.timer(), "function");
    h.controller.stop();
    assert.equal(h.timer(), null);
    assert.equal(autosave.recoveries(h.local, "writer-1").length, 1);
});

test("a refreshed editor can recover the full snapshot with the same idempotent creation ID", async () => {
    const h = harness();
    h.edit({ coverImageUrl: "cover-data", sources: ["https://difi.az.gov/"], relatedServiceUrl: "/services/#homeowners-insurance" });
    const copy = autosave.recoveries(h.local, "writer-1")[0];
    h.controller.stop();
    const refreshed = harness({ storage: h.local, key: copy.key, clientId: copy.clientId, capture: () => copy.draft });
    refreshed.controller.change();
    await refreshed.controller.flush();
    assert.equal(refreshed.calls[0].createId, "client-1");
    assert.equal(refreshed.calls[0].coverImageUrl, "cover-data");
    assert.equal(refreshed.calls[0].relatedServiceUrl, "/services/#homeowners-insurance");
    assert.equal(autosave.recoveries(h.local, "writer-1").length, 0);
});

test("typing during an in-flight save is preserved and serialized into the next cloud save", async () => {
    let resolve;
    const calls = [];
    const h = harness({ save: draft => {
        calls.push(draft);
        return calls.length === 1 ? new Promise(done => { resolve = done; }) : Promise.resolve({ id: "draft-1", updated_at: "v2" });
    } });
    h.edit({ contentHtml: "<p>First</p>" });
    const saving = h.controller.flush();
    h.edit({ contentHtml: "<p>Second</p>" });
    assert.equal(calls.length, 1);
    resolve({ id: "draft-1", updated_at: "v1" });
    assert.equal(await saving, true);
    assert.equal(calls.length, 2);
    assert.equal(calls[1].contentHtml, "<p>Second</p>");
    assert.equal(calls[1].id, "draft-1");
    assert.equal(calls[1].expectedUpdatedAt, "v1");
    assert.equal(h.controller.pending, false);
    assert.equal(h.saved[0][1], true);
    assert.equal(h.saved[1][1], false);
});

test("network failure retains browser recovery and retry uses the same creation ID", async () => {
    let offline = true;
    const calls = [];
    const h = harness({ save: async draft => {
        calls.push(draft);
        if (offline) throw new Error("Offline");
        return { id: "draft-1", updated_at: "v1" };
    } });
    h.edit({});
    assert.equal(await h.controller.flush(), false);
    assert.equal(h.controller.pending, true);
    assert.equal(autosave.recoveries(h.local, "writer-1").length, 1);
    assert.match(h.statuses.at(-1)[0], /Cloud save failed.*retained.*Offline/);
    offline = false;
    assert.equal(await h.controller.flush(), true);
    assert.equal(calls[0].createId, calls[1].createId);
});

test("rapid edits debounce into one draft save containing the latest details", async () => {
    const h = harness();
    h.edit({ title: "Home" });
    h.edit({ title: "Homeowners Insurance", excerpt: "Latest summary" });
    const timer = h.timer();
    timer();
    await h.controller.flush();
    assert.equal(h.calls.length, 1);
    assert.equal(h.calls[0].excerpt, "Latest summary");
    assert.equal(h.calls[0].title, "Homeowners Insurance");
    assert.equal(h.controller.pending, false);
});

test("quota failure is visible and cloud saving still works", async () => {
    const broken = { setItem() { throw new Error("Quota exceeded"); }, removeItem() {} };
    const h = harness({ storage: broken });
    h.edit({});
    assert.equal(h.controller.localSaved, false);
    assert.equal(h.statuses.at(-1)[1], true);
    assert.match(h.statuses.at(-1)[0], /Keep this tab open/);
    assert.equal(await h.controller.flush(), true);
    assert.equal(h.controller.localSaved, true);
});

test("a stopped editor never updates another editor or schedules more writes", async () => {
    let resolve;
    const h = harness({ save: () => new Promise(done => { resolve = done; }) });
    h.edit({});
    const pending = h.controller.flush();
    h.controller.stop();
    h.edit({ title: "Must not save" });
    resolve({ id: "draft-1", updated_at: "v1" });
    await pending;
    assert.equal(h.saved.length, 0);
    assert.equal(h.timer(), null);
});

test("concurrent draft changes remain recoverable and do not report success", async () => {
    const h = harness({ id: "draft-1", expectedUpdatedAt: "older", save: async draft => {
        assert.equal(draft.expectedUpdatedAt, "older");
        throw new Error("This draft changed in another tab");
    } });
    h.edit({});
    assert.equal(await h.controller.flush(), false);
    assert.equal(h.saved.length, 0);
    assert.equal(autosave.recoveries(h.local, "writer-1")[0].draft.id, "draft-1");
});

test("backend writes use optimistic version checks and idempotent new draft inserts", async () => {
    const source = fs.readFileSync(path.join(__dirname, "../backend.js"), "utf8");
    const start = source.indexOf("    const saveDraft = async (draft) => {");
    const end = source.indexOf("    const deleteDraft =", start);
    const calls = [];
    let response = { data: { id: "draft-1", updated_at: "new" }, error: null };
    const query = {
        update(row) { calls.push(["update", row]); return this; },
        insert(row) { calls.push(["insert", row]); return this; },
        eq(...args) { calls.push(["eq", ...args]); return this; },
        select() { return this; }, maybeSingle: async () => response
    };
    const context = vm.createContext({
        requireUser: async () => ({ id: "writer-1" }),
        client: { from: () => query },
        mapTableError: error => error,
        getDraft: async () => ({ id: "client-1", updated_at: "ack", ...calls.find(call => call[0] === "insert")[1] })
    });
    vm.runInContext(source.slice(start, end) + "\nthis.save = saveDraft;", context);
    await context.save({ id: "draft-1", slug: "homeowners", title: "Homeowners", expectedUpdatedAt: "old" });
    assert.ok(calls.some(call => call[0] === "eq" && call[1] === "updated_at" && call[2] === "old"));
    response = { data: null, error: null };
    await assert.rejects(() => context.save({ id: "draft-1", slug: "homeowners" }), /changed in another tab/);
    response = { data: null, error: { code: "23505", message: "article_drafts_pkey" } };
    assert.equal((await context.save({ createId: "client-1", slug: "homeowners" })).updated_at, "ack");
    assert.equal(calls.find(call => call[0] === "insert")[1].id, "client-1");
});

test("Admin wires all form edits, recovery UI, lifecycle flushes, and manual publish to autosave", () => {
    const js = fs.readFileSync(path.join(__dirname, "../admin/admin.js"), "utf8");
    const html = fs.readFileSync(path.join(__dirname, "../admin/index.html"), "utf8");
    assert.match(js, /studioForm\.addEventListener\(type, markStudioChanged\)/);
    assert.match(js, /addEventListener\("online"/);
    assert.match(js, /addEventListener\("visibilitychange"/);
    assert.match(js, /recovery\.draft\.expectedUpdatedAt !== state\.article\?\.updated_at/);
    assert.match(js, /studioAutosave\.flush\(\)/);
    assert.match(html, /id="studio-recoveries"/);
    assert.match(html, /id="studio-autosave-status"/);
    assert.ok(html.indexOf('src="article-autosave.js') < html.indexOf('src="admin.js'));
    assert.match(js, /studioForm\.inert = true/);
    assert.match(js, /addAction\("Edit draft", "revise"\)/);
    assert.match(js, /restore: "Republish this archived article/);
    assert.match(js, /request !== studioRouteRequest/);
    assert.match(js, /if \(!state\.profile\) return/);
});
