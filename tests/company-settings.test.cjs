const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "app.js"), "utf8");
const publicFolders = ["", "about", "services", "claims", "coverage-review-process", "thank-you", "quote",
    "get-a-quote", "schedule", "articles", "resources", "privacy-policy", "terms-of-use",
    "personal-coverage", "business-coverage"];

function listHtmlFiles(folder) {
    return fs.readdirSync(path.join(root, folder), { withFileTypes: true }).flatMap((entry) => {
        const relative = path.join(folder, entry.name);
        if (entry.isDirectory()) return listHtmlFiles(relative);
        return entry.isFile() && entry.name.endsWith(".html") ? [relative] : [];
    });
}

function createSite({ stored = null, blockedStorage = false } = {}) {
    const storage = new Map(stored ? [["shield-site-content", JSON.stringify(stored)]] : []);
    const listeners = new Map();
    const windowListeners = new Map();
    const warnings = [];
    const document = {
        body: { getAttribute() { return null; } },
        addEventListener(name, callback) { listeners.set(name, callback); },
        dispatchEvent(event) { listeners.get(event.type)?.(event); },
        querySelectorAll() { return []; },
        querySelector() { return null; }
    };
    const window = {
        location: { pathname: "/about/", search: "" },
        SHIELD_ANALYTICS_CONFIG: { clarityProjectId: "", posthogApiKey: "" },
        addEventListener(name, callback) { windowListeners.set(name, callback); }
    };
    const context = vm.createContext({
        window, document,
        localStorage: {
            getItem(key) {
                if (blockedStorage) throw new Error("Storage blocked");
                return storage.get(key) || null;
            },
            setItem(key, value) {
                if (blockedStorage) throw new Error("Storage blocked");
                storage.set(key, value);
            }
        },
        console: { warn(...args) { warnings.push(args); } },
        HTMLAnchorElement: class {},
        CustomEvent: class {
            constructor(type, options) { this.type = type; this.detail = options.detail; }
        },
        URL, URLSearchParams
    });
    vm.runInContext(source, context);
    return { context, window, document, storage, windowListeners, warnings, site: window.ShieldSite };
}

test("new visitors receive confirmed company fallbacks", () => {
    const { site } = createSite();
    const company = site.loadSiteContent().company;
    assert.equal(company.officePhone, "520.783.6332");
    assert.equal(company.officePhoneLink, "+15207836332");
    assert.equal(company.supportEmail, "support@shield-assurance.com");
    assert.equal(company.azLicense, "3004255957");
    assert.equal((company.mailingAddress.match(/mailing only/g) || []).length, 1);
});

test("phone links derive from the editable phone instead of stale stored links", () => {
    const { site } = createSite();
    const saved = site.saveSiteContent({
        company: { officePhone: "(602) 234-6789", officePhoneLink: "+10000000000" }
    });
    assert.equal(saved.company.officePhoneLink, "+16022346789");
});

test("published settings replace stale browser settings", async () => {
    const { context, window, site } = createSite({
        stored: { company: { officePhone: "(602) 234-6789" } }
    });
    window.ShieldBackend = {
        isConfigured: true,
        async getSiteContent() {
            return { company: { officePhone: "520.783.6332", supportEmail: "support@shield-assurance.com" } };
        }
    };
    await vm.runInContext("syncSiteContentFromBackend()", context);
    assert.equal(site.loadSiteContent().company.officePhoneLink, "+15207836332");
    assert.equal(site.loadSiteContent().company.supportEmail, "support@shield-assurance.com");
});

test("published content still renders if browser storage is blocked", async () => {
    const { context, window, site, warnings } = createSite({ blockedStorage: true });
    window.ShieldBackend = {
        isConfigured: true,
        async getSiteContent() { return { company: { officePhone: "602.234.6789" } }; }
    };
    await vm.runInContext("syncSiteContentFromBackend()", context);
    assert.equal(site.loadSiteContent().company.officePhoneLink, "+16022346789");
    assert.match(warnings[0][0], /Could not cache site content/);
});

test("failed backend sync logs the failure and retains valid local content", async () => {
    const { context, window, site, warnings } = createSite();
    window.ShieldBackend = {
        isConfigured: true,
        async getSiteContent() { throw new Error("Network unavailable"); }
    };
    await vm.runInContext("syncSiteContentFromBackend()", context);
    assert.equal(site.loadSiteContent().company.officePhoneLink, "+15207836332");
    assert.match(warnings[0][0], /Could not sync site content/);
});

test("clearing a social link hides it instead of restoring its fallback", () => {
    const { context } = createSite();
    assert.equal(vm.runInContext('normalizeSocialUrl("facebook", "#", "https://www.facebook.com/example")', context), "#");
});

