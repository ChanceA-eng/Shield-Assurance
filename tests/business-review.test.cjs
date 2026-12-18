const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");
const review = require("../quote/business-review.js");
const personalReview = require("../quote/personal-review.js");

const id = "a38297d0-7c70-4af0-9caa-bd09a5c6d753";
function answers(reason = "new", method = "email") {
    return {
        reason, industry: "contractor", activity: "Electrical installation",
        zip: "85719", outsideArizona: "no", employees: "no", vehicles: "yes",
        subcontractors: "unsure", equipment: "yes", timing: "unsure", insured: "unsure",
        nameStatus: "deciding", businessName: "Example Business", fullName: "Test Person",
        contactMethod: method, email: "test@example.com",
        phone: "5207836332", changes: "Adding a new service", note: "Please discuss equipment."
    };
}

test("all five reasons keep contact near the end and accept uncertain timing", () => {
    for (const reason of ["new", "renewal", "contract", "change", "unsure"]) {
        const a = review.clean(answers(reason));
        const steps = review.steps(a);
        assert.deepEqual(steps.map(s => s.id), ["reason", "activity", "location", "operations", "timing", "insurance", "name", "contact", "review"]);
        assert.ok(steps.slice(0, -1).every(s => review.complete(s, a)), reason);
        assert.equal(review.progress(a, 8), 100);
        for (let index = 0; index < 8; index++) assert.ok(review.progress(a, index) < 100);
        assert.equal(steps.slice(0, 7).flatMap(s => s.fields).some(f => ["fullName", "email", "phone"].includes(f.key)), false);
    }
});

test("branch cleanup removes irrelevant answers and preserves optional notes", () => {
    const a = answers();
    Object.assign(a, { employeeCount: "6-20", premises: "yes", requirements: "Old contract", date: "2026-12-01", otherStates: "Nevada" });
    let clean = review.clean(a);
    for (const field of ["employeeCount", "premises", "requirements", "date", "otherStates", "businessName"]) assert.equal(clean[field], undefined);
    assert.equal(clean.note, a.note);
    clean = review.clean({ ...a, industry: "retail", employees: "yes", outsideArizona: "yes", contactMethod: "phone", phone: "5207836332" });
    assert.equal(clean.subcontractors, undefined);
    assert.equal(clean.equipment, undefined);
    assert.equal(clean.email, a.email);
    assert.equal(clean.employeeCount, "6-20");
    assert.equal(clean.otherStates, "Nevada");
});

test("progress counts valid answers, not filled invalid strings", () => {
    assert.equal(review.progress({}, false), 0);
    const a = answers();
    const complete = review.progress(a, 8);
    for (const [key, bad] of [["zip", "X85719X"], ["email", "not-an-email"], ["industry", "invalid"], ["reason", "invalid"]]) {
        assert.ok(review.progress({ ...a, [key]: bad }, 8) < complete, key);
    }
    assert.equal(review.valid({ key: "zip" }, "85719extra"), false);
    assert.equal(review.valid({ key: "zip" }, "x86001"), false);
    assert.equal(review.valid({ key: "zip" }, "86001"), true);
    assert.equal(review.valid({ type: "date" }, "2026-02-30"), false);
    assert.equal(review.valid({ type: "date" }, "2026-02-28"), true);
    assert.equal(review.valid({ type: "tel" }, "aaaaaaaaaa"), false);
    assert.equal(review.valid({ type: "tel" }, "+1 (520) 783-6332"), true);
});

test("each business answer advances weighted progress, reaching 60 early and slowing after 80", () => {
    for (const reason of ["new", "renewal", "contract", "change", "unsure"]) {
        for (const industry of ["contractor", "professional", "retail", "other"]) {
            const a = {};
            const values = {
                ...answers(reason), industry, outsideArizona: "yes", otherStates: "Nevada",
                employees: "yes", employeeCount: "1-5", premises: "yes",
                timing: "date", date: "2026-12-01", requirements: "Certificate requested",
                insured: "yes", policyDetails: "Existing policy", nameStatus: "chosen"
            };
            for (let index = 0; index < 8; index++) {
                for (let j = 0; j < review.steps(a)[index].fields.length; j++) {
                    const f = review.steps(a)[index].fields[j];
                    const before = review.progress(a, index);
                    a[f.key] = values[f.key];
                    const after = review.progress(a, index);
                    assert.ok(after > before, `${reason}/${industry}/${f.key}: ${before} -> ${after}`);
                    assert.ok(after < 100);
                    assert.ok(review.encouragement(a, f.key), f.key);
                    if (before >= 80) assert.ok(after - before <= 5, f.key);
                }
                if (index === 1) assert.equal(review.progress(a, 2), 60);
                if (index === 3) assert.equal(review.progress(a, 4), 80);
            }
            assert.equal(review.progress(a, 8), 100);
        }
    }
});

