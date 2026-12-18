const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");

const root = path.join(__dirname, "..");
const home = fs.readFileSync(path.join(root, "index.html"), "utf8");
const services = fs.readFileSync(path.join(root, "services", "index.html"), "utf8");
const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");

test("homepage coverage and FAQ content use card sliders after the quote embed", () => {
    const embed = home.indexOf('id="ezlynx-frame"');
    const coverage = home.indexOf('data-slider-label="coverage options"');
    const faq = home.indexOf('data-slider-label="frequently asked questions"');
    assert.ok(embed > 0);
    assert.ok(coverage > embed);
    assert.ok(faq > embed);
    assert.match(home.slice(coverage, home.indexOf("</section>", coverage)), /data-card-slide/);
    assert.match(home.slice(faq), /data-card-active="true"/);
    assert.doesNotMatch(home.slice(faq, home.indexOf("</section>", faq)), /<details[^>]* open/);
    assert.match(home, /data-faq-group="home-coverage-faq"/);
    assert.match(app, /details\.open = false;/);
    assert.match(app, /trackAnalyticsEvent\("faq_open"/);
});

test("services use two-card slides with detailed copy and exact service links", () => {
    assert.match(services, /data-slider-label="personal insurance services"/);
    assert.match(services, /data-slider-label="business insurance services"/);
    assert.equal((services.match(/class="service-card-pair(?: |")/g) || []).length, 6);
    assert.equal((services.match(/<img class="service-detail-media service-detail-media--/g) || []).length, 11);
    assert.equal((services.match(/ alt="[^"]+" loading="lazy"/g) || []).length, 11);
    assert.equal((services.match(/data-service-article="[^"]+" href="\/resources\/\?type=article&amp;service=%2Fservices%2F%23[^"]+"/g) || []).length, 11);
    assert.match(services, /id="homeowners-insurance"/);
    assert.match(services, /id="commercial-auto-insurance"/);
    assert.match(services, /roof age, deductibles, replacement-cost options/);
    assert.equal((home.match(/class="service-card-media service-card-media--/g) || []).length, 6);
    assert.equal((home.match(/role="img" aria-label=/g) || []).length, 6);
    assert.doesNotMatch(services.slice(services.indexOf('data-faq-group="services-faq"')), /<details[^>]* open/);
    assert.match(services, /data-faq-group="services-faq"/);
});

test("card sliders support manual controls, autoplay pause, keyboard use, and reduced motion", () => {
    assert.match(app, /initializeCardSliders/);
    assert.match(app, /previous\.addEventListener/);
    assert.match(app, /next\.addEventListener/);
    assert.match(app, /pause\.addEventListener/);
    assert.match(app, /event\.key === "ArrowLeft"/);
    assert.match(app, /prefers-reduced-motion: reduce/);
    assert.match(app, /IntersectionObserver/);
    assert.match(css, /\.card-slider\.is-enhanced/);
    assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
});
