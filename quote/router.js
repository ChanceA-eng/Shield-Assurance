(function () {
    "use strict";
    document.documentElement.classList.add("quote-guide-active");
    document.documentElement.classList.remove("quote-guide-pending");
    var params = new URLSearchParams(window.location.search);
    var line = String(params.get("line") || params.get("type") || "").toLowerCase();
    var form = document.getElementById("quote-intake-form");
    function open(value) {
        var url = new URL(window.location.href);
        url.searchParams.set("line", value);
        window.history.replaceState({}, "", url.pathname + url.search);
        if (value === "business") window.ShieldBusinessReview.start({ onBack: function () { window.location.href = "/quote/?line=choose"; } });
        else window.ShieldPersonalReview.start(value === "personal" ? "" : value);
    }
    if (/business|commercial/.test(line)) return open("business");
    if (/auto/.test(line)) return open("auto");
    if (/home|property/.test(line)) return open("home");
    if (line === "personal" || line === "both") return open(line);
    var title = document.createElement("h1");
    title.className = "display-font text-3xl font-extrabold";
    title.textContent = "What would you like to protect?";
    form.appendChild(title);
    var choices = document.createElement("div");
    choices.className = "business-question-grid mt-5";
    [
        ["business", "My business", "Coverage for your business and its operations", "briefcase-business"],
        ["personal", "Personal", "Home, auto, or bundle", "house"]
    ].forEach(function (choice) {
        var button = document.createElement("button");
        button.type = "button";
        button.className = "choice-chip quote-entry-choice";
        var icon = document.createElement("i");
        icon.setAttribute("data-lucide", choice[3]);
        icon.setAttribute("aria-hidden", "true");
        button.appendChild(icon);
        var copy = document.createElement("span");
        var label = document.createElement("span");
        label.className = "quote-entry-label";
        label.textContent = choice[1];
        var note = document.createElement("span");
        note.className = "quote-entry-note";
        note.textContent = choice[2];
        copy.appendChild(label);
        copy.appendChild(note);
        button.appendChild(copy);
        button.addEventListener("click", function () { open(choice[0]); });
        choices.appendChild(button);
    });
    form.appendChild(choices);
    if (window.lucide) window.lucide.createIcons();
    var direct = document.createElement("a");
    direct.href = "/get-a-quote/";
    direct.className = "express-quote-link block mt-4";
    direct.textContent = "Prefer the direct quote form? Continue to your quote";
    form.appendChild(direct);
})();
