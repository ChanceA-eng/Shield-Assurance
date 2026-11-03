const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "..");

function node() {
    const classes = new Set();
    return {
        children: [], options: [], attributes: {}, listeners: {}, value: "", textContent: "",
        classList: {
            add: value => classes.add(value), remove: value => classes.delete(value),
            toggle(value, force) { const add = force ?? !classes.has(value); if (add) classes.add(value); else classes.delete(value); return add; }
        },
        append(...nodes) { this.children.push(...nodes); }, appendChild(child) { this.children.push(child); },
        replaceChildren(...nodes) { this.children = nodes; }, add(option) { this.options.push(option); },
        setAttribute(name, value) { this.attributes[name] = value; }, getAttribute(name) { return this.attributes[name]; },
        addEventListener(name, fn) { this.listeners[name] = fn; }, focus() {}
    };
}
async function loadResources(search = "") {
    const html = fs.readFileSync(path.join(root, "resources/index.html"), "utf8");
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
    const elements = new Map();
    const get = id => { if (!elements.has(id)) elements.set(id, node()); return elements.get(id); };
    const chips = ["all", "article", "tool", "guide", "partner"].map(value => {
        const chip = node(); chip.setAttribute("data-filter", value); return chip;
    });
    const articles = [
        { title: "Homeowners Insurance", slug: "homeowners-insurance", excerpt: "Protect a Tucson home", category: "Home Insurance", related_service_url: "/services/#homeowners-insurance" },
        { title: "Auto Insurance", slug: "auto-insurance", excerpt: "Arizona drivers", category: "Auto Insurance", related_service_url: "/services/#auto-insurance" }
    ];
    const location = { search, origin: "https://www.shield-assurance.com", replace(value) { this.redirect = value; } };
    const window = {
        location, history: { replaceState(a, b, value) { location.url = value; } },
        ShieldBackend: {
            isConfigured: true,
            listPublishedArticles: async () => ({ articles, total: articles.length }),
            listPublishedResources: async () => [{ type: "tool", title: "Coverage tool", url: "/quote/" }]
        }
    };
    const context = vm.createContext({
        window, document: {
            head: node(), readyState: "complete", getElementById: get, querySelectorAll: () => chips,
            createElement: node, createTextNode: text => ({ textContent: text })
        },
        console, URL, URLSearchParams, Option: function (text, value) { this.value = value; this.text = text; }
    });
    vm.runInContext(scripts.at(-1)[1], context);
    await new Promise(resolve => setImmediate(resolve));
    const cardTitles = () => get("resources-sections").children.flatMap(section => section.children[1].children.map(card => card.children[1].textContent));
    return { get, chips, location, cardTitles };
}

test("Resources is the single browsing hub with all resource types and canonical article cards", async () => {
    const h = await loadResources();
    assert.deepEqual(h.cardTitles(), ["Homeowners Insurance", "Auto Insurance", "Coverage tool"]);
    assert.equal(h.get("resources-sections").children[0].children[1].children[0].href, "/articles/homeowners-insurance/");
    const articleChip = h.chips[1];
    articleChip.listeners.click();
    assert.deepEqual(h.cardTitles(), ["Homeowners Insurance", "Auto Insurance"]);
    assert.equal(h.location.url, "/resources/?type=article");
});

test("legacy service, category, and search filters reach the same Resources browser", async () => {
    const h = await loadResources("?type=article&service=%2Fservices%2F%23homeowners-insurance&q=Tucson&category=Home+Insurance");
    assert.deepEqual(h.cardTitles(), ["Homeowners Insurance"]);
    assert.match(h.get("resource-service-label").textContent, /homeowners insurance/);
    assert.equal(h.chips[1].getAttribute("aria-pressed"), "true");
    h.get("resource-clear-topic").listeners.click();
    assert.deepEqual(h.cardTitles(), ["Homeowners Insurance"]);
    h.get("resource-search").value = "";
    h.get("resource-search").listeners.input();
    assert.deepEqual(h.cardTitles(), ["Homeowners Insurance", "Auto Insurance"]);
    h.get("resource-category").value = "Auto Insurance";
    h.get("resource-category").listeners.change();
    assert.deepEqual(h.cardTitles(), ["Auto Insurance"]);
    assert.match(h.location.url, /category=Auto\+Insurance/);
    h.chips[0].listeners.click();
    assert.equal(h.cardTitles().length, 3);
    assert.equal(h.location.url, "/resources/");
});

test("legacy slug queries keep the individual article destination rather than browsing results", async () => {
    const h = await loadResources("?type=article&slug=homeowners-insurance");
    assert.equal(h.location.redirect, "/articles/homeowners-insurance/");
});

test("only article-list routes redirect; published detail routes stay canonical", async () => {
    const config = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));
    for (const source of ["/articles", "/articles/", "/articles/index.html"]) {
        assert.deepEqual(config.redirects.find(item => item.source === source), { source, destination: "/resources/?type=article", permanent: true });
    }
    assert.ok(config.rewrites.some(item => item.source === "/articles/:slug/"));
    for (const file of ["services.html", "services/index.html"]) {
        const html = fs.readFileSync(path.join(root, file), "utf8");
        assert.equal((html.match(/href="\/resources\/\?type=article&amp;service=/g) || []).length, 11);
    }
    const { renderSitemap } = await import("../lib/article-pages.js");
    const xml = await renderSitemap([{ slug: "homeowners-insurance" }]);
    assert.match(xml, /<loc>https:\/\/www.shield-assurance.com\/resources\/<\/loc>/);
    assert.doesNotMatch(xml, /<loc>https:\/\/www.shield-assurance.com\/articles\/<\/loc>/);
    assert.match(xml, /\/articles\/homeowners-insurance\//);
});
