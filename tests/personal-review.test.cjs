const assert = require("node:assert/strict");
const { test } = require("node:test");
const review = require("../quote/personal-review.js");

function answers(coverage = "both", method = "manual") {
    return { reason: "unsure", coverage, ownership: "own", vehicleMethod: method,
        vin: "1HGCM82633A004352", year: "2025", make: "Honda", model: "Accord",
        zip: "85719", address: "123 Example Street", drivers: "2", workUse: "no",
        homeUpdates: "New roof", timing: "date", date: "2026-12-01",
        insured: "yes", policyDetails: "Review deductibles", fullName: "Taylor Example",
        email: "test@example.com", phone: "5207836332", contactMethod: "email" };
}
test("home, auto and combined branches require only relevant details with contact near the end", () => {
    for (const coverage of ["home", "auto", "both"]) for (const method of ["manual", "vin"]) {
        const a = review.clean(answers(coverage, method));
        assert.ok(review.steps(a).slice(0, -1).every(s => review.complete(s, a)), `${coverage}/${method}`);
        assert.equal(review.steps(a).slice(0, 7).flatMap(s => s.fields).some(f => ["fullName", "email", "phone"].includes(f.key)), false);
        assert.equal(review.progress(a, 8), 100);
        if (coverage === "home") for (const key of ["vehicleMethod", "vin", "year", "make", "model", "drivers", "workUse"]) assert.equal(a[key], undefined);
        if (coverage === "auto") for (const key of ["ownership", "address", "homeUpdates"]) assert.equal(a[key], undefined);
        if (coverage !== "home") {
            if (method === "vin") assert.equal(a.year, undefined);
            else assert.equal(a.vin, undefined);
        }
    }
});
test("every personal answer rewards valid progress with tailored feedback, slowing after 80", () => {
    assert.equal(review.progress({}, 0), 0);
    for (const coverage of ["home", "auto", "both"]) for (const reason of ["new", "renewal", "purchase", "change", "unsure"]) {
        const a = {}, values = { ...answers(coverage), reason };
        for (let index = 0; index < 8; index++) {
            for (let j = 0; j < review.steps(a)[index].fields.length; j++) {
                const f = review.steps(a)[index].fields[j], before = review.progress(a, index);
                a[f.key] = values[f.key];
                const after = review.progress(a, index);
                assert.ok(after > before, `${coverage}/${f.key}: ${before} -> ${after}`);
                assert.ok(after < 100);
                assert.ok(review.encouragement(a, f.key), f.key);
                if (before >= 80) assert.ok(after - before <= 5, f.key);
            }
            if (index === 1) assert.equal(review.progress(a, 2), 60);
            if (index === 3) assert.equal(review.progress(a, 4), 80);
        }
        assert.equal(review.progress(a, 8), 100);
        assert.ok(review.progress({ ...a, email: "" }, 8) < 100);
    }
});
test("personal validation rejects malformed vehicle, contact, date and Arizona ZIP inputs", () => {
    for (const [field, value] of [
        [{ key: "vin" }, "1HGCM82633A00435I"], [{ key: "vin" }, "short"],
        [{ key: "year" }, "1899"], [{ key: "year" }, "20300"],
        [{ key: "zip" }, "90210"], [{ key: "zip" }, "85719x"],
        [{ type: "email" }, "broken"], [{ type: "tel" }, "abc5207836332"],
        [{ type: "date" }, "2026-02-30"]
    ]) assert.equal(review.valid(field, value), false, value);
    assert.equal(review.valid({ key: "vin" }, "1HGCM82633A004352"), true);
});
test("changed choices remove stale answers and personal payload retains both coverages and plain-language brief", () => {
    const a = review.clean({ ...answers("both"), timing: "unsure", insured: "no" });
    assert.equal(a.date, undefined);
    assert.equal(a.policyDetails, undefined);
    const data = review.payload({ ...a, note: "Call after 3" }, "stable-id", "/quote/");
    assert.equal(data.intake_route, "personal-review-v1");
    assert.equal(data.metadata.coverage, "both");
    assert.equal(data.metadata.personalReview.vehicleMethod, "manual");
    assert.equal(data.metadata.businessReview, undefined);
    assert.match(data.risk_details, /Home and auto/);
    assert.match(data.risk_details, /Additional note: Call after 3/);
    assert.doesNotMatch(data.risk_details, /Target date:|Review deductibles|1HGCM82633A004352/);
});
