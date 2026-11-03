const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const legal = require("../legal-content.js");
const root = path.join(__dirname, "..");
const item = (str, y, size = 12, x = 20) => ({ str, transform: [size, 0, 0, size, x, y], width: str.length * size / 2 });
const file = (name = "policy.pdf", value = "%PDF-test") => ({
    name, size: value.length,
    arrayBuffer: async () => Buffer.from(value),
    slice: (start, end) => ({ arrayBuffer: async () => Buffer.from(value.slice(start, end)) })
});
const pdfLibrary = (pages) => {
    let destroyed = 0;
    return {
        getDocument: () => ({
            promise: Promise.resolve({
                numPages: pages.length,
                getPage: async (number) => ({ getTextContent: async () => pages[number - 1], cleanup() {} })
            }),
            destroy: async () => { destroyed++; }
        }),
        destroyed: () => destroyed
    };
};

test("PDF text becomes escaped semantic website content, preserving words and page order", () => {
    const html = legal.pdfPagesToHtml([
        { items: [item("Privacy Policy", 750, 20), item("We collect", 710), item("your information.", 695), item("\u2022 Contact details", 665), item("\u2022 Policy details", 650)] },
        { items: [item("Your rights", 750, 18), item("<script>alert(1)</script> & more", 710)] }
    ]);
    assert.match(html, /^<h2>Privacy Policy<\/h2>/);
    assert.match(html, /<p>We collect your information\.<\/p>/);
    assert.match(html, /<ul><li>Contact details<\/li><li>Policy details<\/li><\/ul>/);
    assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt; &amp; more/);
    assert.ok(html.indexOf("Your rights") > html.indexOf("Policy details"));
});

test("PDF extraction rejects fake, oversized, scanned and mixed PDFs without returning partial content", async () => {
    const library = pdfLibrary([{ items: [item("Approved text", 700)] }]);
    await assert.rejects(legal.extractPdf(file("policy.txt"), library), /Choose a PDF/);
    await assert.rejects(legal.extractPdf({ ...file(), size: 10485761 }, library), /10 MB/);
    await assert.rejects(legal.extractPdf(file("policy.pdf", "not a pdf"), library), /not a valid PDF/);
    const mixed = pdfLibrary([{ items: [item("Approved text", 700)] }, { items: [] }]);
    await assert.rejects(legal.extractPdf(file(), mixed), /Page 2 has no selectable text/);
    assert.equal(mixed.destroyed(), 1);
    const tooLong = pdfLibrary(Array.from({ length: 101 }, () => ({ items: [] })));
    await assert.rejects(legal.extractPdf(file(), tooLong), /100 pages/);
    assert.equal(tooLong.destroyed(), 1);
});

test("PDF extraction reports all pages, cleans up, and propagates parser errors", async () => {
    const library = pdfLibrary([{ items: [item("First paragraph", 700)] }, { items: [item("Second paragraph", 700)] }]);
    const progress = [];
    const result = await legal.extractPdf(file(), library, (...values) => progress.push(values));
    assert.equal(result.pages, 2);
    assert.match(result.html, /First paragraph.*\n.*Second paragraph/);
    assert.deepEqual(progress, [[1, 2], [2, 2]]);
    assert.equal(library.destroyed(), 1);
    let cleaned = false;
    await assert.rejects(legal.extractPdf(file(), { getDocument: () => ({
        promise: Promise.reject(new Error("Password protected")),
        destroy: async () => { cleaned = true; }
    }) }), /Password protected/);
    assert.equal(cleaned, true);
});

