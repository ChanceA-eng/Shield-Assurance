const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const source = fs.readFileSync(path.join(__dirname, "..", "admin", "admin.js"), "utf8");

class Node {
    constructor(tag = "div") {
        this.tagName = tag;
        this.children = [];
        this.attributes = {};
        this.dataset = {};
        this.listeners = {};
        this.value = "";
        this.checked = false;
        this.textContent = "";
        this.disabled = false;
        this.inert = false;
        const classes = new Set();
        this.classList = {
            add: name => classes.add(name), remove: name => classes.delete(name),
            contains: name => classes.has(name),
            toggle: (name, enabled) => enabled ? classes.add(name) : classes.delete(name)
        };
    }
    append(...nodes) { this.children.push(...nodes); }
    appendChild(node) { this.append(node); }
    replaceChildren(...nodes) { this.children = nodes; this.textContent = ""; }
    setAttribute(key, value) { this.attributes[key] = value; }
    getAttribute(key) { return this.attributes[key]; }
    addEventListener(type, handler) { (this.listeners[type] ||= []).push(handler); }
    async fire(type, event = {}) {
        for (const handler of this.listeners[type] || []) await handler(event);
    }
    closest() { return this; }
    focus() { this.focused = true; }
    scrollIntoView() {}
}

function dom() {
    const nodes = new Map();
    return {
        nodes,
        get: id => {
            if (!nodes.has(id)) nodes.set(id, new Node());
            return nodes.get(id);
        },
        createElement: tag => new Node(tag)
    };
}

function resourceHarness(backend = {}) {
    const document = dom();
    document.getElementById = document.get;
    document.get("resource-editor").classList.add("hidden");
    const reset = () => {
        for (const id of ["id", "title", "url", "description"]) document.get(`resource-${id}`).value = "";
        document.get("resource-type").value = "tool";
        document.get("resource-icon").value = "link";
        document.get("resource-order").value = "0";
        document.get("resource-published").checked = true;
    };
    document.get("resource-form").reset = reset;
    reset();
    const statuses = [];
    const context = {
        document, URL, Element: Node, backend, isAdmin: () => true, can: () => true,
        window: { confirm: () => true },
        setStatus: (node, message, tone) => { statuses.push({ message, tone }); }
    };
    const block = source.slice(source.indexOf('    const resourceForm ='), source.indexOf('    const passwordForm ='));
    const api = vm.runInNewContext(`${block}\n({loadResources, resourceLink});`, context);
    return { ...api, get: document.get, statuses };
}

const resources = [
    { id: "one", title: "Coverage calculator", description: "Estimate coverage", type: "tool", published: true, url: "/tools/", sort_order: 0, icon: "calculator" },
    { id: "two", title: "Policy checklist", description: "Review your limits", type: "guide", published: false, url: "https://example.org/checklist", sort_order: 2, icon: "book-open" },
    { id: "three", title: "Agency partner", description: "Partner services", type: "partner", published: true, url: "/partner/", sort_order: 3, icon: "link" }
];

test("resource counts use shared records and combined filters never change totals", async () => {
    const h = resourceHarness({ listResources: async () => resources });
    await h.loadResources();
    assert.equal(h.get("resource-count-all").textContent, "3");
    assert.equal(h.get("resource-count-published").textContent, "2");
    assert.equal(h.get("resource-count-hidden").textContent, "1");
    h.get("resource-search").value = "limits";
    h.get("resource-filter-type").value = "guide";
    h.get("resource-filter-visibility").value = "hidden";
    await h.get("resource-search").fire("input");
    assert.equal(h.get("resource-results-label").textContent, "1 of 3 resources");
    assert.equal(h.get("resource-list").children[0].children[0].children[1].textContent, "Policy checklist");
    h.get("resource-filter-visibility").value = "published";
    await h.get("resource-filter-visibility").fire("change");
    assert.match(h.get("resource-list").children[0].textContent, /No resources match/);
    assert.equal(h.get("resource-count-all").textContent, "3");
    await h.get("resource-clear-filters").fire("click");
    assert.equal(h.get("resource-results-label").textContent, "3 of 3 resources");
});

