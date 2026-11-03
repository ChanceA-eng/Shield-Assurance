const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");
const source = fs.readFileSync(path.join(__dirname, "..", "admin", "admin.js"), "utf8");

const block = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));

class Element {
    constructor() {
        this.children = [];
        this.dataset = {};
        this.listeners = {};
        this.value = "";
        this.textContent = "";
        this.disabled = false;
        this.inert = false;
        const classes = new Set();
        this.classList = {
            add: value => classes.add(value), remove: value => classes.delete(value),
            contains: value => classes.has(value)
        };
    }
    append(...items) { this.children.push(...items); }
    appendChild(item) { this.append(item); }
    replaceChildren(...items) { this.children = items; }
    setAttribute(key, value) { this[key] = value; }
    addEventListener(type, listener) { (this.listeners[type] ||= []).push(listener); }
    fire(type, event = {}) { return Promise.all((this.listeners[type] || []).map(listener => listener(event))); }
    querySelectorAll() { return []; }
    setCustomValidity() {}
}

function documentStub() {
    const nodes = new Map();
    return {
        getElementById(id) {
            if (!nodes.has(id)) nodes.set(id, new Element());
            return nodes.get(id);
        },
        createElement: () => new Element(),
        querySelectorAll: () => [],
        addEventListener() {}
    };
}

test("shared publishing fetches current content, serializes writes, and caches only after persistence", async () => {
    let remote = { company: { officePhone: "old" }, agents: [{ id: "one" }], pages: { "/": { heading: "live" } } };
    const calls = [];
    let release;
    let first = true;
    const state = {};
    const context = {
        state,
        backend: {
            getSiteContent: async () => structuredClone(remote),
            saveSiteContent: async payload => {
                calls.push("remote");
                if (first) { first = false; await new Promise(resolve => { release = resolve; }); }
                remote = structuredClone(payload);
            }
        },
        siteApi: { saveSiteContent: content => { calls.push("cache"); return content; } }
    };
    const persist = vm.runInNewContext(`${block("    let siteContentWrite =", "    let companyDirty =")}\npersistSiteContent;`, context);
    const savingCompany = persist(current => ({ ...current, company: { officePhone: "new" } }));
    const savingPage = persist(current => ({ ...current, pages: { "/": { heading: "new" } } }));
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(calls, ["remote"]);
    assert.equal(state.content, undefined);
    release();
    await Promise.all([savingCompany, savingPage]);
    assert.deepEqual(calls, ["remote", "cache", "remote", "cache"]);
    assert.equal(remote.company.officePhone, "new");
    assert.equal(remote.pages["/"].heading, "new");
    assert.equal(remote.agents[0].id, "one");
});

test("failed shared writes retain prior state, reject explicitly, and do not poison later saves", async () => {
    let fail = true;
    let caches = 0;
    const state = { content: { original: true } };
    const persist = vm.runInNewContext(`${block("    let siteContentWrite =", "    let companyDirty =")}\npersistSiteContent;`, {
        state,
        backend: {
            getSiteContent: async () => ({ original: true }),
            saveSiteContent: async () => { if (fail) throw new Error("Write failed"); }
        },
        siteApi: { saveSiteContent: content => { caches++; return content; } }
    });
    await assert.rejects(persist(current => ({ ...current, changed: true })), /Write failed/);
    assert.equal(state.content.original, true);
    assert.equal(caches, 0);
    fail = false;
    await persist(current => ({ ...current, changed: true }));
    assert.equal(caches, 1);
    assert.equal(state.content.changed, true);
});