test("page copy cannot replace company fields or containers containing them", () => {
    for (const protectedChild of [false, true]) {
        const { context, document } = createSite();
        const target = {
            textContent: "Published company content",
            closest() { return protectedChild ? null : this; },
            querySelector() { return protectedChild ? {} : null; }
        };
        document.querySelector = () => target;
        vm.runInContext('applyPageTextOverride(document, "#contact", "Old contact details")', context);
        assert.equal(target.textContent, "Published company content");
    }
});

test("ordinary page copy remains editable", () => {
    const { context, document } = createSite();
    const target = {
        textContent: "Original heading",
        closest() { return null; },
        querySelector() { return null; }
    };
    document.querySelector = () => target;
    vm.runInContext('applyPageTextOverride(document, "h1", "Updated heading")', context);
    assert.equal(target.textContent, "Updated heading");
});

test("analytics stays disabled until consent is accepted", async () => {
    const { context, window, storage } = createSite();
    assert.equal(window.__shieldAnalyticsConsent, false);
    vm.runInContext('trackAnalyticsEvent("page_view", "/")', context);
    await vm.runInContext("initializeThirdPartyAnalytics()", context);
    await vm.runInContext("initializeIpGeoAnalytics()", context);
    assert.equal(storage.has("shield-site-analytics"), false);
    assert.equal(window.__shieldAnalyticsInitialized, undefined);
    assert.equal(window.__shieldThirdPartyInitialized, undefined);
});

test("accepting consent initializes first-party analytics once", () => {
    const { context, window, storage } = createSite();
    vm.runInContext('applyCookieConsent("accepted")', context);
    assert.equal(window.__shieldAnalyticsConsent, true);
    assert.equal(window.__shieldAnalyticsInitialized, true);
    const analytics = JSON.parse(storage.get("shield-site-analytics"));
    assert.equal(analytics.pageViewsByPath["/about/"], 1);
});

test("cross-tab saves invalidate cached company content", () => {
    const { site, storage, windowListeners } = createSite();
    site.saveSiteContent({ company: { officePhone: "602.234.6789" } });
    storage.set("shield-site-content", JSON.stringify({ company: { officePhone: "520.783.6332" } }));
    windowListeners.get("storage")({ key: "shield-site-content" });
    assert.equal(site.loadSiteContent().company.officePhoneLink, "+15207836332");
});

test("agency structured data follows shared settings, including graph entities", () => {
    const { site, document } = createSite();
    const script = {
        textContent: JSON.stringify({
            "@graph": [
                { "@type": "LocalBusiness", name: "Shield Assurance LLC", telephone: "+10000000000" },
                { "@type": "InsuranceAgency", name: "Shield Assurance LLC" },
                { "@type": "InsuranceAgency", name: "Another agency", telephone: "+10000000000" }
            ]
        })
    };
    document.querySelectorAll = (selector) => selector === 'script[type="application/ld+json"]' ? [script] : [];
    site.saveSiteContent({
        company: { officePhone: "602.234.6789", supportEmail: "agency@example.com", facebookUrl: "#" }
    });
    const entities = JSON.parse(script.textContent)["@graph"];
    for (const entity of entities.slice(0, 2)) {
        assert.equal(entity.telephone, "+16022346789");
        assert.equal(entity.email, "agency@example.com");
        assert.ok(!entity.sameAs.some((url) => url.includes("facebook")));
    }
    assert.equal(entities[2].telephone, "+10000000000");
});

test("all public HTML uses shared settings without competing company loaders", () => {
    const obsolete = /261[ .-]?1618|2611618|555[ .-]?0199|5550199|shieldassurancellc|support@shieldassurance\.com|22224906|__shieldCompanySyncInit/;
    let files = 0;
    for (const folder of publicFolders) {
        for (const name of fs.readdirSync(path.join(root, folder)).filter((entry) => entry.endsWith(".html"))) {
            const relative = path.join(folder, name);
            const html = fs.readFileSync(path.join(root, relative), "utf8");
            assert.doesNotMatch(html, obsolete, relative);
            if (/data-site-phone-link/.test(html)) {
                assert.match(html, /app\.js\?v=20261029-visual1/, relative);
                assert.match(html, /backend\.js/, relative);
            }
            files += 1;
        }
    }
    assert.ok(files >= 20);
});

test("public and admin inline scripts and structured data retain valid syntax", () => {
    for (const folder of [...publicFolders, "admin"]) {
        for (const name of fs.readdirSync(path.join(root, folder)).filter((entry) => entry.endsWith(".html"))) {
            const relative = path.join(folder, name);
            const html = fs.readFileSync(path.join(root, relative), "utf8");
            for (const [, attributes, content] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
                if (attributes.includes("application/ld+json")) {
                    assert.doesNotThrow(() => JSON.parse(content), relative);
                } else if (!/\bsrc\s*=/.test(attributes) && content.trim()) {
                    assert.doesNotThrow(() => new vm.Script(content), relative);
                }
            }
        }
    }
});