test("resource load failures are explicit, not zero totals, and stale responses cannot replace newer records", async () => {
    let finish;
    let call = 0;
    const h = resourceHarness({ listResources: () => ++call === 1 ? new Promise(resolve => { finish = resolve; }) : Promise.resolve(resources) });
    const first = h.loadResources();
    assert.equal(h.get("resource-list").inert, true);
    await h.loadResources();
    finish([]);
    await first;
    assert.equal(h.get("resource-count-all").textContent, "3");
    h.get("resource-search").value = "Policy";
    await h.get("resource-search").fire("input");
    assert.equal(h.get("resource-results-label").textContent, "1 of 3 resources");
    assert.equal(h.get("resource-list").inert, false);

    const failure = resourceHarness({ listResources: async () => { throw new Error("Permission denied"); } });
    await failure.loadResources();
    assert.equal(failure.get("resource-count-all").textContent, "--");
    assert.equal(failure.get("resource-results-label").textContent, "Catalog unavailable");
    assert.equal(failure.statuses[0].message, "Permission denied");
    assert.equal(failure.get("resource-refresh").disabled, false);
});

test("resource preview treats text as text and only opens explicit web links or site paths", async () => {
    const h = resourceHarness();
    for (const value of ["javascript:alert(1)", "//example.org", "/\\example.org", "https://", "https:example.org", "/path with spaces", "data:text/html,test"]) {
        assert.equal(h.resourceLink(value), null, value);
    }
    assert.equal(h.resourceLink("/resources/?type=tool"), "/resources/?type=tool");
    assert.equal(h.resourceLink("https://example.org/check"), "https://example.org/check");
    await h.get("resource-new").fire("click");
    h.get("resource-title").value = "<img onerror=alert(1)>";
    h.get("resource-url").value = "javascript:alert(1)";
    await h.get("resource-form").fire("input");
    const preview = h.get("resource-preview");
    assert.equal(preview.children[1].textContent, "<img onerror=alert(1)>");
    assert.equal(preview.children[3].tagName, "span");
    assert.equal(h.get("resource-editor").classList.contains("hidden"), false);
});

test("resource edits preserve saved values, serialize saves, and retain editor contents on failure", async () => {
    const saves = [];
    let finish;
    const h = resourceHarness({
        listResources: async () => resources,
        saveResource: row => { saves.push(row); return new Promise(resolve => { finish = resolve; }); }
    });
    await h.loadResources();
    const edit = new Node("button");
    edit.setAttribute("data-resource-action", "edit");
    edit.setAttribute("data-resource-id", "two");
    await h.get("resource-list").fire("click", { target: edit });
    assert.equal(h.get("resource-title").value, "Policy checklist");
    assert.equal(h.get("resource-published").checked, false);
    const saving = h.get("resource-form").fire("submit", { preventDefault() {} });
    await h.get("resource-form").fire("submit", { preventDefault() {} });
    assert.equal(saves.length, 1);
    assert.equal(saves[0].id, "two");
    assert.equal(saves[0].published, false);
    assert.equal(h.get("resource-form").inert, true);
    finish();
    await saving;
    assert.equal(h.get("resource-editor").classList.contains("hidden"), true);
    assert.equal(h.get("resource-form").inert, false);

    const failure = resourceHarness({ saveResource: async () => { throw new Error("Save failed"); } });
    await failure.get("resource-new").fire("click");
    failure.get("resource-title").value = "Keep this title";
    failure.get("resource-url").value = "/tools/";
    await failure.get("resource-form").fire("submit", { preventDefault() {} });
    assert.equal(failure.get("resource-title").value, "Keep this title");
    assert.equal(failure.get("resource-editor").classList.contains("hidden"), false);
    assert.equal(failure.statuses.at(-1).message, "Save failed");
    assert.equal(failure.get("resource-submit").disabled, false);
});

function articleHarness(backend = {}) {
    const document = dom();
    document.getElementById = document.get;
    const counts = ["draft", "review", "published", "archived"].map(key => {
        const node = new Node();
        node.setAttribute("data-tab-count", key);
        return node;
    });
    document.querySelectorAll = () => counts;
    const state = { articles: [], articleTab: "draft", articleSearch: "", articleTotal: 0, articlePage: 1, articlePageSize: 10, flash: "" };
    const context = {
        document, state, backend, isAdmin: () => true, can: () => true,
        studioServiceLabel: () => "General", formatStudioDate: value => value,
        studioArticleLibrary: document.get("studio-article-library"),
        studioLibraryStatus: document.get("studio-library-message"),
        studioLibraryPageLabel: document.get("studio-library-page"),
        studioLibraryPrevious: document.get("studio-library-previous"),
        studioLibraryNext: document.get("studio-library-next")
    };
    const block = source.slice(source.indexOf("    const renderArticleLibrary ="), source.indexOf("    const openStudioArticle ="));
    const api = vm.runInNewContext(`${block}\n({loadArticleLibrary, refreshArticleCounts});`, context);
    return { ...api, get: document.get, state, counts };
}

