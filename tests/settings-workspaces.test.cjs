const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");
const source = fs.readFileSync(path.join(__dirname, "..", "admin", "admin.js"), "utf8");
const adminCss = fs.readFileSync(path.join(__dirname, "..", "admin", "admin.css"), "utf8");
const adminHtml = fs.readFileSync(path.join(__dirname, "..", "admin", "index.html"), "utf8");
const backend = fs.readFileSync(path.join(__dirname, "..", "backend.js"), "utf8");
const schema = fs.readFileSync(path.join(__dirname, "..", "website-assets-schema.sql"), "utf8");

const block = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));

test("landing pages have a dedicated workspace and edit shortcuts open their page in the Website Editor", () => {
    assert.match(adminHtml, /data-admin-panel-target="landing-pages"/);
    assert.match(adminHtml, /data-admin-panel="landing-pages"/);
    for (const [page, label] of [["personal-coverage", "personal"], ["business-coverage", "business"]]) {
        assert.match(adminHtml, new RegExp(`data-website-page="/${page}/"`));
        assert.match(adminHtml, new RegExp(`href="/${page}/"`));
        assert.match(adminHtml, new RegExp(`Edit ${label} page`, "i"));
        assert.match(adminHtml, new RegExp(`<option value="/${page}/">`));
    }
    assert.match(source, /openWebsiteEditorPage\(button\.dataset\.websitePage\)/);
    assert.match(source, /websiteEditorPage\.value = page/);
    assert.match(source, /button\.classList\.toggle\("is-active", next\)/);
    assert.doesNotMatch(source, /classList\.toggle\("border", !next\)/);
});

test("unused Smart Choice carrier routing is absent from admin integrations", () => {
    const integrations = adminHtml.slice(adminHtml.indexOf('data-admin-panel="integrations"'), adminHtml.indexOf('data-admin-panel="agency-settings"'));
    assert.doesNotMatch(integrations, /Smart Choice|Carrier routes|carrier-form|carrier-business|carrier-home|carrier-auto/);
    assert.match(integrations, /External webhook settings/);
    assert.match(integrations, /integration-form/);
});

test("website editor uses a compact heading, action bar, and dismissible persistent tip", () => {
    const editor = adminHtml.slice(adminHtml.indexOf('data-admin-panel="website-editor"'), adminHtml.indexOf("</section>", adminHtml.indexOf('data-admin-panel="website-editor"')));
    assert.match(editor, /<h1>Website Editor<\/h1>/);
    assert.doesNotMatch(editor, /Use Edit to change preview content, or Navigate to browse between pages/);
    assert.match(editor, /website-editor-actionbar/);
    assert.match(editor, /website-editor-tip-dismiss/);
    assert.match(editor, /website-editor-tip-never[^>]*>Do not show this again/);
    assert.match(editor, /Page drafts stay in this tab while you switch pages/);
    assert.match(source, /shield-admin-website-editor-tip-hidden/);
    assert.match(source, /draftState\.classList\.add\("hidden"\)/);
});

test("website editor exposes image upload and exact responsive preview cards", () => {
    assert.match(adminHtml, /id="website-element-image-tools"/);
    assert.match(adminHtml, /id="website-element-image-file"[^>]+accept="image\/png,image\/jpeg,image\/webp"/);
    assert.match(adminHtml, /data-preview-width="tablet"/);
    assert.match(adminHtml, /id="website-element-image-preview"/);
    assert.match(adminHtml, /id="website-element-remove-image"/);
    assert.match(adminCss, /website-image-preview-card/);
    assert.match(adminCss, /#website-editor-preview\[data-width="tablet"\]/);
    assert.match(source, /uploadWebsiteAsset\(websitePendingImage\.blob/);
    assert.match(source, /data-website-image-removed/);
    assert.match(backend, /\.from\("website-assets"\)\s*\.upload/);
    assert.match(schema, /values \(\s*'website-assets',\s*'website-assets'/m);
    assert.match(schema, /allowed_mime_types = excluded\.allowed_mime_types/);
});

test("website image uploads use the authenticated asset bucket and public URL result", async () => {
    const calls = [];
    const client = {
        auth: {
            onAuthStateChange() {},
            async getUser() { return { data: { user: { id: "publisher-1" } } }; }
        },
        storage: {
            from(bucket) {
                calls.push(["bucket", bucket]);
                return {
                    async upload(path, file, options) {
                        calls.push(["upload", path, file.type, file.size, options]);
                        return { error: null };
                    },
                    getPublicUrl(path) {
                        return { data: { publicUrl: `https://project.supabase.co/storage/v1/object/public/website-assets/${path}` } };
                    }
                };
            }
        }
    };
    const window = {
        SHIELD_SUPABASE_CONFIG: { url: "https://project.supabase.co", anonKey: "anon" },
        supabase: { createClient: () => client },
        location: { hash: "", hostname: "localhost", origin: "http://localhost" },
        crypto: { randomUUID: () => "fixed-id" },
        addEventListener() {},
        setTimeout() { return 1; }
    };
    vm.runInNewContext(backend, { window, Blob, URLSearchParams, URL, AbortController, fetch, console, setTimeout, clearTimeout });
    const image = new Blob(["image-bytes"], { type: "image/webp" });
    const result = await window.ShieldBackend.uploadWebsiteAsset(image, "Hero Image.webp");
    assert.match(result, /publisher-1\/\d+-fixed-id-Hero-Image\.webp$/);
    assert.deepEqual(calls[0], ["bucket", "website-assets"]);
    assert.equal(calls[1][2], "image/webp");
    assert.equal(calls[1][4].upsert, false);
    await assert.rejects(window.ShieldBackend.uploadWebsiteAsset(new Blob(["text"], { type: "text/plain" }), "file.txt"), /PNG, JPG, or WebP/);
});

test("admin workspaces limit the Overview palette to metric accents and retain neutral surfaces", () => {
    assert.match(adminCss, /--admin-violet:\s*#8864db/);
    assert.match(adminCss, /--admin-teal:\s*#14a393/);
    assert.match(adminCss, /--admin-amber:\s*#df9b32/);
    assert.match(adminCss, /:is\(\.content-summary, \.operations-metrics, \.leads-summary\) > :nth-child\(4n\)/);
    assert.match(adminCss, /border-top: 3px solid var\(--tile-accent, var\(--admin-blue\)\)/);
    assert.doesNotMatch(adminCss, /--workspace-accent|--workspace-tint|--tile-tint|radial-gradient/);
    assert.match(adminCss, /background: var\(--admin-canvas\)/);
    assert.match(adminCss, /background: var\(--admin-surface\)/);
    assert.match(adminHtml, /admin\.css\?v=20261105-restrained1/);
});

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
    assert.equal(h.document.getElementById("website-editor-draft-state").textContent, "");
    assert.equal(h.document.getElementById("website-editor-draft-state").classList.contains("hidden"), true);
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
    assert.equal(h.document.getElementById("website-editor-draft-state").textContent, "");
    assert.equal(h.document.getElementById("website-editor-draft-state").classList.contains("hidden"), true);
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
