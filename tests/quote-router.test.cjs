const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { test } = require("node:test");

function router(line = "choose") {
    function element(tag) {
        return { tag, children: [], attributes: {}, appendChild(child) { this.children.push(child); },
            setAttribute(key, value) { this.attributes[key] = value; },
            addEventListener(event, callback) { this[event] = callback; } };
    }
    const form = element("form"), calls = [];
    vm.runInNewContext(fs.readFileSync(require.resolve("../quote/router.js"), "utf8"), {
        URL, URLSearchParams,
        document: { documentElement: { classList: { add() {}, remove() {} } },
            getElementById: () => form, createElement: element },
        window: { location: { search: "?line=" + line, href: "https://example.com/quote/?line=" + line },
            history: { replaceState() {} },
            lucide: { createIcons() { calls.push(["icons"]); } },
            ShieldBusinessReview: { start() { calls.push(["business"]); } },
            ShieldPersonalReview: { start(coverage) { calls.push(["personal", coverage]); } } }
    });
    return { form, calls };
}

test("opening selector has exactly two icon choices with supporting notes and correct routes", () => {
    const { form, calls } = router();
    assert.equal(form.children[0].textContent, "What would you like to protect?");
    const buttons = form.children[1].children;
    assert.equal(buttons.length, 2);
    for (const [index, label, note, icon] of [
        [0, "My business", "Coverage for your business and its operations", "briefcase-business"],
        [1, "Personal", "Home, auto, or bundle", "house"]
    ]) {
        assert.equal(buttons[index].children[0].attributes["data-lucide"], icon);
        assert.equal(buttons[index].children[0].attributes["aria-hidden"], "true");
        assert.equal(buttons[index].children[1].children[0].textContent, label);
        assert.equal(buttons[index].children[1].children[1].textContent, note);
    }
    assert.deepEqual(calls, [["icons"]]);
    buttons[0].click();
    buttons[1].click();
    assert.deepEqual(calls.slice(1), [["business"], ["personal", ""]]);
    assert.equal(form.children[2].href, "/get-a-quote/");
});

test("direct business, home, auto and combined entry links remain intact", () => {
    for (const line of ["business", "home", "auto", "both", "personal"]) {
        const { calls } = router(line);
        assert.deepEqual(calls, line === "business" ? [["business"]] : [["personal", line === "personal" ? "" : line]]);
    }
});