test("homepage defers third-party analytics and geolocation until consent", () => {
    const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
    assert.doesNotMatch(html, /clarity\.ms\/tag|us\.i\.posthog\.com\/static\/array\.js|ipapi\.co\/json/);
    const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
    assert.match(app, /const initializeAnalyticsSuite = \(\) => \{[\s\S]*?if \(!window\.__shieldAnalyticsConsent/);
    assert.match(app, /const initializeClarityAnalytics = \(\) => \{[\s\S]*?if \(!window\.__shieldAnalyticsConsent/);
});

test("article publishing preserves author metadata and schema migration retains sources", () => {
    const schema = fs.readFileSync(path.join(root, "supabase-schema.sql"), "utf8");
    assert.match(schema, /content_html = d\.content_html, author_name = d\.author_name, author_credentials = d\.author_credentials/);
    assert.match(schema, /d\.content_html, d\.author_name, d\.author_credentials,/);
    assert.match(schema, /where d\.article_id = public\.articles\.id/);
    assert.doesNotMatch(schema, /delete from public\.articles where status in \('draft', 'review'\)/i);
});

test("claims guidance avoids delayed notice and invented hotline placeholders", () => {
    for (const relative of ["claims.html", path.join("claims", "index.html")]) {
        const html = fs.readFileSync(path.join(root, relative), "utf8");
        assert.match(html, /do not delay required notice/);
        assert.doesNotMatch(html, /call us first|1-800-000-0000/);
        assert.doesNotMatch(html, /id="carrier-phone"[^>]*data-site-phone-link/);
    }
});

test("carrier selector does not promise direct billing or claims portals", () => {
    for (const relative of ["claims.html", path.join("claims", "index.html")]) {
        const html = fs.readFileSync(path.join(root, relative), "utf8");
        assert.match(html, /Billing and claim tools are managed by each carrier/);
        assert.match(html, /id="carrier-pay-link" target="_blank"/);
        assert.doesNotMatch(html, /id="carrier-pay-link" href="#"/);
        assert.doesNotMatch(html, /Access Online Bill Pay|Claims hotline/);
        assert.match(html, /payLink\.textContent = "Visit " \+ selected\.name \+ " website"/);
    }
});

test("conversion copy sells a concrete business review without promising carrier outcomes", () => {
    const home = fs.readFileSync(path.join(root, "index.html"), "utf8");
    assert.match(home, /Insurance that keeps up with your life and your business/);
    assert.match(home, /Start a Personal Quote/);
    assert.match(home, /href="\/services\/"[^>]*>Explore Services<\/a>/);
    assert.doesNotMatch(home, /Request a Business Review|Explore personal and business coverage/);
    assert.match(home, /class="reveal rounded-3xl border border-slate-200 glass home-hero-card p-7 shadow-xl insurance-card"/);
    assert.match(home, /What Your Coverage Review Includes/);
    assert.match(home, /Find the gaps before they cost you/);
    assert.match(home, /Compare individual and bundled options/);
    assert.doesNotMatch(home, /Coverage, made clearer|home-snapshot-steps|Coverage details to review|Trade-offs to compare|A practical next step/);
    assert.doesNotMatch(home, /93%|Claims Response SLA|Maximum Asset Shield|thoroughly protect/);
    assert.doesNotMatch(home, /93%|Claims Response SLA|bundled seamlessly|maximize your multi-policy discounts|fully protected/);

    for (const relative of ["services.html", path.join("services", "index.html")]) {
        const html = fs.readFileSync(path.join(root, relative), "utf8");
        if (relative === path.join("services", "index.html")) {
            assert.match(html, /Insurance that keeps up with your life and your business/);
            assert.match(html, /href="\/get-a-quote\/"[^>]*>Get a Quote<\/a>/);
            assert.doesNotMatch(html, />Request a Business Review<\/a>/);
            assert.doesNotMatch(html, /Explore Personal Coverage/);
            assert.doesNotMatch(html, /Insurance for Arizona Contractors/);
            assert.match(html, /Bundling may simplify policy management/);
            assert.match(html, /Acting early can help avoid preventable contract delays/);
            assert.match(html, /We focus on usable protection and competitive options/);
        }
        assert.match(html, /href="\/quote\/\?line=business"[^>]*>Fill out our guided form<\/a>/);
        assert.match(html, /href="\/get-a-quote\/"[^>]*>Start a Business Review<\/a>/);
        assert.doesNotMatch(html, /Request a Contractor Insurance Review|Insurance for Arizona Contractors/);
        assert.doesNotMatch(html, />Request a Business Coverage Review<\/a>/);
    }
});

test("EZLynx keeps the subtle guided alternative directly above its embed", () => {
    const html = fs.readFileSync(path.join(root, "get-a-quote", "index.html"), "utf8");
    assert.match(html, /Prefer a guided walkthrough\? <a href="\/quote\/"[^>]*>Fill out our guided form<\/a>/);
    assert.ok(html.indexOf("Prefer a guided walkthrough?") < html.indexOf('id="insurance-quote-frame"'));
    assert.match(html, /src="https:\/\/www\.agentinsure\.com\/compare\/auto-insurance-home-insurance\/shieldassurance\/quote\.aspx"/);
});

test("shared page surfaces match the production dark-glass treatment", () => {
    const styles = fs.readFileSync(path.join(root, "styles.css"), "utf8");
    assert.match(styles, /\.glass\s*\{[^}]*backdrop-filter:\s*blur\(14px\)/s);
    assert.match(styles, /body\.site-modern > main > section,[\s\S]*?background: transparent !important/);
    assert.match(styles, /body\.site-modern main :is\(article,[\s\S]*?background: rgba\(7, 20, 35, 0\.76\) !important;[\s\S]*?backdrop-filter: none !important/s);
    assert.match(styles, /body\.site-modern #site-header\s*\{[^}]*background-color: rgba\(11, 19, 35, 0\.78\) !important/s);
});

test("the agency license stays editable in admin and syncs to published articles", () => {
    const adminHtml = fs.readFileSync(path.join(root, "admin", "index.html"), "utf8");
    const adminJs = fs.readFileSync(path.join(root, "admin", "admin.js"), "utf8");
    const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
    assert.match(adminHtml, /id="az-license" name="azLicense"/);
    assert.match(adminJs, /companyForm\.azLicense\.value\.trim\(\)/);
    assert.match(app, /applyText\("\[data-site-az-license\]", company\.azLicense\)/);

    assert.match(fs.readFileSync(path.join(root, "articles/index.html"), "utf8"), /data-site-az-license/);
});

test("service cards keep Learn more links with service-library fallback and no retired guides", () => {
    const servicePages = [
        fs.readFileSync(path.join(root, "services", "index.html"), "utf8"),
        fs.readFileSync(path.join(root, "services.html"), "utf8")
    ];
    const links = Array.from(servicePages[0].matchAll(/data-service-article="([^"]+)"/g), ([, id]) => id);
    assert.equal(links.length, 11);
    assert.equal(new Set(links).size, links.length);
    for (const page of servicePages) {
        assert.equal(Array.from(page.matchAll(/data-service-article="[^"]+" href="\/resources\/\?type=article&amp;service=/g)).length, 11);
        assert.doesNotMatch(page, /data-service-article="[^"]+" hidden/);
        assert.doesNotMatch(page, /href="\/guides\//);
        assert.match(page, /articles\/service-links.js/);
        for (const id of links) assert.ok(page.includes(`id="${id}"`));
    }
    const sitemap = fs.readFileSync(path.join(root, "sitemap.xml"), "utf8");

    assert.doesNotMatch(sitemap, /\/guides\//);
});

test("original subtle admin links remain beside the copyright without a replacement button", () => {
    const source = fs.readFileSync(path.join(root, "app.js"), "utf8");
    assert.doesNotMatch(source, /adminChip|Open admin/);
    for (const file of ["index.html", "about.html", "about/index.html", "claims.html", "claims/index.html", "services.html", "services/index.html", "coverage-review-process.html", "coverage-review-process/index.html"]) {
        const html = fs.readFileSync(path.join(root, file), "utf8");
        assert.match(html, /All rights reserved\. <a href="\/admin\/" rel="nofollow" aria-label="Admin login" class="ml-2 text-xs text-slate-400 hover:text-slate-300">admin<\/a>/, file);
    }
});

test("contact route is permanently redirected and quote links keep terms pages", () => {
    const config = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));
    assert.ok(config.redirects.some((redirect) => redirect.source === "/services.html" && redirect.destination === "/services/" && redirect.permanent));
    assert.ok(config.redirects.some((redirect) => redirect.source === "/contact" && redirect.destination === "/quote/" && redirect.permanent));
    assert.ok(config.redirects.some((redirect) => redirect.source === "/contact/" && redirect.destination === "/quote/" && redirect.permanent));
    assert.equal(config.routes, undefined);
    assert.ok(config.rewrites.some((rewrite) => rewrite.source === "/articles/:slug" && rewrite.destination === "/api/article?slug=:slug"));
    assert.ok(config.rewrites.some((rewrite) => rewrite.source === "/articles/:slug/" && rewrite.destination === "/api/article?slug=:slug"));
    const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
    assert.match(app, /\/privacy-policy\//);
    assert.match(app, /\/terms-of-use\//);
    for (const relative of ["get-a-quote/index.html", "quote/index.html"]) {
        const html = fs.readFileSync(path.join(root, relative), "utf8");
        assert.match(html, /app\.js/);
    }
});
