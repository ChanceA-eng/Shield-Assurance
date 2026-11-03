const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.join(__dirname, "..");
const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
const admin = fs.readFileSync(path.join(root, "admin", "admin.js"), "utf8");

class Element {
    constructor(tag = "div", attributes = {}) {
        this.tagName = tag.toUpperCase();
        this.attributes = { ...attributes };
        this.children = [];
        this.dataset = {};
        this.listeners = {};
        this.value = "";
        this.textContent = "";
        this.disabled = false;
        this.open = false;
        const classes = new Set();
        this.classList = {
            add: key => classes.add(key),
            remove: key => classes.delete(key),
            toggle: (key, enabled) => enabled ? classes.add(key) : classes.delete(key),
            contains: key => classes.has(key)
        };
    }
    append(...children) { children.forEach(child => { child.parentElement = this; this.children.push(child); }); }
    appendChild(child) { this.append(child); }
    replaceChildren(...children) { this.children = []; this.append(...children); }
    getAttribute(key) { return this.attributes[key] ?? null; }
    setAttribute(key, value) { this.attributes[key] = value; }
    removeAttribute(key) { delete this.attributes[key]; }
    matches(selectors) {
        return selectors.split(",").some(selector => {
            selector = selector.trim();
            const taggedAttribute = selector.match(/^([a-z]+)\[([a-z]+)(?:=([a-z]+))?\]$/i);
            if (taggedAttribute) return this.tagName === taggedAttribute[1].toUpperCase()
                && this.getAttribute(taggedAttribute[2]) !== null
                && (!taggedAttribute[3] || this.getAttribute(taggedAttribute[2]) === taggedAttribute[3]);
            if (selector.startsWith("#")) return this.attributes.id === selector.slice(1);
            if (selector.startsWith("[")) return Object.hasOwn(this.attributes, selector.slice(1, -1));
            return selector.toUpperCase() === this.tagName;
        });
    }
    closest(selector) { return this.matches(selector) ? this : this.parentElement?.closest(selector) || null; }
    contains(element) { return element === this || this.children.some(child => child.contains?.(element)); }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    querySelectorAll(selector) { return this.children.flatMap(child => [...(child.matches?.(selector) ? [child] : []), ...(child.querySelectorAll?.(selector) || [])]); }
    addEventListener(type, listener) { this.listeners[type] = listener; }
    fire(type, event = {}) { return this.listeners[type]?.(event); }
    showModal() { this.open = true; }
    close() { this.open = false; this.fire("close"); }
    focus() { this.focused = true; }
    click() { this.clicked = true; }
}

function sharedHelpers() {
    const company = app.match(/const SHIELD_COMPANY_SELECTOR = ([^\n]+);/)[0];
    const code = app.slice(app.indexOf("const websiteContentOwners ="), app.indexOf("const normalizeSocialUrl ="));
    return vm.runInNewContext(`${company}\n${code}\n({getWebsiteContentOwner, validateWebsiteAttribute, applyWebsiteAttribute, applyPageTextOverride});`, {
        window: { location: { origin: "https://example.org" } }, URL, Node: { TEXT_NODE: 3 }, console
    });
}

test("public rendering and preview use safe image and link attributes without exposing managed records", () => {
    const api = sharedHelpers();
    for (const value of ["javascript:alert(1)", "//evil.org", "/\\evil.org", "data:text/html,test", "https://", "/path with spaces"]) {
        assert.equal(api.validateWebsiteAttribute("href", value), false, value);
        assert.equal(api.validateWebsiteAttribute("src", value), false, value);
    }
    for (const value of ["/services/", "../assets/photo.png", "https://example.org/image.png"]) {
        assert.equal(api.validateWebsiteAttribute("src", value), true);
    }
    for (const value of ["#section", "mailto:agency@example.org", "tel:+15207836332"]) {
        assert.equal(api.validateWebsiteAttribute("href", value), true);
    }
    assert.equal(api.validateWebsiteAttribute("src", "mailto:agency@example.org"), false);
    const image = new Element("img", { src: "/old.png", srcset: "/old-2x.png 2x" });
    const source = new Element("source", { srcset: "/wide.png" });
    const picture = new Element("picture");
    picture.append(source, image);
    const doc = { querySelector: () => image };
    api.applyPageTextOverride(doc, "#photo::attr(src)", "/new.png");
    assert.equal(image.getAttribute("src"), "/new.png");
    assert.equal(image.getAttribute("srcset"), null);
    assert.equal(source.getAttribute("srcset"), null);
    api.applyPageTextOverride(doc, "#photo::attr(src)", "/old.png");
    assert.equal(image.getAttribute("srcset"), "/old-2x.png 2x");
    assert.equal(source.getAttribute("srcset"), "/wide.png");
    const link = new Element("a", { href: "/old/" });
    api.applyPageTextOverride({ querySelector: () => link }, "#link::attr(href)", "/new/");
    assert.equal(link.getAttribute("href"), "/new/");
    const managed = new Element("div", { "data-agent-grid": "" });
    managed.append(image);
    api.applyPageTextOverride(doc, "#photo::attr(src)", "/not-allowed.png");
    assert.equal(image.getAttribute("src"), "/old.png");
});