function websiteHarness() {
    const document = documentStub();
    const state = { content: { pages: {} }, websiteCopyDraft: {} };
    const page = document.getElementById("website-editor-page");
    page.value = "*";
    page.selectedOptions = [{ textContent: "Shared header & footer" }];
    const frame = document.getElementById("website-editor-preview");
    const fields = document.getElementById("website-editor-fields");
    const parent = { tagName: "H1", closest: selector => selector === "#site-header, footer" ? {} : null, getClientRects: () => [{}] };
    const text = { nodeValue: "Original heading", parentElement: parent };
    let interval;
    const preview = {
        body: {}, readyState: "interactive", location: { pathname: "/" },
        defaultView: { Element }, listeners: {},
        createElement: () => new Element(), head: new Element(),
        addEventListener(type, listener) { this.listeners[type] = listener; },
        querySelectorAll: () => [],
        createTreeWalker() { let read = false; return { nextNode: () => read ? null : (read = true, text) }; }
    };
    const context = {
        document, state, NodeFilter: { SHOW_TEXT: 4 }, editableAttributeSelector: "",
        websiteEditorPage: page, websiteEditorPreview: frame, websiteEditorFields: fields,
        websiteEditorSave: document.getElementById("website-editor-save"),
        websiteEditorReset: document.getElementById("website-editor-reset"),
        websiteEditorPreviewStatus: document.getElementById("website-editor-preview-status"),
        websiteEditorOpenPage: document.getElementById("website-editor-open-page"),
        websiteEditorStatus: document.getElementById("website-editor-status"),
        getEditorPreviewDocument: () => preview,
        getStableTextNodeKey: () => "#heading::text(0)",
        handleWebsitePreviewClick: event => { event.preventDefault(); event.stopImmediatePropagation(); },
        syncWebsitePreviewMode() {},
        getWebsiteCopySection: () => "Header",
        applyWebsiteCopyOverride: (doc, key, value) => { text.nodeValue = value; },
        siteApi: { companySelector: "[data-company]", getWebsiteContentOwner: () => null },
        window: { clearInterval() { interval = null; }, setInterval(fn) { interval = fn; return 1; } },
        setStatus: () => {}, Date, URLSearchParams
    };
    const declarations = block("    let websiteSaving =", "    const getStableTextSelector =");
    const renderer = block("    const collectWebsiteCandidates =", "    let websiteSelection =");
    const loader = block("    const loadWebsiteEditorPage =", '    document.addEventListener("shield:content-updated"');
    const api = vm.runInNewContext(`${declarations}\n${renderer}\n${loader}\n({
        loadWebsiteEditorPage, finishWebsitePreview, renderWebsiteEditorFields, syncWebsiteDraftState,
        setSaving(value) { websiteSaving = value; }
    });`, context);
    return {
        ...api, document, state, page, frame, fields, preview, text,
        tick: () => {
            preview.location.search = new URL(frame.src, "https://example.invalid").search;
            interval?.();
        },
        field: () => fields.children[0].children[1].children[0].children[1]
    };
}

test("website edits and reverts update pending counts and publish controls without saving live data", async () => {
    const h = websiteHarness();
    h.loadWebsiteEditorPage();
    assert.equal(h.document.getElementById("website-editor-save").disabled, true);
    h.tick();
    assert.equal(h.fields.inert, false);
    const field = h.field();
    field.value = "Revised heading";
    await field.fire("input");
    assert.equal(h.text.nodeValue, "Revised heading");
    assert.equal(h.document.getElementById("website-editor-save").disabled, false);
    assert.match(h.document.getElementById("website-editor-draft-state").textContent, /1 unpublished change/);
    field.value = "Original heading";
    await field.fire("input");
    assert.deepEqual(Object.keys(h.state.websiteCopyDraft["*"]), []);
    assert.equal(h.document.getElementById("website-editor-save").disabled, true);
});

test("page switching and preview reloads retain per-page drafts and their revert baseline", async () => {
    const h = websiteHarness();
    h.loadWebsiteEditorPage();
    h.tick();
    h.field().value = "Draft heading";
    await h.field().fire("input");
    h.page.value = "/about/";
    h.loadWebsiteEditorPage();
    assert.equal(h.state.websiteCopyDraft["*"]["#heading::text(0)"], "Draft heading");
    assert.match(h.document.getElementById("website-editor-draft-state").textContent, /Drafts on 1 other page/);
    h.page.value = "*";
    h.text.nodeValue = "Original heading";
    h.loadWebsiteEditorPage();
    h.tick();
    assert.equal(h.field().value, "Draft heading");
    h.field().value = "Original heading";
    await h.field().fire("input");
    assert.equal(h.document.getElementById("website-editor-draft-state").textContent, "No unpublished copy changes.");
});

test("preview readiness does not wait for third-party iframe load and navigation is read-only", async () => {
    const h = websiteHarness();
    h.loadWebsiteEditorPage();
    h.finishWebsitePreview();
    assert.equal(h.fields.children.length, 0, "the previous document must not satisfy a new preview request");
    h.tick();
    assert.equal(h.fields.children.length, 1);
    const target = new Element();
    target.closest = () => ({});
    let prevented = 0;
    h.preview.listeners.click({ target, preventDefault() { prevented++; }, stopImmediatePropagation() {} });
    h.preview.listeners.submit({ preventDefault() { prevented++; }, stopImmediatePropagation() {} });
    assert.equal(prevented, 2);
    h.setSaving(true);
    h.syncWebsiteDraftState();
    assert.equal(h.page.disabled, true);
    assert.equal(h.fields.inert, true);
});