test("optional unanswered questions earn progress only after being skipped", () => {
    const a = { reason: "unsure", industry: "contractor" };
    assert.equal(review.progress({}, 0), 0);
    assert.ok(review.progress(a, 1) < 60);
    assert.equal(review.progress(a, 2), 60);
    assert.equal(review.progress({ ...a, zip: "bad" }, 2), 60);
    const full = review.clean(answers("renewal"));
    assert.equal(review.progress(full, 7), 99);
    assert.equal(review.progress(full, 8), 100);
    assert.ok(review.progress({ ...full, email: "" }, 8) < 100);
});

test("preferred-method payload and brief include only current business answers", () => {
    for (const method of ["email", "phone"]) {
        const a = answers("new", method);
        const data = review.payload(a, id, "/quote/");
        assert.equal(data.submission_id, id);
        assert.equal(data.intake_route, "business-review-v1");
        assert.equal(data.metadata.preferredContactMethod, method);
        assert.equal(data.metadata.zip, a.zip);
        assert.equal(data.metadata.businessName, "Still deciding");
        assert.equal(data.email, a.email);
        assert.equal(data.phone, a.phone);
        assert.match(data.risk_details, /Still deciding/);
        assert.match(data.risk_details, /Additional note: Please discuss equipment/);
        assert.equal(data.risk_details.split("Additional note:").length - 1, 1);
        assert.doesNotMatch(data.risk_details, /Example Business/);
        assert.equal(data.lead_context.businessReview.note, a.note);
    }
});

class Element {
    constructor(tag, document) {
        this.tagName = tag; this.document = document; this.children = []; this.listeners = {};
        this.attributes = {}; this.dataset = {}; this.style = {}; this.value = ""; this.textContent = "";
        const classes = new Set();
        this.classList = {
            add: v => classes.add(v), remove: v => classes.delete(v), contains: v => classes.has(v),
            toggle(v, force) { if (force) classes.add(v); else classes.delete(v); }
        };
        Object.defineProperty(this, "className", { get: () => [...classes].join(" "), set: v => { classes.clear(); v.split(/\s+/).filter(Boolean).forEach(c => classes.add(c)); } });
    }
    setAttribute(k, v) { this.attributes[k] = v; }
    appendChild(child) { this.children.push(child); child.parentNode = this; return child; }
    insertAdjacentElement(_, child) { this.parentNode.appendChild(child); }
    replaceChildren() { this.children = []; }
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
    async emit(type) { for (const fn of this.listeners[type] || []) await fn({ preventDefault() {} }); }
    focus() { this.document.focused = this; }
    querySelectorAll(selector) {
        const matches = [];
        for (const child of this.children) {
            if (selector === "[type=submit]" ? child.type === "submit"
                : selector.startsWith(".") ? child.classList.contains(selector.slice(1))
                : selector.split(", ").includes(child.tagName)) matches.push(child);
            matches.push(...child.querySelectorAll(selector));
        }
        return matches;
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0]; }
}
function browser({ blocked = false, saved, fetch, personal = false, coverage = "", legacy } = {}) {
    const document = {
        createElement: tag => new Element(tag, document),
        getElementById(id) {
            function find(el) { if (el.id === id) return el; for (const child of el.children) { const found = find(child); if (found) return found; } return null; }
            return find(document.root);
        }
    };
    document.root = new Element("div", document);
    const original = document.createElement("form");
    original.id = "quote-intake-form"; original.className = "quote-guide-shell";
    document.root.appendChild(original);
    const stored = new Map(saved ? [[personal ? "shield_personal_review_v1" : "shield_business_review_v1", JSON.stringify(saved)]] : []);
    if (legacy) stored.set("shield_quote_draft", JSON.stringify(legacy));
    const events = [], warnings = [], timers = [], windowEvents = {};
    const context = vm.createContext({
        document, window: {
            location: { hostname: "localhost", reload() { this.reloaded = true; } }, confirm: () => true,
            addEventListener(name, callback) { windowEvents[name] = callback; },
            ShieldSite: { trackAnalyticsEvent(...args) { events.push(args); } }
        },
        localStorage: {
            getItem(k) { if (blocked) throw Error("blocked"); return stored.get(k) ?? null; },
            setItem(k, v) { if (blocked) throw Error("blocked"); stored.set(k, v); },
            removeItem(k) { stored.delete(k); }
        },
        crypto: { randomUUID: () => id },
        setTimeout(callback, ms) { const timer = { callback, ms }; timers.push(timer); return timer; },
        clearTimeout(timer) { if (timer) timer.cancelled = true; }, AbortController,
        console: { warn(...args) { warnings.push(args); }, error(...args) { warnings.push(args); } },
        fetch: fetch || (() => { throw Error("Unexpected network request"); })
    });
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../quote/business-review.js"), "utf8"), context);
    if (personal) {
        vm.runInContext(fs.readFileSync(path.join(__dirname, "../quote/personal-review.js"), "utf8"), context);
        context.window.ShieldPersonalReview.start(coverage);
    } else context.window.ShieldBusinessReview.start();
    return { document, stored, events, warnings, timers, windowEvents, location: context.window.location, form: document.getElementById("business-review-form") };
}