test("ownership recognizes company fields, profiles, articles, resources and legal documents", () => {
    const { getWebsiteContentOwner } = sharedHelpers();
    for (const attributes of [{ "data-site-phone-link": "" }, { "data-agent-grid": "" }, { id: "legal-body" }, { id: "article-card-grid" }, { id: "resources-sections" }, { "data-service-article": "" }]) {
        const container = new Element("div", attributes);
        const child = new Element("span");
        container.append(child);
        assert.ok(getWebsiteContentOwner(child), JSON.stringify(attributes));
    }
    assert.equal(getWebsiteContentOwner(new Element("h1")), null);
});

function visualHarness({ scope = "/", owner = null, candidates = [] } = {}) {
    const nodes = new Map();
    const get = id => {
        if (!nodes.has(id)) nodes.set(id, new Element());
        return nodes.get(id);
    };
    const document = {
        getElementById: get,
        createElement: tag => new Element(tag),
        querySelector: () => get("managed-target")
    };
    const page = get("website-editor-page");
    page.value = scope;
    page.selectedOptions = [{ textContent: "Home" }];
    const state = { content: { pages: {} }, websiteCopyDraft: { [scope]: {} } };
    const helpers = sharedHelpers();
    let renders = 0;
    let syncs = 0;
    const context = {
        document, state,
        websiteSaving: false, websiteLoading: false, websitePreviewPath: "/",
        websiteBaselines: new Map(), websitePageBaselines: new Map(),
        websiteEditorPage: page, websiteEditorPreview: new Element("iframe"), websiteEditorStatus: new Element(),
        siteApi: { ...helpers, getWebsiteContentOwner: () => owner },
        getEditorPreviewDocument: () => ({ querySelectorAll: () => [] }),
        collectWebsiteCandidates: () => candidates,
        renderWebsiteEditorFields: () => { renders++; }, syncWebsiteDraftState: () => { syncs++; },
        setStatus: (node, text) => { node.textContent = text; }
    };
    const start = admin.indexOf("    let websiteSelection =");
    const end = admin.indexOf("    const handleWebsitePreviewClick =", start);
    const api = vm.runInNewContext(`${admin.slice(start, end)}\n({openWebsiteElement});`, context);
    return { ...api, get, state, page, renders: () => renders, syncs: () => syncs };
}

test("click options edit nested text and link destinations together without replacing markup", () => {
    const anchor = new Element("a", { href: "/old/" });
    const span = new Element("span");
    anchor.append(span);
    const text = { nodeValue: "Read more" };
    const candidates = [
        { kind: "text", element: span, node: text, key: "#link span::text(0)", value: "Read more" },
        { kind: "attribute", element: anchor, attribute: "href", key: "#link::attr(href)", value: "/old/" }
    ];
    const h = visualHarness({ candidates });
    h.openWebsiteElement(span);
    assert.equal(h.get("website-element-dialog").open, true);
    const fields = h.get("website-element-options").children.map(label => label.children[1]);
    fields[0].value = "Explore coverage";
    fields[1].value = "/services/";
    h.get("website-element-form").fire("submit", { preventDefault() {} });
    assert.equal(text.nodeValue, "Explore coverage");
    assert.equal(anchor.getAttribute("href"), "/services/");
    assert.equal(anchor.children[0], span);
    assert.equal(h.state.websiteCopyDraft["/"]["#link::attr(href)"], "/services/");
    assert.equal(h.get("website-element-dialog").open, false);
});

