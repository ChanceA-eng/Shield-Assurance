(function (root, factory) {
    var api = factory();
    if (typeof module === "object" && module.exports) module.exports = api;
    else {
        root.ShieldServiceLinks = api;
        if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", api.load);
        else api.load();
    }
})(typeof window !== "undefined" ? window : globalThis, function () {
    "use strict";
    var services = {
        "homeowners-insurance": "homeowners-insurance-arizona",
        "auto-insurance": "auto-insurance-arizona",
        "renters-insurance": "renters-insurance-arizona",
        "landlord-insurance": "landlord-insurance-arizona",
        "umbrella-insurance": "umbrella-insurance-arizona",
        "general-liability-insurance": "general-liability-insurance-arizona",
        "commercial-property-insurance": "commercial-property-insurance-arizona",
        "business-owners-policy": "business-owners-policy-arizona",
        "commercial-auto-insurance": "commercial-auto-insurance-arizona",
        "workers-compensation-insurance": "workers-compensation-arizona",
        "cyber-liability-insurance": "cyber-liability-insurance-business"
    };
    function destinations(articles) {
        var result = {};
        articles.forEach(function (article) {
            var service = String(article.related_service_url || "").replace(/^\/services\/#/, "");
            if (!Object.prototype.hasOwnProperty.call(services, service)) return;
            if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(article.slug)) throw new Error("An article has an invalid address.");
            if (result[service]) throw new Error("More than one published article is assigned to " + service + ".");
            result[service] = "/articles/" + article.slug + "/";
        });
        return result;
    }
    async function load() {
        var links = Array.from(document.querySelectorAll("[data-service-article]"));
        if (!links.length) return;
        links.forEach(function (link) {
            link.href = "/resources/?type=article&service=" + encodeURIComponent("/services/#" + link.dataset.serviceArticle);
            link.hidden = false;
        });
        try {
            var response = await fetch("/api/service-articles");
            if (!response.ok) throw new Error("Article destinations could not be loaded (" + response.status + ").");
            var data = await response.json();
            if (!data || !data.destinations || typeof data.destinations !== "object") throw new Error("Invalid article destinations.");
            links.forEach(function (link) {
                var href = data.destinations[link.dataset.serviceArticle];
                if (!href) return;
                if (!/^\/articles\/[a-z0-9]+(?:-[a-z0-9]+)*\/$/.test(href)) throw new Error("Invalid article destination.");
                link.href = href;
                link.hidden = false;
            });
        } catch (error) {
            console.error("Service article links failed.", error);
            var status = document.getElementById("service-article-status");
            if (status) { status.hidden = false; status.textContent = "Article links are temporarily unavailable. Please visit Resources or contact us for help."; }
        }
    }
    return { services: services, destinations: destinations, load: load };
});
