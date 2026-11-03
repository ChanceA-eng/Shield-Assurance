(function (root, factory) {
    var api = factory();
    if (typeof module === "object" && module.exports) module.exports = api;
    else root.ShieldBusinessReview = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
    "use strict";

    var draftKey = "shield_business_review_v1";
    var reasons = {
        new: "Starting a business", renewal: "Renewing coverage", contract: "Meeting a contract requirement",
        change: "My business has changed", unsure: "Understanding my options"
    };
    var industries = {
        contractor: "Contractor or trade", professional: "Professional services",
        retail: "Retail or hospitality", other: "Another type of business"
    };
    var tri = { yes: "Yes", no: "No", unsure: "Not sure" };
    var greetings = {
        new: "Congratulations on starting your business. Let's learn about what you're building.",
        renewal: "Let's take a fresh look before your next renewal.",
        contract: "Let's start with your work and the requirements you need to meet.",
        change: "Let's understand what's changed and what needs a closer look.",
        unsure: "Great! We'll help you explore what may work for your business."
    };
    var timingLabels = {
        new: "When do you plan to start?",
        renewal: "When does your current policy renew?",
        contract: "When do you need the insurance in place?",
        change: "When will the change take effect?",
        unsure: "When would you like to discuss your options?"
    };
    function field(key, label, type, options, optional) {
        return { key: key, label: label, type: type || "text", options: options, optional: Boolean(optional) };
    }
    function steps(a) {
        var operations = [
            field("employees", "Do you have employees?", "select", tri),
            field("vehicles", "Do you use vehicles for work?", "select", tri)
        ];
        if (a.employees === "yes") operations.push(field("employeeCount", "About how many employees?", "select", { "1-5": "1-5", "6-20": "6-20", "21+": "21 or more", unsure: "Not sure" }));
        if (a.industry === "contractor") {
            operations.push(field("subcontractors", "Do you use subcontractors?", "select", tri));
            operations.push(field("equipment", "Do you have tools or equipment to discuss?", "select", tri));
        } else {
            operations.push(field("premises", "Do you own or rent business premises?", "select", tri));
        }
        var timing = [field("timing", timingLabels[a.reason] || "What is your timing?", "select",
            { date: "I know the date", soon: "As soon as practical", unsure: "Not sure yet" })];
        if (a.timing === "date") timing.push(field("date", "Date", "date"));
        if (a.reason === "contract") timing.push(field("requirements", "What does the contract ask for? (optional)", "textarea", null, true));
        if (a.reason === "change") timing.push(field("changes", "What has changed?", "textarea"));
        var name = [field("businessName", "What is your business called?")];
        if (a.reason === "new") {
            name.unshift(field("nameStatus", "Have you chosen a business name?", "select", { chosen: "Yes", deciding: "Still deciding" }));
            if (a.nameStatus === "deciding") name = name.slice(0, 1);
        }
        var contact = [
            field("fullName", "Your name"),
            field("email", "Email address", "email"),
            field("phone", "Phone number", "tel"),
            field("contactMethod", "How would you prefer us to contact you?", "select", { email: "Email", phone: "Phone" })
        ];
        return [
            { id: "reason", title: "What brings you here today?", fields: [field("reason", "Reason for your review", "select", reasons)] },
            { id: "activity", title: "What does your business do?", message: greetings[a.reason], fields: [
                field("industry", "Business activity", "select", industries),
                field("activity", "Briefly describe your work" + (a.industry === "other" ? "" : " (optional)"), "textarea", null, a.industry !== "other")
            ] },
            { id: "location", title: "Where does your business operate?", fields: [
                field("zip", "Arizona business ZIP code"),
                field("outsideArizona", "Do you also work outside Arizona?", "select", tri)
            ].concat(a.outsideArizona === "yes" ? [field("otherStates", "Which other states? (optional)", "text", null, true)] : []) },
            { id: "operations", title: "A little about your operation", message: "These details help us understand what to discuss. A rough answer or 'Not sure' is fine.", fields: operations },
            { id: "timing", title: "Let's understand your priorities", fields: timing },
            { id: "insurance", title: a.reason === "renewal" ? "Anything to add about your current coverage?" : "Do you currently have business insurance?",
                message: a.reason === "renewal" ? "You've told us you're renewing. You can add policy details here, or continue without them." : "",
                fields: (a.reason === "renewal" ? [] : [field("insured", "Current business insurance", "select", tri)])
                    .concat(a.insured === "yes" || a.reason === "renewal" ? [field("policyDetails", "Carrier or policy details (optional, no upload needed)", "textarea", null, true)] : []) },
            { id: "name", title: "Tell us your business name", fields: name },
            { id: "contact", title: "How can we reach you?", message: "Please share your email and phone number, then tell us which you prefer for follow-up.", fields: contact },
            { id: "review", title: "Review your business summary", fields: [] }
        ];
    }
    function valid(f, value) {
        var v = String(value || "").trim();
        if (!v) return f.optional;
        if (f.options) return Object.prototype.hasOwnProperty.call(f.options, v);
        if (f.key === "zip") return /^(85|86)\d{3}$/.test(v);
        if (f.type === "email") return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
        if (f.type === "tel") return /^\+?[\d().\s-]+$/.test(v) && v.replace(/\D/g, "").length >= 10 && v.replace(/\D/g, "").length <= 15;
        if (f.type === "date") {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
            var date = new Date(v + "T00:00:00Z");
            return !isNaN(date.getTime()) && date.toISOString().slice(0, 10) === v;
        }
        return v.length <= (f.type === "textarea" ? 1200 : 160);
    }
    function complete(step, a) {
        return step.fields.every(function (f) { return valid(f, a[f.key]); });
    }
    function clean(a) {
        var result = {};
        steps(a).forEach(function (s) {
            s.fields.forEach(function (f) {
                if (a[f.key]) result[f.key] = String(a[f.key]).trim();
            });
            if (typeof a.note === "string") result.note = a.note.slice(0, 1200);
            if (a.reason === "renewal") result.insured = "yes";
        });
        return result;
    }
    function progress(a, index) {
        var list = steps(a).slice(0, -1);
        if (index === 8 && list.every(function (s) { return complete(s, a); })) return 100;
        var weights = [25, 35, 10, 10, 5, 4, 4, 6];
        return Math.min(99, Math.round(list.reduce(function (total, step, i) {
            var answered = step.fields.filter(function (f) {
                return valid(f, a[f.key]) && (Boolean(String(a[f.key] || "").trim()) || i < index);
            }).length;
            return total + weights[i] * (step.fields.length ? answered / step.fields.length : Number(i < index));
        }, 0)));
    }
    function encouragement(a, key) {
        var yesNo = {
            outsideArizona: ["Thanks! We'll keep your Arizona operations in focus.", "Thanks! We'll include your work across state lines in the discussion.", "That's okay. We can talk through where your work takes you."],
            employees: ["Thanks! We'll focus on how you work as a business owner.", "Your team matters. We'll include employee-related coverage in the review.", "No problem. We can help you work through who needs to be included."],
            vehicles: ["Got it. We'll focus on the other parts of your operation.", "Good to know. We'll discuss how your work vehicles are used.", "That's okay. We can help you explore when vehicle coverage may be relevant."],
            subcontractors: ["Got it. We'll focus on the work your business performs.", "Thanks! We'll include how you work with subcontractors in the conversation.", "No problem. We can talk through how outside help fits into your work."],
            equipment: ["Got it. We'll focus on your other business priorities.", "Your tools help keep you working. We'll include them in the review.", "That's okay. We can help you think through what equipment to discuss."],
            premises: ["Thanks! We'll focus on how and where you do your work.", "Good to know. We'll include your business space in the discussion.", "No problem. We can talk through the spaces you use for work."],
            insured: ["You're in the right place to explore a starting point.", "Great! A look at your current coverage can help guide the conversation.", "That's okay. We'll help you sort out what you have and what to ask."]
        };
        if (yesNo[key]) return yesNo[key][{ no: 0, yes: 1, unsure: 2 }[a[key]]] || "";
        var choices = {
            reason: greetings,
            industry: {
                contractor: "Great! Let's focus on your trade, the work you take on, and the tools you use.",
                professional: "Great! Let's explore the services you provide and the responsibilities that come with them.",
                retail: "Great! Let's learn about your customers, business space, and day-to-day operations.",
                other: "Every business is different. Tell us a little about yours so we can focus the review."
            },
            timing: { date: "Great! Add the date so we can understand your timeline.", soon: "Got it. We'll keep your timing in mind when we follow up.", unsure: "No rush to choose a date. We can explore your options first." },
            nameStatus: { chosen: "Wonderful! Tell us the name you're building your business around.", deciding: "That's an exciting part of getting started. You can continue without a business name." },
            employeeCount: {
                "1-5": "Thanks! We'll focus the conversation on the work you and your small team do.",
                "6-20": "Thanks! That helps us understand the size of the team you're supporting.",
                "21+": "Thanks! We'll keep the needs of your larger team in mind.",
                unsure: "That's okay. You can confirm your team size when we talk."
            },
            contactMethod: { email: "Email it is. We'll use that as your preferred way to follow up.", phone: "A conversation it is. We'll use phone as your preferred way to follow up." }
        };
        if (choices[key]) return choices[key][a[key]] || "";
        var messages = {
            activity: "Thanks for sharing what you do. That helps us focus on the work that matters to you.",
            zip: "Thanks! That helps us place your business in its local context.",
            otherStates: "Thanks! We'll include those locations when we discuss your operation.",
            date: "Thanks! We have your date in mind for the review.",
            requirements: "Thanks! Those requirements will help focus our conversation.",
            changes: "Thanks for explaining what's changed. We'll keep that at the center of the review.",
            policyDetails: "Thanks! Those details give us a helpful starting point for reviewing your current coverage.",
            businessName: "Glad to learn about " + (a.businessName || "your business") + ". Let's keep going.",
            fullName: "We're glad you're here, " + String(a.fullName || "").trim().split(/\s+/)[0] + ".",
            email: "Thanks! We have your email for follow-up about your review.",
            phone: "Thanks! We have your phone number if a conversation works best for you."
        };
        return messages[key] || "";
    }
    function brief(a) {
        a = clean(a);
        var lines = ["Business Coverage Review Request"];
        steps(a).slice(0, -1).forEach(function (s) {
            s.fields.forEach(function (f) {
                lines.push(f.label.replace(" (optional)", "") + ": " + (f.options && f.options[a[f.key]] || a[f.key] || "Not provided"));
            });
        });
        if (a.note) lines.push("Additional note: " + a.note);
        return lines.join("\n");
    }
    function payload(a, submissionId, sourcePage) {
        var answers = clean(a);
        return {
            submission_id: submissionId,
            client_name: answers.fullName,
            email: answers.email,
            phone: answers.phone,
            insurance_line: "commercial",
            intake_route: "business-review-v1",
            source_page: sourcePage,
            source: "guided-business-review",
            risk_details: brief(answers),
            lead_context: { businessReview: answers },
            metadata: {
                businessReview: answers, preferredContactMethod: answers.contactMethod,
                businessName: answers.businessName || (answers.nameStatus === "deciding" ? "Still deciding" : ""),
                zip: answers.zip
            }
        };
    }
    var controllerDefaults = { steps: steps, valid: valid, complete: complete, clean: clean, progress: progress, payload: payload, encouragement: encouragement };
    function start(options) {
        options = options || {};
        var adapter = options.adapter || controllerDefaults;
        var steps = adapter.steps, valid = adapter.valid, complete = adapter.complete, clean = adapter.clean;
        var progress = adapter.progress, payload = adapter.payload, encouragement = adapter.encouragement;
        var personal = Boolean(options.adapter);
        var draftKey = personal ? "shield_personal_review_v1" : "shield_business_review_v1";
        if (document.getElementById("business-review-form")) return;
        var original = document.getElementById("quote-intake-form");
        original.classList.add("hidden");
        var a = personal ? { coverage: options.coverage || "" } : {}, index = 0, submissionId = "", reviewed = false, submitted = false, busy = false, saveFailed = false, resumed = false, migrated = false;
        try {
            var saved = JSON.parse(localStorage.getItem(draftKey) || "null");
            if (!saved && personal && adapter.legacyDraft) {
                saved = adapter.legacyDraft(JSON.parse(localStorage.getItem("shield_quote_draft") || "null"));
                migrated = Boolean(saved);
            }
            if (saved && saved.ts > Date.now() - 172800000 && saved.answers && typeof saved.answers === "object" && !Array.isArray(saved.answers)) {
                if (!personal || !options.coverage || saved.answers.coverage === options.coverage || saved.answers.coverage === "both") a = clean(saved.answers);
                else { saved = null; migrated = false; }
                if (saved) {
                index = Math.max(0, Math.min(8, Math.floor(Number(saved.index) || 0)));
                submissionId = typeof saved.submissionId === "string" ? saved.submissionId : "";
                resumed = true;
                }
            }
        } catch (error) {
            console.warn("Could not restore business review draft.", error);
            saveFailed = true;
        }
        if (!/^[0-9a-f-]{36}$/i.test(submissionId)) submissionId = crypto.randomUUID();
        var resumeVisible = resumed, storageTracked = resumed && !migrated, directVisible = index < 2, directTimer;
        if (resumeVisible) setTimeout(function () {
            resumeVisible = false;
            var banner = form.querySelector(".quote-resume-banner");
            if (banner) banner.hidden = true;
        }, 2500);
        window.addEventListener("storage", function (event) {
            if (event.key === null || event.key === draftKey && event.newValue === null) {
                submitted = true;
                window.location.reload();
            }
        });
        var form = document.createElement("form");
        form.id = "business-review-form";
        form.className = original.className;
        form.classList.remove("hidden");
        form.noValidate = true;
        form.setAttribute("data-manual-form-analytics", "");
        original.insertAdjacentElement("afterend", form);
        function node(tag, text, classes, parent) {
            var e = document.createElement(tag);
            if (text) e.textContent = text;
            if (classes) e.className = classes;
            if (parent) parent.appendChild(e);
            return e;
        }
        function button(text, classes, parent, action) {
            var b = node("button", text, classes, parent);
            b.type = "button";
            b.addEventListener("click", action);
            return b;
        }
        function track(event, step) {
            if (window.ShieldSite && typeof window.ShieldSite.trackAnalyticsEvent === "function") {
                window.ShieldSite.trackAnalyticsEvent(event, (personal ? "personal-review:" : "business-review:") + step);
                if (!personal && event === "review_start") window.ShieldSite.trackAnalyticsEvent("line_click", "business");
                if (personal && event === "review_step_complete" && step === "coverage") window.ShieldSite.trackAnalyticsEvent("line_click", a.coverage === "both" ? "home-auto-bundle" : a.coverage);
            }
        }
        function save() {
            if (submitted) return;
            try {
                if (storageTracked && localStorage.getItem(draftKey) === null) {
                    submitted = true;
                    window.location.reload();
                    return;
                }
                localStorage.setItem(draftKey, JSON.stringify({ ts: Date.now(), answers: clean(a), index: index, submissionId: submissionId }));
                storageTracked = true;
                if (migrated) { localStorage.removeItem("shield_quote_draft"); migrated = false; }
                saveFailed = false;
            } catch (error) {
                console.warn("Could not save business review draft.", error);
                saveFailed = true;
            }
            updateStorageMessage();
        }
        function updateStorageMessage() {
            var status = document.getElementById("business-draft-status");
            if (status) status.textContent = submitted ? "Your request has been received."
                : saveFailed
                ? "We couldn't save your answers for later. Please keep this page open."
                : "Your answers are being saved. You can come back later to finish.";
        }
        function go(next) {
            if (busy || submitted) return;
            index = next;
            attempted = false;
            resumeVisible = false;
            render();
            save();
        }
        var score, fill, microcopy, feedbackKey = "", started = resumed, attempted = false;
        function updateErrors() {
            var missing = [];
            steps(a)[index].fields.forEach(function (f) {
                var input = document.getElementById("review-" + f.key);
                var invalid = attempted && !valid(f, a[f.key]);
                if (input) input.setAttribute("aria-invalid", String(invalid));
                if (invalid) missing.push(f);
            });
            var error = document.getElementById("business-review-error");
            if (error) error.textContent = missing.length ? "Please check: " + missing.map(function (f) { return f.label; }).join("; ") + "." : "";
            return missing;
        }
        function updateProgress() {
            var list = steps(a);
            var percent = progress(a, index);
            score.textContent = percent + "%";
            fill.style.width = percent + "%";
            fill.parentNode.setAttribute("aria-valuenow", String(percent));
            fill.parentNode.parentNode.classList.toggle("is-starting", percent === 0);
            var answeredField = list[index].fields.find(function (f) { return f.key === feedbackKey && a[f.key] && valid(f, a[f.key]); });
            microcopy.textContent = submitted ? "Your request has been received."
                : index === 8 ? "Your summary is ready to check. You can edit anything before sending."
                : answeredField ? encouragement(a, answeredField.key)
                : list[index].message || (personal ? "Let's focus on what matters to you." : [
                    "Let's find a starting point that feels right for your business.",
                    greetings[a.reason], "Let's put your business on the map.",
                    "", "Let's find a timeline that works for you.",
                    "Let's build on what you already know about your coverage.",
                    "Let's get to know the business you're building.",
                    ""
                ][index]);
        }
        function render(focusKey) {
            form.replaceChildren();
            var list = steps(a);
            var step = list[index];
            var top = node("div", "", "quote-form-topbar", form);
            button("Start over", "intake-ghost-btn", top, function () {
                if (!window.confirm("Clear your saved answers and start again?")) return;
                localStorage.removeItem(draftKey);
                storageTracked = false;
                clearTimeout(directTimer); directTimer = null;
                a = personal ? { coverage: options.coverage || "" } : {}; index = 0; submissionId = crypto.randomUUID(); resumed = resumeVisible = false;
                directVisible = true; feedbackKey = ""; render(); save();
            });
            button("Exit", "intake-ghost-btn", top, function () { save(); window.location.href = "/"; });
            var banner = node("div", "", "express-quote-banner mb-6", form);
            banner.classList.toggle("hidden", !directVisible || index > 1);
            if (index === 1 && directVisible && !directTimer) directTimer = setTimeout(function () {
                directVisible = false;
                var current = form.querySelector(".express-quote-banner");
                if (current) current.hidden = true;
            }, 2500);
            node("span", "Prefer the direct personal and business quote form? ", "", banner);
            var direct = node("a", "Continue to your quote", "express-quote-link", banner);
            direct.href = "/get-a-quote/";
            if (resumeVisible) node("p", "Welcome back! Let's pick up where you left off.", "quote-resume-banner mb-6", form);
            var shell = node("section", "", "quote-progress-shell mb-6", form);
            shell.setAttribute("aria-label", personal ? "Personal coverage review progress" : "Business review progress");
            var heading = node("div", "", "flex flex-wrap items-start justify-between gap-3", shell);
            node("p", "Your Coverage Review", "quote-progress-kicker", heading);
            score = node("p", "", "quote-progress-score", heading);
            var trackNode = node("div", "", "quote-progress-track", shell);
            trackNode.setAttribute("role", "progressbar");
            trackNode.setAttribute("aria-label", personal ? "Personal coverage review completion" : "Business review completion");
            trackNode.setAttribute("aria-valuemin", "0");
            trackNode.setAttribute("aria-valuemax", "100");
            fill = node("div", "", "quote-progress-fill", trackNode);
            microcopy = node("p", "", "quote-progress-microcopy", shell);
            microcopy.setAttribute("aria-live", "polite");
            var screen = node("div", "", "intake-screen is-active", form);
            var title = node("h2", step.title, "display-font text-3xl font-extrabold text-slate-900", screen);
            title.tabIndex = -1;
            var body = node("div", "", "step-body-zone", screen);
            if (index === 0) node("p", personal ? "Let's explore what you'd like to protect and what matters to you." : "Let's explore your business and what you'd like help with.", "mt-3 text-sm text-slate-600", body);
            if (index === 8) {
                reviewed = list.slice(0, -1).every(function (s) { return complete(s, a); });
                var firstName = (a.fullName || "").trim().split(/\s+/)[0];
                node("p", "Thanks" + (firstName ? ", " + firstName : "") + ". Check your details before sending.", "mt-3 text-slate-600", body);
                list.slice(0, -1).forEach(function (s, i) {
                    var summary = node("div", "", "mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-5", body);
                    node("h3", s.title, "font-bold text-slate-900", summary);
                    s.fields.forEach(function (f) {
                        node("p", f.label + ": " + (f.options && f.options[a[f.key]] || a[f.key] || "Not provided"), "mt-2 text-sm text-slate-700", summary);
                    });
                    button("Edit", "intake-ghost-btn mt-2", summary, function () { reviewed = false; go(i); });
                });
                var noteLabel = node("label", "Anything else we should know? (optional)", "block mt-5 text-slate-700", body);
                noteLabel.htmlFor = "business-review-note";
                var note = node("textarea", "", "intake-input mt-2", body);
                note.id = "business-review-note";
                note.maxLength = 1200;
                note.value = a.note || "";
                note.addEventListener("input", function () { a.note = note.value; save(); });
                var consentLabel = node("label", "", "quote-consent mt-4 text-sm text-slate-600", body);
                var consent = node("input", "", "", consentLabel);
                consent.id = "business-review-consent";
                consent.type = "checkbox";
                consent.required = true;
                consent.setAttribute("aria-describedby", "business-coverage-disclosure business-review-error");
                var consentText = node("span", "", "", consentLabel);
                node("span", "I acknowledge that I have read the ", "", consentText);
                var privacy = node("a", "Privacy Policy", "underline", consentText);
                privacy.href = "/privacy-policy/";
                node("span", " and agree to the ", "", consentText);
                var terms = node("a", "Terms of Use", "underline", consentText);
                terms.href = "/terms-of-use/";
                node("span", ". I authorize Shield Assurance LLC to contact me by phone or email about this request.", "", consentText);
                var disclosure = node("p", "Submitting this request does not bind, change, or guarantee insurance coverage. Coverage is subject to the applicable policy's terms, conditions, limitations, and exclusions.", "mt-3 text-sm text-slate-600", body);
                disclosure.id = "business-coverage-disclosure";
                consent.addEventListener("change", function () {
                    form.querySelector("[type=submit]").disabled = !consent.checked || busy || submitted;
                    consent.setAttribute("aria-invalid", "false");
                });
            } else {
                var fields = node("div", "", "business-question-grid" + (index === 7 ? " contact-questions" : ""), body);
                if (personal && index === 2) fields.classList.add("personal-detail-questions");
                step.fields.forEach(function (f) {
                    var group = node("div", "", "business-question-field", fields);
                    group.dataset.field = f.key;
                    var label = node("label", f.label, "block text-slate-700", group);
                    label.htmlFor = "review-" + f.key;
                    var input = node(f.type === "select" ? "select" : f.type === "textarea" ? "textarea" : "input", "", "intake-input mt-2", group);
                    input.id = "review-" + f.key;
                    input.name = f.key;
                    input.setAttribute("aria-describedby", "business-review-error");
                    input.required = !f.optional;
                    if (f.type === "select") {
                        node("option", "Choose an option", "", input).value = "";
                        Object.keys(f.options).forEach(function (value) { node("option", f.options[value], "", input).value = value; });
                    } else if (f.type !== "textarea") {
                        input.type = f.type;
                        input.maxLength = 160;
                    } else input.maxLength = 1200;
                    if (f.key === "zip") { input.inputMode = "numeric"; input.maxLength = 5; }
                    var autocomplete = { fullName: "name", email: "email", phone: "tel", businessName: "organization", zip: "postal-code" };
                    if (autocomplete[f.key]) input.autocomplete = autocomplete[f.key];
                    input.value = a[f.key] || "";
                    input.classList.toggle("is-verified", Boolean(input.value) && valid(f, input.value));
                    input.addEventListener("input", function () {
                        if (!started) { started = true; track("review_start", step.id); }
                        if (!personal && f.key === "reason" && a.reason !== input.value) {
                            ["timing", "date", "requirements", "changes", "nameStatus", "insured", "policyDetails"].forEach(function (key) { delete a[key]; });
                        }
                        a[f.key] = input.value.trim();
                        feedbackKey = f.key;
                        reviewed = false;
                        input.classList.toggle("is-verified", Boolean(input.value) && valid(f, input.value));
                        updateErrors();
                        updateProgress();
                        save();
                    });
                    if (["industry", "employees", "reason", "timing", "nameStatus", "contactMethod", "outsideArizona", "insured", "coverage", "vehicleMethod", "ownership"].indexOf(f.key) !== -1) {
                        input.addEventListener("change", function () { a = clean(a); render(f.key); save(); });
                    }
                });
            }
            var error = node("p", "", "mt-4 text-sm font-semibold text-rose-600", body);
            error.id = "business-review-error";
            error.setAttribute("role", "alert");
            var storage = node("p", "", "mt-4 text-xs text-slate-500", body);
            storage.id = "business-draft-status";
            var actions = node("div", "", "step-action-row mt-8", screen);
            button("Back", "intake-ghost-btn", actions, function () {
                if (index) go(index - 1);
                else {
                    save();
                    form.remove();
                    original.classList.remove("hidden");
                    if (options.onBack) options.onBack();
                }
            });
            if (index < 8) {
                button("Continue", "intake-primary-btn", actions, function () {
                    attempted = true;
                    var missing = updateErrors();
                    if (missing.length) {
                        var input = document.getElementById("review-" + missing[0].key);
                        input.focus();
                        return;
                    }
                    track("review_step_complete", step.id);
                    go(index + 1);
                });
            } else {
                var send = node("button", "Submit", "intake-primary-btn", actions);
                send.type = "submit";
                send.disabled = true;
            }
            updateProgress();
            updateStorageMessage();
            updateErrors();
            var focusTarget = focusKey && document.getElementById("review-" + focusKey);
            (focusTarget || title).focus();
        }
        function apiUrl(path) {
            if (window.ShieldBackend && window.ShieldBackend.getApiEndpoint) return window.ShieldBackend.getApiEndpoint(path);
            var origin = String(window.SHIELD_API_ORIGIN || "").replace(/\/$/, "");
            if (!origin && /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname)) origin = "https://www.shield-assurance.com";
            return origin + path;
        }
        async function post(path, data) {
            var controller = new AbortController();
            var timer = setTimeout(function () { controller.abort(); }, 20000);
            try {
                var response = await fetch(apiUrl(path), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data), signal: controller.signal });
                var result = await response.json();
                if (!response.ok || !result.ok) throw new Error(result.error || "Request could not be completed.");
                return result;
            } finally { clearTimeout(timer); }
        }
        form.addEventListener("submit", async function (event) {
            event.preventDefault();
            if (busy || submitted) return;
            if (index !== 8) {
                var next = form.querySelector(".intake-primary-btn");
                if (next) next.click();
                return;
            }
            var incomplete = steps(a).slice(0, -1).findIndex(function (s) { return !complete(s, a); });
            if (incomplete !== -1) { go(incomplete); return; }
            var consent = document.getElementById("business-review-consent");
            if (!consent.checked) {
                consent.setAttribute("aria-invalid", "true");
                document.getElementById("business-review-error").textContent = "Please read and accept the agreement before submitting.";
                consent.focus();
                return;
            }
            busy = true;
            save();
            var send = form.querySelector("[type=submit]");
            form.querySelectorAll("input, select, textarea, button").forEach(function (input) { input.disabled = true; });
            var status = document.getElementById("business-review-error");
            status.textContent = "Sending your request...";
            try {
                var data = payload(a, submissionId, "/quote/");
                data.metadata.contactConsent = {
                    accepted: true, version: "2026-10-26", acceptedAt: new Date().toISOString(),
                    privacyPolicy: "/privacy-policy/", termsOfUse: "/terms-of-use/"
                };
                var result = await post("/api/leads/create", data);
                if (!result.lead) throw new Error("The server did not confirm receipt of your request.");
                submitted = true;
                try { localStorage.removeItem(draftKey); }
                catch (error) { console.warn("Could not remove submitted business review draft.", error); }
                status.className = "mt-4 text-sm font-semibold text-emerald-600";
                status.textContent = "Your review request has been received. We will use your preferred contact method to follow up.";
                send.hidden = true;
                form.querySelectorAll("input, select, textarea, button").forEach(function (input) { input.disabled = true; });
                updateProgress();
                updateStorageMessage();
                var resume = form.querySelector(".quote-resume-banner");
                if (resume) resume.textContent = "This review request has been received.";
                track("review_submit_success", "review");
                if (result.notificationWarning) console.warn("Review received; email delivery needs attention.", result.notificationWarning);
                window.location.href = "/thank-you/";
            } catch (error) {
                console.error("Business review submission failed.", error);
                status.textContent = "Your request was not confirmed. Please try again or call us. Your answers remain here.";
                send.disabled = false;
                track("review_submit_error", "review");
            } finally {
                busy = false;
                if (!submitted) {
                    form.querySelectorAll("input, select, textarea, button").forEach(function (input) { input.disabled = false; });
                    send.disabled = !consent.checked;
                }
            }
        });
        window.addEventListener("beforeunload", function () {
            if (!submitted) { save(); track("review_exit", steps(a)[index].id); }
        });
        render();
        save();
        if (resumed) track("review_resume", steps(a)[index].id);
    }
    return { steps: steps, valid: valid, complete: complete, clean: clean, progress: progress, encouragement: encouragement, brief: brief, payload: payload, start: start };
});
