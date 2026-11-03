const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");
const links = require("../articles/service-links.js");
const root = path.resolve(__dirname, "..");
const published = () => ({
    slug: "my-new-home-guide", title: "What should I ask about my home coverage?",
    content_html: "<h2>A useful question</h2><p>An answer edited in Admin.</p>",
    excerpt: "Practical questions for your next review.", category: "Home Insurance",
    related_service_url: "/services/#homeowners-insurance", noindex: false,
    author_name: "Shield Assurance LLC", sources: ["https://difi.az.gov/"],
    published_at: "2026-10-25T12:00:00Z", updated_at: "2026-10-25T13:00:00Z"
});

test("block insertion restores the caret before focusing the editor", () => {
    const source = fs.readFileSync(path.join(root, "admin/admin.js"), "utf8");
    const start = source.indexOf("    let studioSavedRange = null;");
    const end = source.indexOf("    const insertStudioBlock =", start);
    for (const useSaved of [false, true]) {
        const editorNode = {};
        const outsideNode = {};
        const wanted = { commonAncestorContainer: editorNode };
        wanted.cloneRange = () => wanted;
        const outside = { commonAncestorContainer: outsideNode, cloneRange: () => outside };
        const selection = {
            rangeCount: 1,
            range: useSaved ? outside : wanted,
            getRangeAt() { return this.range; },
            removeAllRanges() { this.rangeCount = 0; },
            addRange(range) { this.range = range; this.rangeCount = 1; }
        };
        const context = vm.createContext({
            window: { getSelection: () => selection },
            studioEditor: {
                contains: node => node === editorNode,
                focus() { selection.range = outside; }
            },
            wanted
        });
        vm.runInContext(source.slice(start, end) + "\nstudioSavedRange = wanted; restoreStudioRange();", context);
        assert.equal(selection.range, wanted, useSaved ? "restore saved position after toolbar focus" : "preserve current position before focus changes it");
    }
});

test("article history includes DOM edits, coalesces one action, clears redo, and resets per article", async () => {
    const source = fs.readFileSync(path.join(root, "admin/admin.js"), "utf8");
    const start = source.indexOf("    let studioSavedRange = null;");
    const end = source.indexOf("    const restoreStudioRange =", start);
    const undo = {}, redo = {}, events = [];
    const editor = { innerHTML: "<p>Original</p>", focus() {}, contains: node => node === editor, dispatchEvent: event => events.push(event.type) };
    const range = { selectNodeContents() {}, collapse() {}, cloneRange() { return this; } };
    const selection = {
        rangeCount: 0, anchorNode: editor, focusNode: editor, anchorOffset: 0, focusOffset: 0,
        removeAllRanges() { this.rangeCount = 0; },
        addRange() { this.rangeCount = 1; },
        setBaseAndExtent() { this.rangeCount = 1; },
        getRangeAt: () => range
    };
    const context = vm.createContext({
        studioEditor: editor, window: { getSelection: () => selection },
        document: { querySelector: selector => selector.includes('"undo"') ? undo : redo, createRange: () => range },
        Event, queueMicrotask
    });
    vm.runInContext(source.slice(start, end) + "\nresetStudioHistory();", context);
    assert.equal(undo.disabled, true);
    editor.innerHTML = "<p>Original</p><section>New block</section>";
    vm.runInContext("queueStudioHistory(); queueStudioHistory();", context);
    await Promise.resolve();
    assert.equal(vm.runInContext("studioHistory.length", context), 2);
    assert.equal(undo.disabled, false);
    vm.runInContext("moveStudioHistory(-1);", context);
    assert.equal(editor.innerHTML, "<p>Original</p>");
    assert.equal(redo.disabled, false);
    vm.runInContext("moveStudioHistory(1);", context);
    assert.match(editor.innerHTML, /New block/);
    vm.runInContext("moveStudioHistory(-1);", context);
    editor.innerHTML = "<p>A different edit</p>";
    vm.runInContext("recordStudioHistory(); moveStudioHistory(1);", context);
    assert.equal(editor.innerHTML, "<p>A different edit</p>");
    assert.equal(redo.disabled, true);
    editor.innerHTML = "<p>Another article</p>";
    vm.runInContext("resetStudioHistory(); moveStudioHistory(-1);", context);
    assert.equal(editor.innerHTML, "<p>Another article</p>");
    assert.equal(undo.disabled, true);
    assert.deepEqual(events, ["input", "input", "input"]);
});

