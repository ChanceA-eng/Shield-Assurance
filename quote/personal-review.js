(function (root, factory) {
    var api = factory(typeof module === "object" && module.exports ? require("./business-review.js") : root.ShieldBusinessReview);
    if (typeof module === "object" && module.exports) module.exports = api;
    else root.ShieldPersonalReview = api;
})(typeof window !== "undefined" ? window : globalThis, function (shared) {
    "use strict";
    function field(key, label, type, options, optional) {
        return { key: key, label: label, type: type || "text", options: options, optional: Boolean(optional) };
    }
    var tri = { yes: "Yes", no: "No", unsure: "Not sure" };
    function steps(a) {
        var home = a.coverage === "home" || a.coverage === "both";
        var auto = a.coverage === "auto" || a.coverage === "both";
        var details = [];
        if (home) details.push(field("ownership", "How do you use the home?", "select", { own: "I live in a home I own", buying: "I'm buying a home", rent: "I rent my home", landlord: "I rent it out to others" }));
        if (auto) {
            details.push(field("vehicleMethod", "How would you like to describe your vehicle?", "select", { manual: "Year, make, and model", vin: "VIN" }));
            if (a.vehicleMethod === "vin") details.push(field("vin", "Vehicle identification number (17 characters)"));
            if (a.vehicleMethod === "manual") details.push(field("year", "Vehicle year"), field("make", "Vehicle make"), field("model", "Vehicle model"));
        }
        return [
            { id: "reason", title: "What would you like help with?", message: "A fresh look can help you understand your options.", fields: [field("reason", "Reason for your review", "select", { new: "Getting coverage for the first time", renewal: "Reviewing an upcoming renewal", purchase: "Buying a home or vehicle", change: "Something in my life has changed", unsure: "Understanding my options" })] },
            { id: "coverage", title: "What would you like to protect?", message: "Choose one or explore your home and auto coverage together.", fields: [field("coverage", "Coverage to discuss", "select", { home: "Home", auto: "Auto", both: "Home and auto" })] },
            { id: "details", title: home && auto ? "Tell us about your home and vehicle" : home ? "Tell us about your home" : "Tell us about your vehicle", fields: details },
            { id: "location", title: "Where do you need coverage?", fields: [field("zip", "Arizona ZIP code")].concat(home ? [field("address", "Property address")] : []) },
            { id: "household", title: "A little about how you use it", fields: (auto ? [
                field("drivers", "How many drivers should we discuss?", "select", { "1": "One", "2": "Two", "3+": "Three or more", unsure: "Not sure" }),
                field("workUse", "Do you use a vehicle for deliveries, rideshare, or other work?", "select", tri)
            ] : []).concat(home ? [field("homeUpdates", "Any recent home improvements or changes? (optional)", "textarea", null, true)] : []) },
            { id: "timing", title: "What timing works for you?", fields: [field("timing", "When would you like coverage reviewed?", "select", { soon: "As soon as practical", date: "I have a date in mind", unsure: "I'm exploring for now" })].concat(a.timing === "date" ? [field("date", "Target date", "date")] : []) },
            { id: "insurance", title: "Do you have coverage now?", fields: [field("insured", "Current home or auto insurance", "select", tri)].concat(a.insured === "yes" ? [field("policyDetails", "Anything about your current policy you'd like to discuss? (optional)", "textarea", null, true)] : []) },
            { id: "contact", title: "How can we reach you?", message: "Let's arrange a follow-up that works for you.", fields: [field("fullName", "Your name"), field("email", "Email address", "email"), field("phone", "Phone number", "tel"), field("contactMethod", "Preferred way to follow up", "select", { email: "Email", phone: "Phone" })] },
            { id: "review", title: "Review your coverage request", fields: [] }
        ];
    }
    function valid(f, value) {
        if (f.key === "vin") return /^[A-HJ-NPR-Z0-9]{17}$/i.test(String(value || "").trim());
        if (f.key === "year") return /^\d{4}$/.test(String(value || "")) && Number(value) >= 1900 && Number(value) <= new Date().getFullYear() + 2;
        return shared.valid(f, value);
    }
    function complete(step, a) { return step.fields.every(function (f) { return valid(f, a[f.key]); }); }
    function clean(a) {
        var result = {};
        steps(a).forEach(function (step) { step.fields.forEach(function (f) { if (a[f.key]) result[f.key] = String(a[f.key]).trim(); }); });
        if (a.note) result.note = String(a.note).slice(0, 1200);
        return result;
    }
    function progress(a, index) {
        var list = steps(a).slice(0, -1), weights = [25, 35, 10, 10, 5, 4, 4, 6];
        if (index === 8 && list.every(function (s) { return complete(s, a); })) return 100;
        return Math.min(99, Math.round(list.reduce(function (sum, s, i) {
            if (i === 2) {
                // Reserve branch weights so revealing vehicle fields cannot reduce progress.
                var home = a.coverage === "home" || a.coverage === "both";
                var auto = a.coverage === "auto" || a.coverage === "both";
                var homeScore = Number(Boolean(valid(s.fields.find(function (f) { return f.key === "ownership"; }) || { options: {} }, a.ownership)));
                var autoScore = a.vehicleMethod === "vin"
                    ? .5 + .5 * Number(valid({ key: "vin" }, a.vin))
                    : a.vehicleMethod === "manual"
                    ? .25 + ["year", "make", "model"].reduce(function (total, key) { return total + .25 * Number(Boolean(valid({ key: key }, a[key]))); }, 0)
                    : 0;
                return sum + weights[i] * ((home ? homeScore : 0) + (auto ? autoScore : 0)) / (home && auto ? 2 : 1);
            }
            var count = s.fields.filter(function (f) { return valid(f, a[f.key]) && (Boolean(a[f.key]) || i < index); }).length;
            return sum + weights[i] * (s.fields.length ? count / s.fields.length : Number(i < index));
        }, 0)));
    }
    function encouragement(a, key) {
        var choices = {
            reason: { new: "Great! We'll help you find a starting point for your coverage.", renewal: "A renewal is a good time to take a fresh look at what you need.", purchase: "Congratulations on your next chapter! Let's focus on what you're buying.", change: "Life changes. Let's explore whether your coverage needs have changed too.", unsure: "Great! We'll help you understand your options and what may work for you." },
            coverage: { home: "Let's focus on the place you call home.", auto: "Let's focus on your vehicle and the way you drive.", both: "Great! We can look at your home and auto needs together." },
            ownership: { own: "Let's focus on your home and belongings.", buying: "Congratulations! Let's keep your new home in mind.", rent: "Let's focus on your belongings and responsibilities as a renter.", landlord: "Let's discuss how the property is used and who lives there." },
            vehicleMethod: { manual: "Year, make, and model work well. Let's start there.", vin: "Your VIN helps identify the vehicle you'd like to discuss." },
            timing: { soon: "Got it. We'll keep your timing in mind.", date: "Great! Add your target date so we can plan the conversation.", unsure: "That's fine. You can understand your options before choosing a date." },
            insured: { yes: "Great! Your current policy can help us understand what to review.", no: "You're in the right place to explore a starting point.", unsure: "No problem. We can help you sort out what to ask." },
            contactMethod: { email: "Email it is. We'll use that as your preferred way to follow up.", phone: "A conversation it is. We'll use phone as your preferred way to follow up." },
            workUse: { yes: "Thanks for flagging that. How a vehicle is used matters when discussing coverage.", no: "Got it. We'll focus on your personal driving needs.", unsure: "That's okay. We can talk through how you use your vehicle." }
        };
        if (choices[key]) return choices[key][a[key]] || "";
        if (key === "fullName") return "We're glad you're here, " + String(a.fullName || "").split(/\s+/)[0] + ".";
        var messages = { year: "Great! Now tell us the make and model.", make: "Thanks! Let's add the model to complete the picture.", model: "Great! We have the vehicle you'd like to discuss.", vin: "Thanks! Your VIN is ready for the review.", zip: "Thanks! We'll keep your Arizona location in mind.", address: "Thanks! We have the property you'd like to discuss.", drivers: "Thanks! That helps us understand your household's driving needs.", homeUpdates: "Thanks! We'll include those changes in your review.", date: "Thanks! We have your target date.", policyDetails: "Thanks! We'll include those priorities in the conversation.", email: "Thanks! We have your email for follow-up.", phone: "Thanks! We have your phone number for a conversation." };
        return messages[key] || "";
    }
    function payload(a, id, sourcePage) {
        a = clean(a);
        var lines = ["Personal Coverage Review Request"];
        steps(a).slice(0, -1).forEach(function (s) { s.fields.forEach(function (f) { lines.push(f.label + ": " + (f.options && f.options[a[f.key]] || a[f.key] || "Not provided")); }); });
        if (a.note) lines.push("Additional note: " + a.note);
        return { submission_id: id, client_name: a.fullName, email: a.email, phone: a.phone, insurance_line: a.coverage === "auto" ? "auto" : "property", intake_route: "personal-review-v1", source_page: sourcePage, source: "guided-personal-review", risk_details: lines.join("\n"), lead_context: { personalReview: a }, metadata: { personalReview: a, preferredContactMethod: a.contactMethod, zip: a.zip, coverage: a.coverage } };
    }
    function legacyDraft(saved) {
        if (!saved || !["home", "auto"].includes(saved.category)) return null;
        var route = saved.route || {}, auto = saved.auto || {};
        return { ts: saved.ts, submissionId: saved.submissionId, index: 0, answers: clean({
            coverage: Array.isArray(saved.bundle) && saved.bundle.includes("home") && saved.bundle.includes("auto") ? "both" : saved.category,
            vehicleMethod: saved.autoMode, year: auto.year, make: auto.make, model: auto.model, vin: auto.vin,
            address: (saved.home || {}).address, zip: route.zip, fullName: route.fullName, email: route.email, phone: route.phone, note: saved.additionalInformation
        }) };
    }
    var api = { steps: steps, valid: valid, complete: complete, clean: clean, progress: progress, encouragement: encouragement, payload: payload, legacyDraft: legacyDraft };
    api.start = function (coverage) { shared.start({ adapter: api, coverage: coverage, onBack: function () { window.location.href = "/quote/?line=choose"; } }); };
    return api;
});