test("controller restores summary safely and retains note, edits and progress", async () => {
    const a = answers();
    a.fullName = "<img src=x onerror=alert(1)>";
    const b = browser({ saved: { ts: Date.now(), answers: a, index: 8, submissionId: id } });
    assert.equal(b.form.classList.contains("hidden"), false);
    assert.equal(b.form.querySelectorAll("img").length, 0);
    assert.equal(b.document.getElementById("business-review-note").value, a.note);
    assert.equal(b.form.querySelectorAll("button").filter(el => el.textContent === "Edit").length, 8);
    const progressBar = b.form.querySelectorAll("div").find(el => el.attributes.role === "progressbar");
    assert.equal(progressBar.attributes["aria-valuenow"], "100");
    assert.equal(progressBar.children[0].style.width, "100%");
    const note = b.document.getElementById("business-review-note");
    note.value = "Updated optional note";
    await note.emit("input");
    assert.equal(JSON.parse(b.stored.get("shield_business_review_v1")).answers.note, note.value);
});

test("blocked draft storage is explicitly reported and never claims saved", () => {
    const b = browser({ blocked: true });
    assert.match(b.document.getElementById("business-draft-status").textContent, /couldn't save/);
    assert.ok(b.warnings.length);
});

test("compact review omits milestones and dismisses the stage-two and welcome banners after 2.5 seconds", async () => {
    const b = browser({ saved: { ts: Date.now(), answers: { reason: "unsure" }, index: 0, submissionId: id } });
    assert.equal(b.form.querySelectorAll("div").some(el => el.classList.contains("quote-milestone")), false);
    const resume = b.form.querySelectorAll("p").find(el => el.classList.contains("quote-resume-banner"));
    b.timers.find(t => t.ms === 2500).callback();
    assert.equal(resume.hidden, true);
    await b.form.querySelector(".intake-primary-btn").emit("click");
    b.timers.filter(t => t.ms === 2500).at(-1).callback();
    assert.equal(b.form.querySelectorAll("div").find(el => el.classList.contains("express-quote-banner")).hidden, true);
});

test("start over removes answers and clearing site data cannot recreate a draft on unload", async () => {
    const b = browser({ saved: { ts: Date.now(), answers: answers(), index: 7, submissionId: id } });
    await b.form.querySelectorAll("button").find(el => el.textContent === "Start over").emit("click");
    assert.equal(b.document.getElementById("review-reason").value, "");
    assert.equal(Object.keys(JSON.parse(b.stored.get("shield_business_review_v1")).answers).length, 0);
    b.stored.clear();
    b.windowEvents.storage({ key: null, newValue: null });
    b.windowEvents.beforeunload();
    assert.equal(b.location.reloaded, true);
    assert.equal(b.stored.size, 0);
    const fresh = browser();
    assert.equal(fresh.document.getElementById("review-reason").value, "");
    const sameTab = browser({ saved: { ts: Date.now(), answers: answers(), index: 7, submissionId: id } });
    sameTab.stored.clear();
    sameTab.windowEvents.beforeunload();
    assert.equal(sameTab.stored.size, 0, "unload must not recreate site data cleared in the same tab");
    assert.equal(sameTab.location.reloaded, true);
});

test("customer-facing copy is simple and the opening does not repeat legal disclaimers", () => {
    const b = browser();
    assert.equal(b.document.getElementById("business-draft-status").textContent, "Your answers are being saved. You can come back later to finish.");
    const source = fs.readFileSync(path.join(__dirname, "../quote/business-review.js"), "utf8");
    assert.doesNotMatch(source, /Draft stored in this browser|This is not an instant quote and does not bind coverage|draft was restored from this browser|Contact information comes near the end/);
});

test("reason selections immediately receive distinct encouragement, including exploring options", async () => {
    const messages = new Set();
    for (const reason of ["new", "renewal", "contract", "change", "unsure"]) {
        const b = browser();
        const input = b.document.getElementById("review-reason");
        input.value = reason;
        await input.emit("input");
        await input.emit("change");
        const message = b.form.querySelectorAll("p").find(el => el.classList.contains("quote-progress-microcopy"));
        assert.equal(message.textContent, review.encouragement({ reason }, "reason"));
        messages.add(message.textContent);
        if (reason === "unsure") assert.match(message.textContent, /Great!.*explore what may work/);
        assert.equal(message.attributes["aria-live"], "polite");
        const progressBar = b.form.querySelectorAll("div").find(el => el.attributes.role === "progressbar");
        assert.equal(progressBar.attributes["aria-valuenow"], "25");
    }
    assert.equal(messages.size, 5);
});

test("continue flags every invalid field and clears errors as answers are corrected", async () => {
    const b = browser({ saved: { ts: Date.now(), answers: { reason: "new" }, index: 2, submissionId: id } });
    const zip = b.document.getElementById("review-zip");
    const outside = b.document.getElementById("review-outsideArizona");
    assert.equal(zip.attributes["aria-invalid"], "false");
    await b.form.querySelector(".intake-primary-btn").emit("click");
    assert.equal(zip.attributes["aria-invalid"], "true");
    assert.equal(outside.attributes["aria-invalid"], "true");
    assert.equal(b.document.focused, zip);
    zip.value = "12345";
    await zip.emit("input");
    assert.equal(zip.attributes["aria-invalid"], "true");
    zip.value = "85719";
    await zip.emit("input");
    assert.equal(zip.attributes["aria-invalid"], "false");
    assert.equal(outside.attributes["aria-invalid"], "true");
    outside.value = "yes";
    await outside.emit("input");
    await outside.emit("change");
    assert.equal(b.document.getElementById("review-outsideArizona").attributes["aria-invalid"], "false");
    assert.equal(b.document.getElementById("business-review-error").textContent, "");
    assert.ok(b.document.getElementById("review-otherStates"));
    const html = fs.readFileSync(path.join(__dirname, "../quote/index.html"), "utf8");
    assert.match(html, /\.intake-input\[aria-invalid="true"\][^}]*border-color: #dc2626 !important/s);
});

test("changing the review reason clears old timing and branch-specific answers", async () => {
    const a = { ...answers("contract"), timing: "date", date: "2026-12-01", requirements: "Old requirement" };
    const b = browser({ saved: { ts: Date.now(), answers: a, index: 0, submissionId: id } });
    const reason = b.document.getElementById("review-reason");
    reason.value = "new";
    await reason.emit("input");
    await reason.emit("change");
    const stored = JSON.parse(b.stored.get("shield_business_review_v1")).answers;
    assert.equal(stored.requirements, undefined);
    assert.equal(stored.timing, undefined);
    assert.equal(stored.date, undefined);
    assert.equal(b.document.focused.id, "review-reason");
});

test("business contact screen requires both methods regardless of follow-up preference", () => {
    for (const method of ["email", "phone"]) {
        const b = browser({ saved: { ts: Date.now(), answers: answers("new", method), index: 7, submissionId: id } });
        assert.ok(b.document.getElementById("review-" + method));
        assert.ok(b.document.getElementById("review-" + (method === "email" ? "phone" : "email")));
        assert.equal(b.document.getElementById("review-email").required, true);
        assert.equal(b.document.getElementById("review-phone").required, true);
        const a = answers("new", method);
        for (const missing of ["phone", "email"]) {
            assert.equal(review.complete(review.steps(a)[7], { ...a, [missing]: "" }), false);
            assert.ok(review.progress({ ...a, [missing]: "" }, 8) < 100);
        }
    }
});

test("failed submission keeps draft and retry ID, double submits are blocked, receipt clears draft", async () => {
    let calls = [], finish;
    const b = browser({
        saved: { ts: Date.now(), answers: answers("new", "phone"), index: 8, submissionId: id },
        fetch: async (_, init) => {
            calls.push(JSON.parse(init.body));
            if (calls.length === 1) return { ok: false, async json() { return { error: "Offline" }; } };
            await new Promise(resolve => { finish = resolve; });
            return { ok: true, async json() { return { ok: true, lead: { id: "lead-1" }, confirmationSent: true }; } };
        }
    });
    const consent = b.document.getElementById("business-review-consent");
    consent.checked = true;
    await consent.emit("change");
    await b.form.emit("submit");
    assert.match(b.document.getElementById("business-review-error").textContent, /not confirmed/);
    assert.equal(b.location.href, undefined);
    assert.ok(b.stored.has("shield_business_review_v1"));
    const pending = b.form.emit("submit");
    await b.form.emit("submit");
    assert.equal(calls.length, 2);
    finish();
    await pending;
    assert.equal(calls[0].submission_id, calls[1].submission_id);
    assert.equal(calls[0].metadata.contactConsent.accepted, true);
    assert.equal(calls[0].metadata.contactConsent.version, "2026-10-26");
    assert.equal(b.stored.has("shield_business_review_v1"), false);
    assert.match(b.document.getElementById("business-review-error").textContent, /received/);
    assert.equal(b.location.href, "/thank-you/");
    assert.ok(b.events.every(event => !event.join(" ").includes("Test Person")));
});

test("a saved review redirects regardless of confirmation-email delivery", async () => {
    for (const confirmed of [true, false]) {
        const b = browser({
            saved: { ts: Date.now(), answers: answers(), index: 8, submissionId: id },
            fetch: async () => ({ ok: true, async json() {
                return { ok: true, lead: { id: "lead-1" }, confirmationSent: confirmed, notificationWarning: confirmed ? "" : "Email rejected" };
            } })
        });
        const consent = b.document.getElementById("business-review-consent");
        consent.checked = true;
        await consent.emit("change");
        await b.form.emit("submit");
        assert.equal(b.location.href, "/thank-you/");
        assert.equal(b.stored.has("shield_business_review_v1"), false);
        if (!confirmed) {
            assert.doesNotMatch(b.document.getElementById("business-review-error").textContent, /email|retry/);
            assert.ok(b.warnings.length);
        }
    }
});

test("business consent is unchecked, linked, required and gates both button and submission", async () => {
    let calls = 0;
    const b = browser({
        saved: { ts: Date.now(), answers: answers(), index: 8, submissionId: id },
        fetch: async () => { calls++; return { ok: true, async json() { return { ok: true }; } }; }
    });
    const consent = b.document.getElementById("business-review-consent");
    const submit = b.form.querySelector("[type=submit]");
    assert.equal(submit.textContent, "Submit");
    assert.equal(submit.disabled, true);
    assert.equal(Boolean(consent.checked), false);
    assert.equal(consent.required, true);
    const links = b.form.querySelectorAll("a").map(link => link.href);
    assert.ok(links.includes("/privacy-policy/"));
    assert.ok(links.includes("/terms-of-use/"));
    assert.match(b.document.getElementById("business-coverage-disclosure").textContent, /does not bind, change, or guarantee insurance coverage/);
    await b.form.emit("submit");
    assert.equal(calls, 0);
    assert.equal(consent.attributes["aria-invalid"], "true");
    consent.checked = true;
    await consent.emit("change");
    assert.equal(submit.disabled, false);
    consent.checked = false;
    await consent.emit("change");
    assert.equal(submit.disabled, true);
    consent.checked = true;
    await consent.emit("change");
    await b.form.emit("submit");
    assert.equal(calls, 1);
    assert.equal(b.location.href, undefined, "a response without a persisted lead must not redirect");
    assert.equal(b.stored.has("shield_business_review_v1"), true);
});

function personalAnswers(coverage = "both") {
    return { reason: "unsure", coverage, ownership: "own", vehicleMethod: "manual", year: "2025", make: "Ford", model: "F-150", zip: "85719", address: "123 Example Street", drivers: "2", workUse: "no", timing: "unsure", insured: "unsure", fullName: "Taylor Example", email: "test@example.com", phone: "5207836332", contactMethod: "email" };
}

test("personal summary uses the shared consent, saved-lead redirect and retry protection", async () => {
    let sent;
    const b = browser({ personal: true, saved: { ts: Date.now(), index: 8, answers: personalAnswers(), submissionId: id }, fetch: async (_, init) => { sent = JSON.parse(init.body); return Response.json({ ok: true, lead: { id: "saved" }, notificationWarning: "Email provider unavailable" }); } });
    const submit = b.form.querySelector("[type=submit]");
    const consent = b.document.getElementById("business-review-consent");
    assert.equal(submit.disabled, true);
    await b.form.emit("submit");
    assert.equal(sent, undefined);
    consent.checked = true;
    await consent.emit("change");
    assert.equal(submit.disabled, false);
    await b.form.emit("submit");
    assert.equal(sent.intake_route, "personal-review-v1");
    assert.equal(sent.metadata.contactConsent.accepted, true);
    assert.equal(sent.metadata.personalReview.coverage, "both");
    assert.equal(sent.submission_id, id);
    assert.equal(b.location.href, "/thank-you/");
    assert.equal(b.stored.has("shield_personal_review_v1"), false);
});

test("personal drafts and required fields use the same controller without business draft leakage", async () => {
    const b = browser({ personal: true, coverage: "auto", saved: { ts: Date.now(), answers: personalAnswers("auto"), index: 7, submissionId: id } });
    for (const key of ["email", "phone"]) {
        const field = b.document.getElementById("review-" + key);
        field.value = ""; await field.emit("input");
    }
    await b.form.querySelector(".intake-primary-btn").emit("click");
    assert.equal(b.document.getElementById("review-phone").attributes["aria-invalid"], "true");
    assert.equal(b.document.getElementById("review-email").attributes["aria-invalid"], "true");
    assert.equal(b.stored.has("shield_business_review_v1"), false);
    const data = JSON.parse(b.stored.get("shield_personal_review_v1"));
    assert.equal(data.answers.coverage, "auto");
    assert.equal(data.answers.address, undefined);
});

test("old personal drafts migrate matching answers and keep consent unchecked", () => {
    const b = browser({ personal: true, legacy: { ts: Date.now(), category: "auto", autoMode: "manual", auto: { year: "2025", make: "Ford", model: "F-150" }, route: { email: "test@example.com", phone: "5207836332" }, submissionId: id } });
    assert.equal(b.location.reloaded, undefined);
    const saved = JSON.parse(b.stored.get("shield_personal_review_v1"));
    assert.equal(saved.answers.make, "Ford");
    assert.equal(saved.answers.email, "test@example.com");
    assert.equal(b.stored.has("shield_quote_draft"), false);
});

test("expired and explicit personal drafts cannot leak into business review", () => {
    const b = browser({ saved: { ts: Date.now() - 172800001, answers: answers(), index: 8, submissionId: id } });
    assert.equal(b.document.getElementById("review-reason").value, "");
    const html = fs.readFileSync(path.join(__dirname, "../quote/router.js"), "utf8");
    assert.match(html, /if \(value === "business"\)/);
    assert.match(html, /ShieldPersonalReview\.start/);
    assert.doesNotMatch(html, /Your plan was saved successfully|saveLeadToLocalQueue|sendLeadNotification|confirmation email could not be sent/);
});

test("server requires both business contacts, preserves personal requirements and deduplicates notifications", async () => {
    const handler = (await import("../api/leads/create.js")).default;
    const originalFetch = global.fetch;
    const keys = ["SUPABASE_URL", "SUPABASE_SECRET_KEY", "RESEND_API_KEY", "RESEND_FROM_EMAIL", "CRM_LEAD_WEBHOOK_URL", "CRM_ENDPOINT", "LEAD_ENRICHMENT_WEBHOOK_URL"];
    const env = Object.fromEntries(keys.map(k => [k, process.env[k]]));
    let duplicate = false, inserts = [], mail = [], logs = [];
    for (const k of keys) delete process.env[k];
    process.env.SUPABASE_URL = "https://database.example";
    process.env.SUPABASE_SECRET_KEY = "test-only";
    process.env.RESEND_API_KEY = "test-only";
    process.env.RESEND_FROM_EMAIL = "sender@example.org";
    global.fetch = async (url, init = {}) => {
        assert.ok(init.signal instanceof AbortSignal, "all submission integrations must have a timeout");
        if (String(url).includes("api.resend.com")) {
            mail.push(JSON.parse(init.body));
            return Response.json({ id: "provider-id" });
        }
        if (init.method === "PATCH") return new Response(null, { status: 204 });
        if (String(url).includes("/leads?")) return Response.json([{
            id: "lead-1", submission_id: id, email: "test@example.com",
            metadata: { notification: { internalSent: true, confirmationSent: true } }
        }]);
        const body = JSON.parse(init.body);
        if (String(url).endsWith("/leads")) {
            if (duplicate) return new Response("duplicate", { status: 409 });
            inserts.push(body);
            return Response.json([{ ...body, id: "lead-1" }]);
        }
        if (String(url).endsWith("/operations_log")) { logs.push(body); return Response.json([body]); }
        throw new Error("Unexpected endpoint: " + url);
    };
    async function submit(body, withConsent = true) {
        if (withConsent) body = { ...body, metadata: { ...body.metadata, contactConsent: { accepted: true, version: "2026-10-26" } } };
        const res = { code: 200, setHeader() {}, status(code) { this.code = code; return this; }, json(data) { this.data = data; return this; } };
        await handler({ method: "POST", headers: {}, body }, res);
        return res;
    }
    try {
        for (const method of ["email", "phone"]) {
            const request = review.payload(answers("new", method), id, "/quote/");
            request.metadata.notification = { internalSent: true, confirmationSent: true };
            const result = await submit(request);
            assert.equal(result.code, 200, JSON.stringify(result.data));
            assert.match(inserts.at(-1).risk_details, /\nAdditional note:/);
            assert.equal(inserts.at(-1).metadata.notification, undefined, "clients cannot mark their own emails as sent");
        }
        assert.equal(mail.length, 4, "both preferences send internal and confirmation emails");
        duplicate = true;
        const result = await submit(review.payload(answers(), id, "/quote/"));
        assert.equal(result.data.duplicate, true);
        assert.equal(mail.length, 4);
        duplicate = false;
        const data = review.payload(answers(), id, "/quote/");
        const beforeRejected = mail.length;
        assert.equal((await submit(data, false)).code, 400);
        assert.equal((await submit({ ...data, metadata: { ...data.metadata, contactConsent: { accepted: false, version: "2026-10-26" } } }, false)).code, 400);
        assert.equal(mail.length, beforeRejected);
        const personal = await submit({ ...data, intake_route: "coverage-guide-intake-v3", insurance_line: "auto", metadata: {} });
        assert.equal(personal.code, 200);
        assert.match(inserts.at(-1).risk_details, /\nAdditional note:/);
        assert.equal(mail.length, 6, "personal guided emails are now sent on the server");
        duplicate = true;
        await submit({ ...data, intake_route: "coverage-guide-intake-v3", insurance_line: "auto", metadata: {} });
        assert.equal(mail.length, 6, "personal retry does not send duplicate emails");
        duplicate = false;
        const adaptivePersonal = personalReview.payload(personalAnswers(), id, "/quote/");
        assert.equal((await submit(adaptivePersonal, false)).code, 400);
        assert.equal((await submit({ ...adaptivePersonal, phone: "" })).code, 400);
        assert.equal((await submit({ ...adaptivePersonal, email: "" })).code, 400);
        const adaptiveResult = await submit(adaptivePersonal);
        assert.equal(adaptiveResult.code, 200);
        assert.equal(inserts.at(-1).metadata.personalReview.coverage, "both");
        assert.match(inserts.at(-1).risk_details, /Personal Coverage Review Request\n/);
        assert.match(JSON.stringify(mail.at(-2)), /Home and Auto Coverage Review/);
        assert.equal((await submit({ ...adaptivePersonal, metadata: { ...adaptivePersonal.metadata, coverage: "invalid" } })).code, 400);
        assert.equal((await submit({ ...data, intake_route: "coverage-guide-intake-v3", phone: "" })).code, 400);
        assert.equal((await submit({ ...data, insurance_line: "auto", email: "" })).code, 400);
        for (const contact of ["phone", "email"]) assert.equal((await submit({ ...data, [contact]: "" })).code, 400);
        assert.equal((await submit({ ...data, email: "broken" })).code, 400);
        assert.equal((await submit({ ...data, metadata: {} })).code, 400);
        assert.equal((await submit({ ...data, email: "test@example.com", phone: "5207836332", intake_route: "business-landing" })).code, 200);
        global.fetch = async (url, init) => {
            if (String(url).includes("api.resend.com")) return new Response("Unavailable", { status: 503 });
            const body = JSON.parse(init.body);
            if (String(url).endsWith("/operations_log")) logs.push(body);
            return Response.json([{ ...body, id: "lead-2" }]);
        };
        const warning = await submit(data);
        assert.equal(warning.code, 200);
        assert.match(warning.data.notificationWarning, /could not be sent/);
        assert.ok(logs.some(log => log.event_type === "lead_notification_failed" && log.details.includes("Resend error 503")));
    } finally {
        global.fetch = originalFetch;
        for (const k of keys) { if (env[k] === undefined) delete process.env[k]; else process.env[k] = env[k]; }
    }
});

test("agency and customer emails are independent and each failure has actionable diagnostics", async () => {
    const { sendLeadEmails, default: handler } = await import("../api/send-lead-notification.js");
    const originalFetch = global.fetch;
    const oldKey = process.env.RESEND_API_KEY;
    const oldFrom = process.env.RESEND_FROM_EMAIL;
    process.env.RESEND_API_KEY = "test-only";
    process.env.RESEND_FROM_EMAIL = "sender@example.org";
    try {
        for (const failed of [0, 1, -1]) {
            let calls = [];
            global.fetch = async (_, init) => {
                const index = calls.length;
                calls.push(init);
                if (index === failed) return new Response("Sender or recipient rejected", { status: 403 });
                return Response.json({ id: "provider-id" });
            };
            const result = await sendLeadEmails({ fullName: "Test Person", email: "test@example.com", businessReview: true });
            assert.equal(calls.length, 2);
            assert.equal(result.internalSent, failed !== 0);
            assert.equal(result.confirmationSent, failed !== 1);
            assert.equal(result.ok, failed === -1);
            assert.ok(calls.every(call => call.signal instanceof AbortSignal));
            if (failed !== -1) assert.match(result.details, /Resend error 403/);
        }
        global.fetch = async () => { throw new Error("Provider unavailable"); };
        const res = { setHeader() {}, status(code) { this.code = code; return this; }, json(data) { this.data = data; } };
        await handler({ method: "POST", headers: {}, body: { email: "test@example.com" } }, res);
        assert.equal(res.code, 502, "a failed agency notification is not reported as successful");
        assert.equal(res.data.confirmationSent, false);
        delete process.env.RESEND_API_KEY;
        await assert.rejects(sendLeadEmails({ email: "test@example.com" }), /missing RESEND_API_KEY/);
    } finally {
        global.fetch = originalFetch;
        if (oldKey === undefined) delete process.env.RESEND_API_KEY;
        else process.env.RESEND_API_KEY = oldKey;
        if (oldFrom === undefined) delete process.env.RESEND_FROM_EMAIL;
        else process.env.RESEND_FROM_EMAIL = oldFrom;
    }
});

test("saved submissions retry only missing confirmation emails without creating a second lead", async () => {
    const handler = (await import("../api/leads/create.js")).default;
    const originalFetch = global.fetch;
    const keys = ["SUPABASE_URL", "SUPABASE_SECRET_KEY", "RESEND_API_KEY", "RESEND_FROM_EMAIL", "CRM_LEAD_WEBHOOK_URL", "CRM_ENDPOINT", "LEAD_ENRICHMENT_WEBHOOK_URL"];
    const env = Object.fromEntries(keys.map(k => [k, process.env[k]]));
    keys.forEach(key => delete process.env[key]);
    Object.assign(process.env, { SUPABASE_URL: "https://database.example", SUPABASE_SECRET_KEY: "test-only", RESEND_API_KEY: "test-only", RESEND_FROM_EMAIL: "sender@example.org" });
    let saved, inserts = 0, agency = 0, confirmation = 0;
    global.fetch = async (url, init = {}) => {
        if (String(url).includes("api.resend.com")) {
            const message = JSON.parse(init.body);
            if (message.subject.startsWith("New Lead")) agency++;
            else if (++confirmation === 1) return new Response("Temporary rejection", { status: 503 });
            return Response.json({ id: "provider-id" });
        }
        if (init.method === "PATCH") {
            saved = { ...saved, ...JSON.parse(init.body) };
            return new Response(null, { status: 204 });
        }
        if (String(url).includes("/leads?")) return Response.json([saved]);
        const body = JSON.parse(init.body);
        if (String(url).endsWith("/leads")) {
            if (saved) return new Response("Duplicate", { status: 409 });
            saved = { ...body, id: "lead-1" };
            inserts++;
            return Response.json([saved]);
        }
        return Response.json([body]);
    };
    async function submit() {
        const res = { setHeader() {}, status(code) { this.code = code; return this; }, json(data) { this.data = data; } };
        const body = review.payload(answers(), id, "/quote/");
        body.metadata.contactConsent = { accepted: true, version: "2026-10-26" };
        await handler({ method: "POST", headers: {}, body }, res);
        assert.equal(res.code, 200);
        return res.data;
    }
    try {
        assert.equal((await submit()).confirmationSent, false);
        assert.equal(saved.metadata.notification.internalSent, true);
        const retried = await submit();
        assert.equal(retried.confirmationSent, true);
        assert.equal(retried.duplicate, true);
        assert.equal((await submit()).confirmationSent, true);
        assert.equal(inserts, 1);
        assert.equal(agency, 1);
        assert.equal(confirmation, 2);
    } finally {
        global.fetch = originalFetch;
        for (const key of keys) { if (env[key] === undefined) delete process.env[key]; else process.env[key] = env[key]; }
    }
});