test("service destinations are optional, independent of slugs, and reject conflicting assignments", () => {
    assert.equal(Object.keys(links.services).length, 11);
    assert.deepEqual(links.destinations([{ ...published(), related_service_url: "" }]), {});
    assert.deepEqual(links.destinations([published()]), { "homeowners-insurance": "/articles/my-new-home-guide/" });
    assert.throws(() => links.destinations([published(), { ...published(), slug: "second-home-guide" }]), /More than one/);
    assert.throws(() => links.destinations([{ ...published(), slug: "../bad" }]), /invalid address/);
    for (const service of Object.keys(links.services)) {
        assert.ok(links.destinations([{ ...published(), related_service_url: "/services/#" + service }])[service]);
    }
});

test("generated content is removed and Admin makes assignment explicit rather than guessing from titles", () => {
    assert.equal(fs.existsSync(path.join(root, "articles/service-drafts.js")), false);
    for (const slug of Object.values(links.services)) assert.equal(fs.existsSync(path.join(root, "guides", slug, "index.html")), false);
    const html = fs.readFileSync(path.join(root, "admin/index.html"), "utf8");
    const js = fs.readFileSync(path.join(root, "admin/admin.js"), "utf8");
    assert.match(html, /Link to a Services button \(optional\)/);
    assert.match(html, /None - article library only/);
    assert.doesNotMatch(html + js, /service-drafts|importServiceDrafts|suggestStudioService/);
    assert.match(js, /already uses this Services button/);
    const sql = fs.readFileSync(path.join(root, "service-article-mapping.sql"), "utf8");
    assert.match(sql, /unique index/);
    assert.match(sql, /where status = 'published' and related_service_url <> ''/);
});

test("unpublished draft addresses follow titles while published article addresses stay stable", () => {
    const source = fs.readFileSync(path.join(root, "admin/admin.js"), "utf8");
    const fn = source.match(/const syncStudioSlug = \(\) => \{[\s\S]*?\n    \};/)[0];
    const context = vm.createContext({ state: { article: { id: "saved", slug: "stable" } }, studioSlug: { value: "stable" }, studioTitle: { value: "New title" }, slugifyTitle: () => "new-title" });
    vm.runInContext(fn + "\nsyncStudioSlug();", context);
    assert.equal(context.studioSlug.value, "new-title");
    context.state.article.article_id = "published-id";
    context.studioSlug.value = "stable";
    vm.runInContext("syncStudioSlug();", context);
    assert.equal(context.studioSlug.value, "stable");
    context.state.article = null;
    vm.runInContext("syncStudioSlug();", context);
    assert.equal(context.studioSlug.value, "new-title");
});

test("service links remain visible without an assigned article and prefer a published destination", async () => {
    const source = fs.readFileSync(path.join(root, "articles/service-links.js"), "utf8");
    for (const [destinations, expected] of [
        [{}, "/resources/?type=article&service=%2Fservices%2F%23homeowners-insurance"],
        [{ "homeowners-insurance": "/articles/new-title/" }, "/articles/new-title/"]
    ]) {
        const link = { dataset: { serviceArticle: "homeowners-insurance" }, hidden: true };
        const context = vm.createContext({ module: { exports: {} }, document: { querySelectorAll: () => [link] },
            fetch: async () => ({ ok: true, json: async () => ({ destinations }) }), console });
        vm.runInContext(source, context);
        await context.module.exports.load();
        assert.equal(link.href, expected);
        assert.equal(link.hidden, false);
    }
});

test("placeholder warnings match exact template prompts rather than ordinary sentences", () => {
    const source = fs.readFileSync(path.join(root, "admin/admin.js"), "utf8");
    const start = source.indexOf("    const studioPlaceholderTexts =");
    const end = source.indexOf("    const getStudioChecklist", start);
    const nodes = [
        { textContent: "Enter a reader question" },
        { textContent: "Enter a clear, accurate answer." },
        { textContent: "Enter a claim online through your carrier." },
        { textContent: "Enter an agreement only after reviewing its terms." }
    ];
    const context = vm.createContext({ studioEditor: { querySelectorAll: () => nodes } });
    vm.runInContext(source.slice(start, end) + "\nvar matches = findStudioPlaceholders();", context);
    assert.equal(context.matches.length, 2);
    assert.equal(context.matches[0], nodes[0]);
    assert.match(source, /Replace this example text in the article:/);
    assert.match(source, /locate.textContent = "Find text"/);
    assert.doesNotMatch(source, /An article with a very similar title already exists/);
});