test("profile publishing preserves unrelated content and an explicitly removed headshot", async () => {
    const fields = Object.fromEntries(["name", "title", "roleLabel", "bio"].map(key => [key, { value: key }]));
    fields.querySelector = () => ({ value: "agent-one" });
    let updated;
    const upsert = vm.runInNewContext(`${block("    const upsertAgent =", "    if (agentForm) {")}\nupsertAgent;`, {
        agentForm: fields, state: { imageDataUrl: "" },
        persistSiteContent: async update => { updated = update({ company: { name: "Agency" }, pages: { "/": {} }, agents: [{ id: "agent-one", image: "old-image" }] }); }
    });
    await upsert();
    assert.equal(updated.agents.length, 1);
    assert.equal(updated.agents[0].image, "");
    assert.equal(updated.company.name, "Agency");
    assert.ok(updated.pages["/"]);
});

test("legal form hydration reads shared values and clears the unpublished indicator", () => {
    const document = documentStub();
    const form = { elements: Object.fromEntries(["slug", "title", "effectiveDate", "lastRevised", "pdfUrl", "contentHtml"].map(key => [key, { value: key === "slug" ? "privacy-policy" : "" }])) };
    const hydrate = vm.runInNewContext(`${block("    const hydrateLegalDocumentForm =", "    const hydrateStudio =")}\nhydrateLegalDocumentForm;`, {
        document, legalDocumentForm: form, legalDirty: true, window: {},
        getLegalDocumentBySlug: () => ({ title: "Privacy policy", contentHtml: "<p>Approved content</p>" }),
        setStatus() {}
    });
    hydrate();
    assert.equal(form.elements.contentHtml.value, "<p>Approved content</p>");
    assert.equal(document.getElementById("legal-draft-state").textContent, "No unpublished changes.");
});

test("legal selection alone is not dirty, but switching away from edits requires confirmation", async () => {
    const document = documentStub();
    document.querySelectorAll = () => [];
    const form = new Element();
    form.elements = Object.fromEntries(["slug", "title", "effectiveDate", "lastRevised", "pdfUrl", "contentHtml"].map(key => [key, { value: key === "slug" ? "terms-of-use" : "" }]));
    let confirmations = 0;
    let hydrations = 0;
    const context = {
        document, legalDocumentForm: form, companyForm: null, agentForm: null,
        window: { addEventListener() {}, confirm() { confirmations++; return false; }, ShieldLegalEditor: { initialize() {}, isBusy: () => false } },
        backend: {}, setStatus() {},
        hydrateLegalDocumentForm: () => { hydrations++; },
        legalDocumentStatus: new Element()
    };
    vm.runInNewContext(`${block("    let companyDirty =", "    const getLegalDocumentBySlug =")}
        ${block("    if (legalDocumentForm) {", "    if (studioForm && studioEditor) {")}`, context);
    form.elements.slug.value = "privacy-policy";
    await form.fire("input", { target: form.elements.slug });
    await form.fire("change", { target: form.elements.slug });
    assert.equal(confirmations, 0);
    assert.equal(hydrations, 2);
    form.elements.title.value = "Unpublished edit";
    await form.fire("input", { target: form.elements.title });
    form.elements.slug.value = "terms-of-use";
    await form.fire("change", { target: form.elements.slug });
    assert.equal(confirmations, 1);
    assert.equal(form.elements.slug.value, "privacy-policy");
    assert.equal(form.elements.title.value, "Unpublished edit");
    assert.equal(hydrations, 2);
});

test("an unpublished supported legal route can start from the same styled template", () => {
    const document = documentStub();
    const form = { elements: Object.fromEntries(["slug", "title", "effectiveDate", "lastRevised", "pdfUrl", "contentHtml"].map(key => [key, { value: key === "slug" ? "privacy-policy" : "old draft" }])) };
    let resets = 0;
    const hydrate = vm.runInNewContext(`${block("    const hydrateLegalDocumentForm =", "    const hydrateStudio =")}\nhydrateLegalDocumentForm;`, {
        document, legalDocumentForm: form, legalDirty: true,
        window: { ShieldLegalEditor: { reset() { resets++; } } },
        getLegalDocumentBySlug: () => null
    });
    hydrate();
    assert.equal(form.elements.title.value, "Privacy Policy");
    assert.equal(form.elements.contentHtml.value, "");
    assert.match(document.getElementById("legal-draft-state").textContent, /Not published yet/);
    assert.equal(resets, 1);
});