test("invalid link options apply nothing; cancel does not create drafts; shared preview can select body content", () => {
    const paragraph = new Element("p");
    const text = { nodeValue: "Original" };
    const link = new Element("a", { href: "/old/" });
    paragraph.append(link);
    const candidates = [
        { kind: "text", element: paragraph, node: text, key: "#p::text(0)", value: "Original" },
        { kind: "attribute", element: link, attribute: "href", key: "#a::attr(href)", value: "/old/" }
    ];
    const h = visualHarness({ scope: "*", candidates });
    h.openWebsiteElement(paragraph);
    assert.equal(h.page.value, "/");
    h.get("website-element-close").fire("click");
    assert.equal(Object.keys(h.state.websiteCopyDraft["/"]).length, 0);
    h.openWebsiteElement(paragraph);
    const fields = h.get("website-element-options").children.map(label => label.children[1]);
    fields[0].value = "Must not apply";
    fields[1].value = "javascript:alert(1)";
    h.get("website-element-form").fire("submit", { preventDefault() {} });
    assert.equal(text.nodeValue, "Original");
    assert.equal(Object.keys(h.state.websiteCopyDraft["/"]).length, 0);
    assert.equal(h.get("website-element-dialog").open, true);
    assert.match(h.get("website-element-status").textContent, /valid image or link URL/);
});

test("managed content offers its workspace rather than editable overrides", () => {
    const h = visualHarness({ owner: { label: "Agency Settings", panel: "agency-settings" } });
    h.openWebsiteElement(new Element("img"));
    assert.equal(h.get("website-element-options").children.length, 0);
    assert.equal(h.get("website-element-apply").classList.contains("hidden"), true);
    assert.match(h.get("website-element-context").textContent, /Agency Settings/);
    h.get("website-element-manage").fire("click");
    assert.equal(h.get("managed-target").clicked, true);
    assert.equal(h.get("website-element-dialog").open, false);
});

test("clicking an image offers URL and alt text and writes the shared attribute shape", () => {
    const image = new Element("img", { src: "/old.png", alt: "" });
    const candidates = ["src", "alt"].map(attribute => ({
        kind: "attribute", element: image, attribute,
        key: `#photo::attr(${attribute})`, value: image.getAttribute(attribute)
    }));
    const h = visualHarness({ candidates });
    h.openWebsiteElement(image);
    const fields = h.get("website-element-options").children.map(label => label.children[1]);
    fields[0].value = "/assets/new.png";
    fields[1].value = "A useful description";
    h.get("website-element-form").fire("submit", { preventDefault() {} });
    assert.equal(image.getAttribute("src"), "/assets/new.png");
    assert.equal(image.getAttribute("alt"), "A useful description");
    assert.equal(h.state.websiteCopyDraft["/"]["#photo::attr(alt)"], "A useful description");
});

test("collapsed preview sections can be revealed without creating a published-content edit", () => {
    const details = new Element("details");
    const summary = new Element("summary");
    details.append(summary);
    const h = visualHarness();
    h.openWebsiteElement(summary);
    assert.equal(h.get("website-element-reveal").textContent, "Expand in preview");
    h.get("website-element-reveal").fire("click");
    assert.equal(details.open, true);
    assert.equal(h.get("website-element-dialog").open, false);
    assert.equal(Object.keys(h.state.websiteCopyDraft["/"]).length, 0);
});