test("article library uses server search and paging, renders review context, and corrects deleted final pages", async () => {
    const calls = [];
    const h = articleHarness({ listDrafts: async options => {
        calls.push(options);
        return { total: 1, articles: options.page === 2 ? [] : [{ id: "draft", title: "<b>Draft title</b>", excerpt: "Summary", workflow_status: "changes_requested", review_notes: "Add sources", author: { full_name: "Writer" } }] };
    } });
    h.state.articlePage = 2;
    h.state.articleSearch = "coverage";
    await h.loadArticleLibrary();
    assert.equal(calls.length, 2);
    assert.equal(calls[0].page, 2);
    assert.equal(calls[1].page, 1);
    assert.equal(calls[1].search, "coverage");
    const info = h.get("studio-article-library").children[0].children[0];
    assert.equal(info.children[1].textContent, "<b>Draft title</b>");
    assert.match(info.children.at(-1).textContent, /Add sources/);
    assert.equal(h.get("studio-library-page").textContent, "1-1 of 1 articles · Page 1 of 1");
    assert.equal(h.get("studio-article-library").inert, false);
});

test("article list and count failures remain visible and stale requests never overwrite newer results", async () => {
    let finish;
    let calls = 0;
    const h = articleHarness({ listDrafts: () => ++calls === 1 ? new Promise(resolve => { finish = resolve; }) : Promise.resolve({ articles: [], total: 0 }) });
    const first = h.loadArticleLibrary();
    assert.equal(h.get("studio-library-next").disabled, true);
    await h.loadArticleLibrary();
    finish({ articles: [{ id: "stale" }], total: 1 });
    await first;
    assert.equal(h.state.articleTotal, 0);

    const failure = articleHarness({
        listDrafts: async () => { throw new Error("List unavailable"); },
        countArticleBuckets: async () => { throw new Error("Counts unavailable"); }
    });
    await failure.loadArticleLibrary();
    await failure.refreshArticleCounts();
    assert.equal(failure.get("studio-library-message").dataset.state, "error");
    assert.equal(failure.get("studio-library-message").textContent, "List unavailable");
    assert.equal(failure.counts[0].textContent, "--");
    assert.equal(failure.get("studio-counts-status").textContent, "Counts unavailable");
    assert.equal(failure.get("studio-library-refresh").disabled, false);
});

function resourceBackend(respond) {
    const calls = [];
    const client = {
        from(table) {
            const call = { table, operations: [] };
            calls.push(call);
            const query = {};
            for (const method of ["select", "order", "range"]) {
                query[method] = (...args) => { call.operations.push([method, ...args]); return query; };
            }
            query.then = (resolve, reject) => Promise.resolve(respond(call, calls.length)).then(resolve, reject);
            return query;
        }
    };
    const window = {
        location: { hash: "" }, addEventListener() {}, setTimeout() {},
        SHIELD_SUPABASE_CONFIG: { url: "https://example.invalid", anonKey: "test" },
        supabase: { createClient: () => client }
    };
    const backendSource = fs.readFileSync(path.join(__dirname, "..", "backend.js"), "utf8");
    vm.runInNewContext(backendSource, { window });
    return { api: window.ShieldBackend, calls };
}

test("resource catalog reads beyond the database row limit with stable ordering and exact counts", async () => {
    const h = resourceBackend(call => {
        const start = call.operations.find(([name]) => name === "range")[1];
        return { count: 1002, data: Array.from({ length: Math.min(250, 1002 - start) }, (_, index) => ({ id: start + index })) };
    });
    const rows = await h.api.listResources();
    assert.equal(rows.length, 1002);
    assert.equal(rows.at(-1).id, 1001);
    assert.equal(h.calls.length, 5);
    for (const call of h.calls) {
        assert.equal(call.operations[0][2].count, "exact");
        assert.ok(call.operations.some(([name, field]) => name === "order" && field === "id"));
    }
});

test("resource catalog never returns a success-shaped partial result after a page fails", async () => {
    const h = resourceBackend((call, number) => number === 1
        ? { data: [{ id: "one" }], count: 2 }
        : { data: [], count: 2, error: new Error("Database unavailable") });
    await assert.rejects(h.api.listResources(), /Database unavailable/);
    const incomplete = resourceBackend(() => ({ data: [], count: 1 }));
    await assert.rejects(incomplete.api.listResources(), /could not be loaded completely/);
});