test("published rendering uses Admin content with canonical HTML and safe schema", async () => {
    const { renderArticle } = await import("../lib/article-pages.js");
    const html = await renderArticle(published());
    assert.match(html, /An answer edited in Admin/);
    assert.match(html, /<section id="article-library" class="hidden"/);
    assert.match(html, /articles\/my-new-home-guide\//);
    const schema = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    assert.equal(schema.headline, published().title);
    assert.equal(schema.citation[0], published().sources[0]);
    const unsafe = await renderArticle({
        ...published(),
        title: "</title><script>bad()</script>",
        content_html: '<p style="color:#0ea5e9;background-color:#fef08a">Safe</p><p style="position:fixed;color:expression(alert(1))">Unsafe style</p><script>bad()</script><a href="javascript:bad()">bad</a><img src=x onerror=bad()>'
    });
    assert.match(unsafe, /style="color:#0ea5e9;background-color:#fef08a"/);
    assert.doesNotMatch(unsafe, /position:fixed|expression\(|onerror=|href="javascript:|<script>bad/);
});

test("sitemap indexes published articles but never the removed static guides", async () => {
    const { renderSitemap } = await import("../lib/article-pages.js");
    const xml = await renderSitemap([published(), { ...published(), slug: "private-guide", noindex: true }]);
    assert.match(xml, /articles\/my-new-home-guide\//);
    assert.doesNotMatch(xml, /\/guides\/|private-guide/);
    assert.match(xml, /<lastmod>2026-10-25T13:00:00.000Z<\/lastmod>/);
});

test("article routes and service endpoint use only published Admin destinations, without fallback content", async () => {
    const handler = (await import("../api/article.js")).default;
    const service = (await import("../api/service-articles.js")).default;
    const originalFetch = global.fetch;
    const names = ["SUPABASE_URL", "SUPABASE_SECRET_KEY"];
    const old = names.map(name => process.env[name]);
    process.env.SUPABASE_URL = "https://database.example";
    process.env.SUPABASE_SECRET_KEY = "test-only";
    let rows = [published()], calls = [];
    global.fetch = async url => { calls.push(String(url)); return Response.json(rows); };
    async function request(query, endpoint = handler) {
        const res = { code: 200, headers: {}, setHeader(k,v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, send(b) { this.body = b; return this; }, json(b) { this.body = b; return this; }, end() { return this; } };
        await endpoint({ method: "GET", query }, res);
        return res;
    }
    try {
        assert.equal((await request({ slug: "../secret" })).code, 404);
        assert.equal(calls.length, 0);
        const legacy = await request({ slug: "homeowners-insurance-arizona", legacy: "1" });
        assert.equal(legacy.code, 302);
        assert.equal(legacy.headers.Location, "/articles/my-new-home-guide/");
        assert.equal((await request({ slug: published().slug })).code, 200);
        assert.deepEqual((await request({}, service)).body.destinations, { "homeowners-insurance": "/articles/my-new-home-guide/" });
        assert.ok(calls.every(url => url.includes("status=eq.published") && url.includes("published_at=lte.")));
        rows = [];
        assert.equal((await request({ slug: published().slug })).code, 404);
        assert.equal((await request({ slug: "homeowners-insurance-arizona", legacy: "1" })).code, 410);
        assert.deepEqual((await request({}, service)).body.destinations, {});
        rows = [published(), { ...published(), slug: "conflict" }];
        assert.equal((await request({}, service)).code, 503);
        global.fetch = async () => new Response("Offline", { status: 503 });
        assert.equal((await request({ slug: published().slug })).code, 503);
    } finally {
        global.fetch = originalFetch;
        names.forEach((name, i) => { if (old[i] === undefined) delete process.env[name]; else process.env[name] = old[i]; });
    }
});

test("pasted article links are repaired, including doubled schemes from the old link prompt", async () => {
    const { normalizeLink, renderArticle } = await import("../lib/article-pages.js");
    assert.equal(normalizeLink("https://https://roc.az.gov/applying-for-a-license"), "https://roc.az.gov/applying-for-a-license");
    assert.equal(normalizeLink("https://https://www.shield-assurance.com/quote/?line=business"), "/quote/?line=business");
    assert.equal(normalizeLink("http://https://difi.az.gov"), "https://difi.az.gov/");
    assert.equal(normalizeLink("www.iii.org/article"), "https://www.iii.org/article");
    assert.equal(normalizeLink("roc.az.gov"), "https://roc.az.gov/");
    assert.equal(normalizeLink("/services/"), "/services/");
    assert.equal(normalizeLink("mailto:support@shield-assurance.com"), "mailto:support@shield-assurance.com");
    assert.equal(normalizeLink("javascript:alert(1)"), "");
    const html = await renderArticle({ ...published(), content_html: '<p><a href="https://https://roc.az.gov/x">ROC</a> <a href="https://https://www.shield-assurance.com/get-a-quote/">quote</a></p>' });
    assert.match(html, /<a href="https:\/\/roc\.az\.gov\/x" rel="noopener noreferrer">ROC<\/a>/);
    assert.match(html, /<a href="\/get-a-quote\/">quote<\/a>/);
    assert.doesNotMatch(html, /https:\/\/https:/);
    const admin = fs.readFileSync(path.join(root, "admin/admin.js"), "utf8");
    assert.match(admin, /window\.prompt\("Paste the link address[^"]*", ""\)/);
    assert.match(admin, /createLink", false, href\)/);
});

test("embedded article images are served separately with long caching instead of inflating the page", async () => {
    const { renderArticle } = await import("../lib/article-pages.js");
    const png = "data:image/png;base64," + Buffer.from("fake-image").toString("base64");
    const article = { ...published(), cover_image_url: png, cover_image_alt: "Tucson home", content_html: `<p>Hi</p><figure><img src="${png}" alt="Roof"></figure>` };
    const html = await renderArticle(article);
    assert.doesNotMatch(html, /data:image/);
    assert.match(html, /<img id="article-cover" class="[^"]*" src="\/api\/article-image\?slug=my-new-home-guide&amp;img=cover&amp;v=\d+" alt="Tucson home"/);
    assert.doesNotMatch(html, /id="article-cover" class="[^"]*\bhidden\b/);
    assert.match(html, /<img src="\/api\/article-image\?slug=my-new-home-guide&amp;img=0&amp;v=\d+" alt="Roof" loading="lazy"/);

    const image = (await import("../api/article-image.js")).default;
    const originalFetch = global.fetch;
    const old = [process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY];
    process.env.SUPABASE_URL = "https://database.example";
    process.env.SUPABASE_SECRET_KEY = "test-only";
    const calls = [];
    global.fetch = async url => { calls.push(String(url)); return Response.json([article]); };
    const request = async query => {
        const res = { code: 200, headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, send(b) { this.body = b; return this; }, end() { return this; } };
        await image({ method: "GET", query }, res);
        return res;
    };
    try {
        const cover = await request({ slug: article.slug, img: "cover" });
        assert.equal(cover.code, 200);
        assert.equal(cover.headers["Content-Type"], "image/png");
        assert.match(cover.headers["Cache-Control"], /s-maxage=60/);
        assert.equal(cover.body.toString(), "fake-image");
        assert.match(calls[0], /select=slug%2Ccover_image_url/);
        assert.equal((await request({ slug: article.slug, img: "0" })).body.toString(), "fake-image");
        assert.equal((await request({ slug: article.slug, img: "1" })).code, 404);
        assert.equal((await request({ slug: "../x", img: "cover" })).code, 404);
        assert.equal((await request({ slug: article.slug, img: "svg" })).code, 404);
    } finally {
        global.fetch = originalFetch;
        [["SUPABASE_URL", old[0]], ["SUPABASE_SECRET_KEY", old[1]]].forEach(([name, value]) => { if (value === undefined) delete process.env[name]; else process.env[name] = value; });
    }
});

test("article pages are edge-cached briefly and list endpoints avoid downloading article bodies", () => {
    const article = fs.readFileSync(path.join(root, "api/article.js"), "utf8");
    assert.match(article, /s-maxage=60, stale-while-revalidate=600/);
    for (const file of ["api/service-articles.js", "api/article-sitemap.js"]) {
        assert.doesNotMatch(fs.readFileSync(path.join(root, file), "utf8"), /publishedArticles\(\)/);
    }
    const admin = fs.readFileSync(path.join(root, "admin/admin.js"), "utf8");
    assert.match(admin, /compressStudioImage\(file, 1600\)/);
    assert.match(admin, /compressStudioImage\(file, 1200\)/);
    assert.match(admin, /optimizeStudioImages\(article\)/);
});

test("Article Studio includes the writing guide panel and the repository guide", () => {
    const html = fs.readFileSync(path.join(root, "admin/index.html"), "utf8");
    assert.equal((html.match(/data-studio-guide-open/g) || []).length, 2);
    assert.match(html, /<aside id="studio-guide" class="studio-guide hidden"/);
    assert.match(html, /id="studio-text-color"/);
    assert.match(html, /id="studio-highlight-color"/);
    assert.match(html, /data-table-action="column-after"/);
    assert.match(html, /data-table-action="column-delete"/);
    assert.match(html, /data-cmd="strikeThrough"/);
    for (const id of ["sg-plan", "sg-title", "sg-details", "sg-structure", "sg-style", "sg-toolbar", "sg-blocks", "sg-publish", "sg-template", "sg-checklist"]) {
        assert.match(html, new RegExp(`href="#${id}"[\\s\\S]*id="${id}"`));
    }
    assert.ok(fs.existsSync(path.join(root, "ARTICLE-WRITING-GUIDE.md")));
    const guide = fs.readFileSync(path.join(root, "ARTICLE-WRITING-GUIDE.md"), "utf8");
    assert.match(guide, /\| Text color \/ Apply color \|/);
    assert.match(guide, /\+ Column left \/ \+ Column right/);
    assert.doesNotMatch(html + guide, /8th-grade|eighth-grade|[\u00c3\u00e2\uFFFD]/);
    assert.match(html, /Professional, advisory writing for adult insurance buyers/);
    assert.match(guide, /professional, advisory voice for adult insurance buyers/);
    assert.match(html, /50&ndash;65 characters/);
    assert.match(html, /FAQ BLOCK &times; 3&ndash;6/);
});

test("Resources paginates all published articles and uses canonical article links", () => {
    const html = fs.readFileSync(path.join(root, "resources/index.html"), "utf8");
    assert.match(html, /while \(articles.length < result.total\)/);
    assert.match(html, /url: "\/articles\/" \+ encodeURIComponent\(article.slug\) \+ "\/"/);
    assert.match(html, /Resources failed to load/);
});

test("article action labels override detail text rules with readable button and link colors", () => {
    const html = fs.readFileSync(path.join(root, "articles/index.html"), "utf8");
    assert.match(html, /#article-detail #article-related-service,[\s\S]*?#article-filters button \{ background: #0b1323 !important; color: #ffffff !important/);
    assert.match(html, /#article-filters button :is\(span, svg\) \{ color: #ffffff !important/);
    assert.match(html, /#article-body a,[\s\S]*?#article-source-list a \{ color: #0369a1 !important; text-decoration: underline/);
    assert.match(html, /#article-pagination button \{ background: #ffffff !important; color: #334155 !important/);
    const luminance = hex => hex.match(/\w\w/g).map(channel => {
        const n = parseInt(channel, 16) / 255;
        return n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4;
    }).reduce((sum, channel, i) => sum + channel * [.2126, .7152, .0722][i], 0);
    for (const [foreground, background] of [["ffffff", "0b1323"], ["ffffff", "075985"], ["0369a1", "ffffff"], ["334155", "ffffff"]]) {
        const values = [luminance(foreground), luminance(background)];
        assert.ok((Math.max(...values) + .05) / (Math.min(...values) + .05) >= 4.5, foreground + "/" + background);
    }
});

test("mobile Admin keeps authentication visibility and a bounded scrolling workspace", () => {
    const css = fs.readFileSync(path.join(root, "admin/admin.css"), "utf8");
    assert.match(css, /body\.admin-body:has\(#admin-shell.hidden\) \{ overflow-y: auto/);
    assert.match(css, /\.admin-console:not\(\.hidden\)[\s\S]*?grid-template-rows: auto auto minmax\(0, 1fr\)/);
    assert.match(css, /height: 100dvh/);
    assert.match(css, /#admin-sidebar \.sidebar-text \{ display: inline !important/);
    assert.match(css, /\.admin-sidebar-links \{ display: flex; flex: 0 0 auto/);
    assert.match(css, /#studio-list-tabs, #studio-editor-tabs \{ display: flex; max-width: 100%; overflow-x: auto/);
    assert.match(css, /grid-row: 3;[\s\S]*?min-width: 0/);
    assert.match(css, /#studio-toolbar \{ max-height: 30dvh; overflow-y: auto/);
    assert.match(css, /#admin-sidebar \.admin-sidebar-link \{ color: #cbd5e1/);
});