function interactionHarness() {
    const nodes = new Map();
    const get = id => {
        if (!nodes.has(id)) nodes.set(id, new Element());
        return nodes.get(id);
    };
    const buttons = ["edit", "navigate"].map(mode => {
        const button = new Element("button");
        button.dataset.previewMode = mode;
        return button;
    });
    const page = get("page");
    page.value = "/";
    page.options = [{ value: "/" }, { value: "/about/" }];
    const preview = {
        body: new Element("body"), defaultView: { Element, location: {} },
        baseURI: "http://localhost:8000/?admin-preview=1",
        location: { pathname: "/", search: "?admin-preview=1" },
        querySelectorAll: () => []
    };
    let edits = 0;
    let loaded;
    const context = {
        document: { getElementById: get, querySelectorAll: () => buttons, createElement: tag => new Element(tag) },
        websitePreviewMode: "edit", websiteSaving: false, websiteLoading: false,
        getEditorPreviewDocument: () => preview,
        websiteEditorPage: page, websiteEditorSearch: get("search"), websiteEditorStatus: get("status"),
        window: { location: { origin: "http://localhost:8000" } },
        siteApi: sharedHelpers(), URL,
        setStatus: (node, message) => { node.textContent = message; },
        openWebsiteElement: () => { edits++; },
        loadWebsiteEditorPage: options => { loaded = options; }
    };
    const start = admin.indexOf("    const syncWebsitePreviewMode =");
    const end = admin.indexOf("    const loadWebsiteEditorPage =", start);
    const api = vm.runInNewContext(`${admin.slice(start, end)}\n({
        handleWebsitePreviewClick, syncWebsitePreviewMode,
        mode(value) { websitePreviewMode = value; syncWebsitePreviewMode(); },
        saving(value) { websiteSaving = value; }
    });`, context);
    return {
        ...api, get, buttons, page, preview, edits: () => edits, loaded: () => loaded,
        click(target) {
            let prevented = false;
            api.handleWebsitePreviewClick({ target, preventDefault() { prevented = true; }, stopImmediatePropagation() {} });
            return prevented;
        }
    };
}

test("Edit and Navigate have distinct pressed states, preview styling, and link behavior", () => {
    const h = interactionHarness();
    const link = new Element("a", { href: "/about/?section=team#people" });
    h.syncWebsitePreviewMode();
    assert.equal(h.buttons[0].getAttribute("aria-pressed"), "true");
    assert.equal(h.preview.body.getAttribute("data-admin-preview-mode"), "edit");
    assert.equal(h.click(link), true);
    assert.equal(h.edits(), 1);
    assert.equal(h.loaded(), undefined);
    h.mode("navigate");
    assert.equal(h.buttons[1].getAttribute("aria-pressed"), "true");
    assert.equal(h.buttons[0].getAttribute("aria-pressed"), "false");
    assert.equal(h.preview.body.getAttribute("data-admin-preview-mode"), "navigate");
    assert.match(h.get("website-editor-mode-help").textContent, /Navigate mode/);
    h.click(link);
    assert.equal(h.edits(), 1);
    assert.equal(h.page.value, "/about/");
    assert.equal(h.loaded().search, "?section=team");
    assert.equal(h.loaded().hash, "#people");
    assert.equal(h.get("search").value, "");
});

test("Navigate supports unlisted internal pages and same-page anchors but blocks unsafe destinations", () => {
    const h = interactionHarness();
    h.mode("navigate");
    h.click(new Element("a", { href: "#faq" }));
    assert.equal(h.preview.defaultView.location.hash, "#faq");
    assert.equal(h.loaded(), undefined);
    h.click(new Element("a", { href: "/articles/new-guide/" }));
    assert.equal(h.page.children[0].value, "/articles/new-guide/");
    assert.equal(h.page.value, "/articles/new-guide/");
    for (const href of ["https://example.org/", "tel:+15555555555", "/admin/", "javascript:alert(1)"]) {
        const loaded = h.loaded();
        h.click(new Element("a", { href }));
        assert.equal(h.loaded(), loaded);
        assert.match(h.get("status").textContent, /cannot open|invalid destination/);
    }
});

test("Navigate allows menu and FAQ interaction without edits and blocks action buttons and saving-time navigation", () => {
    const h = interactionHarness();
    h.mode("navigate");
    assert.equal(h.click(new Element("summary")), false);
    assert.equal(h.click(new Element("button", { id: "mobile-menu-toggle" })), false);
    assert.equal(h.click(new Element("button")), true);
    assert.match(h.get("status").textContent, /disabled in preview/);
    h.saving(true);
    assert.equal(h.click(new Element("a", { href: "/about/" })), true);
    assert.equal(h.loaded(), undefined);
    assert.equal(h.edits(), 0);
});