test("public and preview formatting use a restrictive shared tag/attribute policy without PDF styles", () => {
    let options;
    const result = legal.normalize("<h1 style='color:red'>Policy</h1>", {
        marked: { parse: value => value },
        DOMPurify: { sanitize: (value, config) => { options = config; return value; } }
    });
    assert.match(result, /^<h2/);
    assert.ok(!options.ALLOWED_ATTR.includes("style"));
    assert.ok(!options.ALLOWED_ATTR.includes("class"));
    assert.ok(!options.ALLOWED_TAGS.includes("iframe"));
    assert.ok(!options.ALLOWED_TAGS.includes("script"));
    assert.equal(options.ALLOW_DATA_ATTR, false);
    for (const slug of ["terms-of-use", "privacy-policy", "admin"]) {
        const html = fs.readFileSync(path.join(root, slug, "index.html"), "utf8");
        assert.match(html, /legal-content\.js/);
        assert.match(html, /marked@15\.0\.12/);
        assert.match(html, /dompurify@3\.2\.6/);
        if (slug !== "admin") {
            assert.match(html, /legal-page\.js/);
            assert.match(html, /class="legal-document-body/);
        }
    }
});

class Element {
    constructor() {
        this.value = ""; this.checked = false; this.listeners = {}; this.files = [];
        const classes = new Set();
        this.classList = { add: key => classes.add(key), remove: key => classes.delete(key), contains: key => classes.has(key) };
    }
    addEventListener(type, handler) { (this.listeners[type] ||= []).push(handler); }
    async fire(type, event = {}) { for (const handler of this.listeners[type] || []) await handler(event); }
}

function editorHarness(backend = {}) {
    const nodes = new Map();
    const get = id => {
        if (!nodes.has(id)) nodes.set(id, new Element());
        return nodes.get(id);
    };
    const form = get("form");
    form.elements = Object.fromEntries(["slug", "title", "effectiveDate", "lastRevised", "pdfUrl", "contentHtml"].map(key => [key, new Element()]));
    Object.assign(form.elements.slug, { value: "privacy-policy" });
    form.elements.title.value = "Privacy Policy";
    form.elements.contentHtml.value = "<p>Existing</p>";
    let dirty = 0;
    let published;
    const statuses = [];
    const library = pdfLibrary([{ items: [item("Updated approved text", 700)] }]);
    const scope = {
        document: { getElementById: get },
        window: { confirm: () => true, clearTimeout() {}, setTimeout: fn => fn(), ShieldLegalContent: { ...legal, normalize: value => value } },
        loadPdfLibrary: async () => library, console
    };
    const source = fs.readFileSync(path.join(root, "admin", "legal-editor.js"), "utf8");
    const start = source.indexOf("    const initialize =");
    const end = source.indexOf("    window.ShieldLegalEditor =", start);
    const initialize = vm.runInNewContext(`let instance; ${source.slice(start, end)} initialize;`, scope);
    const api = initialize({
        form, backend, status: get("status"),
        setStatus: (node, message, tone) => { statuses.push({ message, tone }); },
        onDirty: () => { dirty++; },
        onPublished: policy => { published = policy; }
    });
    return { api, get, form, statuses, dirty: () => dirty, published: () => published };
}

test("legal import stays local and publishing requires review before saving formatted content only", async () => {
    const calls = [];
    const h = editorHarness({
        saveLegalDocument: async policy => { calls.push("save"); assert.equal(policy.pdfUrl, ""); }
    });
    h.get("legal-pdf-upload").files = [file()];
    await h.get("legal-pdf-upload").fire("change");
    assert.equal(h.dirty(), 1);
    assert.equal(calls.length, 0);
    assert.match(h.form.elements.contentHtml.value, /Updated approved text/);
    await h.form.fire("submit", { preventDefault() {} });
    assert.equal(calls.length, 0);
    assert.match(h.statuses.at(-1).message, /confirm review/);
    h.get("legal-import-reviewed").checked = true;
    await h.form.fire("submit", { preventDefault() {} });
    assert.deepEqual(calls, ["save"]);
    assert.equal(h.published().slug, "privacy-policy");
    assert.equal(h.form.inert, false);
});

test("failed legal record publishing retains the local draft and review for retry", async () => {
    const h = editorHarness({
        saveLegalDocument: async () => { throw new Error("Write denied"); }
    });
    h.get("legal-pdf-upload").files = [file()];
    await h.get("legal-pdf-upload").fire("change");
    h.get("legal-import-reviewed").checked = true;
    await h.form.fire("submit", { preventDefault() {} });
    assert.equal(h.get("legal-import-reviewed").checked, true);
    assert.match(h.form.elements.contentHtml.value, /Updated approved text/);
    assert.equal(h.published(), undefined);
    assert.equal(h.statuses.at(-1).tone, "error");
    assert.match(h.statuses.at(-1).message, /Write denied/);
});

test("public legal print controls invoke browser print without uploading or exposing source PDFs", () => {
    let click;
    let prints = 0;
    const source = fs.readFileSync(path.join(root, "legal-page.js"), "utf8");
    const document = {
        addEventListener: (type, handler) => handler(),
        getElementById: () => ({ addEventListener: (type, handler) => { click = handler; } })
    };
    const window = { print: () => { prints++; }, location: { search: "?legal-editor-preview=1" } };
    window.parent = {};
    window.window = window;
    vm.runInNewContext(source, { document, window, URLSearchParams });
    click();
    assert.equal(prints, 1);
    for (const slug of ["terms-of-use", "privacy-policy"]) {
        const html = fs.readFileSync(path.join(root, slug, "index.html"), "utf8");
        assert.match(html, /id="legal-print"/);
    }
    const editor = fs.readFileSync(path.join(root, "admin", "legal-editor.js"), "utf8");
    assert.doesNotMatch(editor, /uploadLegalPdf|\.storage|fetch\(/);
    const styles = fs.readFileSync(path.join(root, "styles.css"), "utf8");
    assert.match(styles, /@media print/);
    assert.match(styles, /#legal-print \{ display: none !important/);
});
