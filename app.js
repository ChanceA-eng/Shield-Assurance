const SHIELD_STORAGE_KEYS = {
    siteContent: "shield-site-content",
    analytics: "shield-site-analytics",
    visitorDate: "shield-last-visitor-date",
    visitorGeo: "shield-visitor-geo"
};

const SHIELD_DEFAULT_CONTENT = {
    company: {
        officePhone: "520.783.6332",
        officePhoneLink: "+15207836332",
        supportEmail: "support@shield-assurance.com",
        azLicense: "3004255957",
        mailingAddress: "1718 E Speedway Blvd Tucson, AZ 85719 (mailing only)",
        linkedinUrl: "#",
        facebookUrl: "https://www.facebook.com/profile.php?id=61591935056930",
        instagramUrl: "https://www.instagram.com/shield_assurance/",
        threadsUrl: "#",
        googleBusinessUrl: "#",
        twitterUrl: "#"
    },
    agents: [
        {
            id: "leadership",
            name: "Agency Leadership",
            roleLabel: "Team Member",
            title: "Shield Assurance LLC",
            bio: "Shield Assurance LLC was founded with a straightforward mission: eliminate corporate red tape and provide Arizona families and business owners with transparent, responsive risk guidance.",
            image: ""
        }
    ],
    pages: {}
};

const SHIELD_DEFAULT_ANALYTICS = {
    pageViewsByDay: {},
    uniqueVisitorsByDay: {},
    pageViewsByPath: {},
    quoteClicksByLabel: {},
    insuranceLineClicks: {},
    formStartsById: {},
    formSubmissionsById: {},
    faqOpensByQuestion: {},
    pageTimeSecondsByPath: {},
    geographyByRegion: {},
    incompleteForms: [],
    geoIpLookupsByDay: {},
    lastUpdated: ""
};

const SHIELD_DEFAULT_ANALYTICS_CONFIG = {
    posthogApiKey: "",
    posthogApiHost: "https://us.i.posthog.com",
    clarityProjectId: "x2wyyrdpna"
};

const SHIELD_SOCIAL_DEFAULTS = {
    linkedin: SHIELD_DEFAULT_CONTENT.company.linkedinUrl,
    facebook: SHIELD_DEFAULT_CONTENT.company.facebookUrl,
    instagram: SHIELD_DEFAULT_CONTENT.company.instagramUrl,
    threads: SHIELD_DEFAULT_CONTENT.company.threadsUrl,
    twitter: SHIELD_DEFAULT_CONTENT.company.twitterUrl,
    googleBusiness: SHIELD_DEFAULT_CONTENT.company.googleBusinessUrl
};

const SHIELD_COMPANY_SELECTOR = "[data-site-phone-text], [data-site-phone-link], [data-site-email-text], [data-site-email-link], [data-site-az-license], [data-site-mailing-address], [data-site-linkedin-url], [data-site-facebook-url], [data-site-instagram-url], [data-site-threads-url], [data-site-twitter-url], [data-site-google-business-url]";
let siteContentCache = null;

const getAnalyticsConfig = () => {
    const raw = window.SHIELD_ANALYTICS_CONFIG;
    if (!raw || typeof raw !== "object") {
        return { ...SHIELD_DEFAULT_ANALYTICS_CONFIG };
    }

    return {
        ...SHIELD_DEFAULT_ANALYTICS_CONFIG,
        ...raw
    };
};

const createInitials = (name) => {
    const parts = String(name || "Shield Assurance")
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2);

    return (parts[0]?.[0] || "S") + (parts[1]?.[0] || "A");
};

const createPlaceholderImage = (name) => {
    const initials = createInitials(name);
    const svg = `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 320" role="img" aria-label="${initials}">
            <defs>
                <linearGradient id="g" x1="0" x2="1" y1="0" y2="1">
                    <stop offset="0%" stop-color="#0b1323" />
                    <stop offset="100%" stop-color="#0ea5e9" />
                </linearGradient>
            </defs>
            <rect width="320" height="320" rx="32" fill="url(#g)" />
            <text x="50%" y="54%" text-anchor="middle" dominant-baseline="middle" font-family="Sora, Arial, sans-serif" font-size="112" font-weight="700" fill="#ffffff">${initials}</text>
        </svg>`;

    return "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(svg);
};

const safeParse = (value, fallback) => {
    if (!value) {
        return fallback;
    }

    try {
        return JSON.parse(value);
    } catch (error) {
        return fallback;
    }
};

const deepClone = (value) => JSON.parse(JSON.stringify(value));

const isFormattedPhoneNumber = (value) => /^(?:\+?1[ .-]?)?(?:\(\d{3}\)|\d{3})[ .-]\d{3}[ .-]\d{4}$/.test(String(value || "").trim());

const escapeHtml = (value) => {
    return String(value || "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#39;");
};

const normalizeContent = (value) => {
    const merged = deepClone(SHIELD_DEFAULT_CONTENT);
    const company = value && typeof value === "object" ? value.company : null;
    const agents = value && typeof value === "object" ? value.agents : null;
    const pages = value && typeof value === "object" ? value.pages : null;
    const legalDocuments = value && typeof value === "object" ? value.legalDocuments : null;

    if (company && typeof company === "object") {
        merged.company = {
            ...merged.company,
            ...company
        };
    }

    for (const field of ["officePhone", "supportEmail", "azLicense", "mailingAddress"]) {
        const text = String(merged.company[field] || "").trim();
        merged.company[field] = text && text !== "Add in Admin" ? text : SHIELD_DEFAULT_CONTENT.company[field];
    }
    const phoneDigits = merged.company.officePhone.replace(/\D/g, "");
    merged.company.officePhoneLink = `+${phoneDigits.length === 10 ? "1" : ""}${phoneDigits}`;

    if (Array.isArray(agents) && agents.length > 0) {
        merged.agents = agents
            .map((agent, index) => ({
                id: String(agent.id || `agent-${index + 1}`),
                name: String(agent.name || "New Agent").trim(),
                roleLabel: String(agent.roleLabel || "Team Member").trim(),
                title: String(agent.title || "Insurance Advisor").trim(),
                bio: String(agent.bio || "").trim(),
                image: String(agent.image || "").trim()
            }))
            .filter((agent) => agent.name);
    }

    if (!Array.isArray(merged.agents) || merged.agents.length === 0) {
        merged.agents = deepClone(SHIELD_DEFAULT_CONTENT.agents);
    }

    if (pages && typeof pages === "object" && !Array.isArray(pages)) {
        merged.pages = Object.fromEntries(
            Object.entries(pages)
                .filter(([pagePath, overrides]) => (pagePath === "*" || pagePath.startsWith("/")) && overrides && typeof overrides === "object" && !Array.isArray(overrides))
                .map(([pagePath, overrides]) => [
                    pagePath,
                    Object.fromEntries(
                        Object.entries(overrides)
                            .filter(([selector, text]) => typeof selector === "string" && typeof text === "string" && !isFormattedPhoneNumber(text))
                            .map(([selector, text]) => [selector, text.slice(0, 10000)])
                    )
                ])
        );
    }

    if (Array.isArray(legalDocuments)) {
        merged.legalDocuments = legalDocuments
            .filter((document) => document && ["terms-of-use", "privacy-policy"].includes(document.slug))
            .map((document) => ({
                slug: document.slug,
                title: String(document.title || "").slice(0, 160),
                effectiveDate: String(document.effectiveDate || "").slice(0, 40),
                lastRevised: String(document.lastRevised || "").slice(0, 40),
                contentHtml: String(document.contentHtml || "").slice(0, 100000),
                pdfUrl: String(document.pdfUrl || "").slice(0, 2000)
            }));
    }

    return merged;
};

const loadSiteContent = () => {
    if (siteContentCache) return deepClone(siteContentCache);
    try {
        return normalizeContent(safeParse(localStorage.getItem(SHIELD_STORAGE_KEYS.siteContent), null));
    } catch (error) {
        console.warn("Could not read cached site content.", error);
        return normalizeContent(null);
    }
};

const saveSiteContent = (content) => {
    const normalized = normalizeContent(content);
    siteContentCache = normalized;
    try {
        localStorage.setItem(SHIELD_STORAGE_KEYS.siteContent, JSON.stringify(normalized));
    } catch (error) {
        console.warn("Could not cache site content; using published content for this visit.", error);
    }
    document.dispatchEvent(new CustomEvent("shield:content-updated", { detail: normalized }));
    return normalized;
};

const loadAnalytics = () => {
    const stored = safeParse(localStorage.getItem(SHIELD_STORAGE_KEYS.analytics), null);
    if (!stored || typeof stored !== "object") {
        return deepClone(SHIELD_DEFAULT_ANALYTICS);
    }

    return {
        ...deepClone(SHIELD_DEFAULT_ANALYTICS),
        ...stored,
        pageViewsByDay: { ...SHIELD_DEFAULT_ANALYTICS.pageViewsByDay, ...stored.pageViewsByDay },
        uniqueVisitorsByDay: { ...SHIELD_DEFAULT_ANALYTICS.uniqueVisitorsByDay, ...stored.uniqueVisitorsByDay },
        pageViewsByPath: { ...SHIELD_DEFAULT_ANALYTICS.pageViewsByPath, ...stored.pageViewsByPath },
        quoteClicksByLabel: { ...SHIELD_DEFAULT_ANALYTICS.quoteClicksByLabel, ...stored.quoteClicksByLabel },
        insuranceLineClicks: { ...SHIELD_DEFAULT_ANALYTICS.insuranceLineClicks, ...stored.insuranceLineClicks },
        formStartsById: { ...SHIELD_DEFAULT_ANALYTICS.formStartsById, ...stored.formStartsById },
        formSubmissionsById: { ...SHIELD_DEFAULT_ANALYTICS.formSubmissionsById, ...stored.formSubmissionsById },
        faqOpensByQuestion: { ...SHIELD_DEFAULT_ANALYTICS.faqOpensByQuestion, ...stored.faqOpensByQuestion },
        pageTimeSecondsByPath: { ...SHIELD_DEFAULT_ANALYTICS.pageTimeSecondsByPath, ...stored.pageTimeSecondsByPath },
        geographyByRegion: { ...SHIELD_DEFAULT_ANALYTICS.geographyByRegion, ...stored.geographyByRegion },
        incompleteForms: Array.isArray(stored.incompleteForms) ? stored.incompleteForms.slice(0, 50) : []
    };
};

const saveAnalytics = (analytics) => {
    const nextAnalytics = {
        ...deepClone(SHIELD_DEFAULT_ANALYTICS),
        ...analytics,
        lastUpdated: new Date().toISOString()
    };

    localStorage.setItem(SHIELD_STORAGE_KEYS.analytics, JSON.stringify(nextAnalytics));
    document.dispatchEvent(new CustomEvent("shield:analytics-updated", { detail: nextAnalytics }));
    return nextAnalytics;
};

const resetAnalytics = () => {
    localStorage.removeItem(SHIELD_STORAGE_KEYS.analytics);
    document.dispatchEvent(new CustomEvent("shield:analytics-updated", { detail: deepClone(SHIELD_DEFAULT_ANALYTICS) }));
};

const todayKey = () => new Date().toISOString().slice(0, 10);

const incrementBucket = (bucket, key) => {
    bucket[key] = (Number(bucket[key]) || 0) + 1;
};

const addBucketValue = (bucket, key, value) => {
    bucket[key] = (Number(bucket[key]) || 0) + Number(value || 0);
};

const normalizeInsuranceLine = (value) => {
    const normalized = String(value || "general").trim().toLowerCase();
    if (["auto", "fleet", "auto-fleet", "auto_fleet"].includes(normalized)) {
        return "auto-fleet";
    }
    if (["home", "property", "home-property", "homeowners", "personal"].includes(normalized)) {
        return "property";
    }
    if (["commercial", "business", "commercial-property"].includes(normalized)) {
        return "commercial";
    }
    return normalized || "general";
};

const normalizeArizonaZip = (value) => {
    const digits = String(value || "").replace(/\D/g, "").slice(0, 5);
    return digits;
};

const deriveArizonaRegion = (zip) => {
    const numeric = Number.parseInt(normalizeArizonaZip(zip), 10);
    if (!numeric) {
        return "Unknown";
    }
    if (numeric >= 85600 && numeric <= 85799) {
        return "Tucson Metro";
    }
    if (numeric >= 85000 && numeric <= 85399) {
        return "Phoenix Metro";
    }
    if ((numeric >= 85000 && numeric <= 86599) || (numeric >= 88900 && numeric <= 88999)) {
        return "Arizona Statewide";
    }
    return "Outside Arizona";
};

const normalizeUsStateCode = (value) => String(value || "").trim().toUpperCase();

const normalizeGeoLabel = (payload) => {
    const city = String(payload.city || payload.city_name || "").trim();
    const state = normalizeUsStateCode(payload.region_code || payload.region || payload.state || payload.regionCode || "");
    const country = String(payload.country_code || payload.country || "").trim().toUpperCase();
    const zip = normalizeArizonaZip(payload.postal || payload.zip || payload.postal_code || "");

    if (state === "AZ" && zip) {
        return deriveArizonaRegion(zip);
    }

    if (state === "AZ" && city) {
        const normalizedCity = city.toLowerCase();
        if (normalizedCity.includes("tucson")) {
            return "Tucson Metro";
        }
        if (normalizedCity.includes("phoenix") || normalizedCity.includes("mesa") || normalizedCity.includes("scottsdale")) {
            return "Phoenix Metro";
        }
        return "Arizona Statewide";
    }

    if (city && state) {
        return `${city}, ${state}`;
    }

    if (state && country === "US") {
        return state;
    }

    if (country) {
        return country;
    }

    return "Unknown";
};

const createGeoCachePayload = (label, source) => ({
    label,
    source,
    date: todayKey()
});

const loadCachedGeo = () => {
    const cached = safeParse(localStorage.getItem(SHIELD_STORAGE_KEYS.visitorGeo), null);
    if (!cached || typeof cached !== "object") {
        return null;
    }

    if (cached.date !== todayKey()) {
        return null;
    }

    if (!cached.label) {
        return null;
    }

    return cached;
};

const saveCachedGeo = (payload) => {
    localStorage.setItem(SHIELD_STORAGE_KEYS.visitorGeo, JSON.stringify(payload));
};

const fetchGeoPayload = async (url, transform) => {
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) {
        throw new Error("Geo service request failed.");
    }
    const data = await response.json();
    return transform(data);
};

const resolveVisitorRegionByIp = async () => {
    const firstProvider = async () => {
        return fetchGeoPayload("https://ipapi.co/json/", (data) => ({
            city: data.city,
            region_code: data.region_code,
            country_code: data.country_code,
            postal: data.postal
        }));
    };

    const secondProvider = async () => {
        return fetchGeoPayload("https://ipwho.is/", (data) => {
            if (data && data.success === false) {
                throw new Error("IP fallback provider failed.");
            }
            return {
                city: data.city,
                region_code: data.region_code,
                country_code: data.country_code,
                postal: data.postal
            };
        });
    };

    try {
        const payload = await firstProvider();
        return {
            label: normalizeGeoLabel(payload),
            source: "ipapi"
        };
    } catch (firstError) {
        const payload = await secondProvider();
        return {
            label: normalizeGeoLabel(payload),
            source: "ipwhois"
        };
    }
};

const upsertIncompleteForm = (entry) => {
    const analytics = loadAnalytics();
    const record = {
        id: String(entry.id || `partial-${Date.now()}`),
        createdAt: entry.createdAt || new Date().toISOString(),
        path: String(entry.path || window.location.pathname || "/"),
        formId: String(entry.formId || "consultation-form"),
        zipCode: normalizeArizonaZip(entry.zipCode),
        region: entry.region || deriveArizonaRegion(entry.zipCode),
        coverageType: normalizeInsuranceLine(entry.coverageType),
        fullName: String(entry.fullName || "").trim(),
        email: String(entry.email || "").trim(),
        phone: String(entry.phone || "").trim(),
        lastField: String(entry.lastField || "").trim(),
        completionPercent: Number(entry.completionPercent || 0),
        intakeRoute: normalizeInsuranceLine(entry.intakeRoute),
        status: "abandoned"
    };

    analytics.incompleteForms = [record, ...analytics.incompleteForms.filter((row) => row.id !== record.id)].slice(0, 50);
    if (record.region && record.region !== "Unknown") {
        incrementBucket(analytics.geographyByRegion, record.region);
    }
    saveAnalytics(analytics);
};

const markFormCompleted = (formId) => {
    const analytics = loadAnalytics();
    analytics.incompleteForms = analytics.incompleteForms.filter((row) => row.formId !== formId && row.id !== formId);
    saveAnalytics(analytics);
};

const sharedAnalyticsEvent = (type, detail) => {
    if (!window.__shieldAnalyticsConsent || document.body.getAttribute("data-skip-analytics") === "true"
        || /^\/admin(\/|$)/.test(window.location.pathname)) return;
    const eventTypes = {
        page_view: "page_view", time_on_page: "engagement", form_start: "form_start",
        review_start: "form_start", form_submit: "form_submit", review_submit_success: "form_submit",
        review_submit_error: "form_error", quote_click: "quote_click", line_click: "coverage_select",
        faq_open: "faq_open"
    };
    const eventType = eventTypes[type];
    if (!eventType) return;
    try {
        const backend = window.ShieldBackend;
        if (!backend || typeof backend.recordAnalyticsEvent !== "function") throw new Error("Shared analytics collection is unavailable.");
        const now = Date.now();
        let visitor = localStorage.getItem("shield-analytics-visitor");
        if (!visitor) {
            visitor = window.crypto.randomUUID();
            localStorage.setItem("shield-analytics-visitor", visitor);
        }
        let session = safeParse(sessionStorage.getItem("shield-analytics-session"), null);
        if (!session || now - session.updatedAt > 30 * 60 * 1000) {
            const params = new URLSearchParams(window.location.search);
            let referrer = "";
            if (document.referrer) {
                const ref = new URL(document.referrer);
                if (ref.hostname !== window.location.hostname) referrer = ref.hostname.replace(/^www\./, "");
            }
            const token = (value, limit) => String(value || "").replace(/[^a-zA-Z0-9._ -]/g, "").slice(0, limit);
            const search = /(^|\.)(google|bing|yahoo|duckduckgo)\./i.test(referrer);
            const social = /(^|\.)(facebook|instagram|linkedin|tiktok|youtube|pinterest|t|x)\.(com|co)$/i.test(referrer);
            const paid = params.has("gclid") || params.has("msclkid");
            session = {
                id: window.crypto.randomUUID(), updatedAt: now, seen: [],
                source: token(params.get("utm_source") || (paid ? (params.has("gclid") ? "google" : "bing") : referrer || "direct"), 80),
                medium: token(params.get("utm_medium") || (paid ? "cpc" : search ? "organic" : social ? "social" : referrer ? "referral" : "none"), 40),
                campaign: token(params.get("utm_campaign"), 100)
            };
        }
        session.updatedAt = now;
        const rawDetail = typeof detail === "string" ? detail : "";
        const formDetail = rawDetail.startsWith("personal-review:") ? "personal-review"
            : rawDetail.startsWith("business-review:") ? "business-review" : rawDetail;
        const label = eventType === "coverage_select" ? normalizeInsuranceLine(rawDetail).replace(/[^a-zA-Z0-9 +_-]/g, "").slice(0, 100)
            : eventType === "faq_open" ? rawDetail.replace(/[^a-zA-Z0-9 +_:-]/g, "").slice(0, 100)
            : ["form_start", "form_submit", "form_error"].includes(eventType) ? formDetail.replace(/[^a-zA-Z0-9_:-]/g, "").slice(0, 100) : "";
        const dedupeKey = `${eventType}:${label}`;
        if (["form_start", "form_submit"].includes(eventType) && session.seen.includes(dedupeKey)) return;
        if (["form_start", "form_submit"].includes(eventType)) session.seen.push(dedupeKey);
        sessionStorage.setItem("shield-analytics-session", JSON.stringify(session));
        const geo = loadCachedGeo();
        const geoLabel = geo ? String(geo.label) : "Unknown";
        const region = /tucson/i.test(geoLabel) ? "Tucson" : /phoenix/i.test(geoLabel) ? "Phoenix"
            : /outside arizona/i.test(geoLabel) ? "Outside Arizona"
            : /arizona|^AZ$|other az/i.test(geoLabel) ? "Other Arizona" : "Unknown";
        const width = window.screen.width;
        const seconds = eventType === "engagement" ? Math.min(60, Math.max(0, Math.round(Number(detail && detail.seconds) || 0))) : 0;
        const event = {
            id: window.crypto.randomUUID(), consent: true, visitor_id: visitor, session_id: session.id,
            event_type: eventType, path: window.location.pathname.slice(0, 240),
            source: session.source || "direct", medium: session.medium || "none", campaign: session.campaign,
            device: width < 768 ? "Mobile" : width < 1024 ? "Tablet" : "Desktop",
            region, detail: label, seconds
        };
        void backend.recordAnalyticsEvent(event).catch((error) => console.warn("Shared analytics event was not saved.", error));
    } catch (error) {
        console.warn("Shared analytics collection failed.", error);
    }
};

const trackAnalyticsEvent = (type, detail) => {
    if (!window.__shieldAnalyticsConsent || document.body.getAttribute("data-skip-analytics") === "true") return;
    sharedAnalyticsEvent(type, detail);
    const analytics = loadAnalytics();
    const dateKey = todayKey();

    if (type === "page_view") {
        incrementBucket(analytics.pageViewsByDay, dateKey);
        incrementBucket(analytics.pageViewsByPath, detail || window.location.pathname || "unknown");
    }

    if (type === "unique_visit") {
        incrementBucket(analytics.uniqueVisitorsByDay, dateKey);
    }

    if (type === "quote_click") {
        incrementBucket(analytics.quoteClicksByLabel, detail || "General Quote CTA");
    }

    if (type === "line_click") {
        incrementBucket(analytics.insuranceLineClicks, normalizeInsuranceLine(detail || "general"));
    }

    if (type === "form_start") {
        incrementBucket(analytics.formStartsById, detail || "consultation-form");
    }

    if (type === "form_submit") {
        incrementBucket(analytics.formSubmissionsById, detail || "consultation-form");
    }

    if (type === "faq_open") {
        incrementBucket(analytics.faqOpensByQuestion, detail || "unknown-question");
    }

    if (type === "time_on_page") {
        const payload = detail && typeof detail === "object" ? detail : {};
        addBucketValue(analytics.pageTimeSecondsByPath, payload.path || window.location.pathname || "/", payload.seconds || 0);
    }

    if (type === "geo_region") {
        incrementBucket(analytics.geographyByRegion, detail || "Unknown");
    }

    if (type === "geo_ip_lookup") {
        incrementBucket(analytics.geoIpLookupsByDay, dateKey);
    }

    saveAnalytics(analytics);
    captureExternalAnalyticsEvent(type, detail);
};

const initializeThirdPartyAnalytics = async () => {
    if (!window.__shieldAnalyticsConsent || document.body.getAttribute("data-skip-analytics") === "true") {
        return;
    }

    if (window.__shieldThirdPartyInitialized) {
        return;
    }

    window.__shieldThirdPartyInitialized = true;
    const config = getAnalyticsConfig();
    const posthogApiKey = String(config.posthogApiKey || "").trim();
    if (!posthogApiKey) {
        return;
    }

    const loadPosthog = () => {
        return new Promise((resolve, reject) => {
            if (window.posthog && typeof window.posthog.init === "function") {
                resolve(window.posthog);
                return;
            }

            if (!window.posthog || !Array.isArray(window.posthog)) {
                const posthogQueue = [];
                window.posthog = posthogQueue;
                posthogQueue._i = [];
                posthogQueue.__SV = 1;
                posthogQueue.init = function (token, options, name) {
                    const target = name ? (window.posthog[name] = []) : posthogQueue;
                    target.people = target.people || [];

                    const methods = [
                        "capture",
                        "identify",
                        "alias",
                        "register",
                        "unregister",
                        "set_config",
                        "reset",
                        "group",
                        "setPersonProperties"
                    ];

                    const createMethod = (collection, methodName) => {
                        collection[methodName] = function () {
                            collection.push([methodName].concat(Array.prototype.slice.call(arguments, 0)));
                        };
                    };

                    methods.forEach((methodName) => createMethod(target, methodName));
                    posthogQueue._i.push([token, options, name]);
                };
            }

            const existing = document.getElementById("shield-posthog-array-script");
            if (existing) {
                existing.addEventListener("load", () => resolve(window.posthog));
                existing.addEventListener("error", () => reject(new Error("PostHog script failed to load.")));
                return;
            }

            const script = document.createElement("script");
            script.id = "shield-posthog-array-script";
            script.async = true;
            script.src = "https://us.i.posthog.com/static/array.js";
            script.onload = () => resolve(window.posthog);
            script.onerror = () => reject(new Error("PostHog script failed to load."));
            document.head.appendChild(script);
        });
    };

    try {
        const posthog = await loadPosthog();
        if (!posthog || typeof posthog.init !== "function") {
            return;
        }

        if (!window.__shieldPosthogInitialized) {
            posthog.init(posthogApiKey, {
                api_host: String(config.posthogApiHost || SHIELD_DEFAULT_ANALYTICS_CONFIG.posthogApiHost),
                capture_pageview: false,
                autocapture: true,
                persistence: "localStorage+cookie",
                loaded: (instance) => {
                    instance.register({
                        app: "shieldassurance-site"
                    });
                }
            });
            window.__shieldPosthogInitialized = true;
        }
    } catch (error) {
        console.warn("PostHog initialization skipped.", error);
    }
};

const captureExternalAnalyticsEvent = (type, detail) => {
    if (!window.__shieldAnalyticsConsent || document.body.getAttribute("data-skip-analytics") === "true") {
        return;
    }

    if (!window.posthog || typeof window.posthog.capture !== "function") {
        return;
    }

    const eventNameMap = {
        page_view: "shield_page_view",
        unique_visit: "shield_unique_visit",
        quote_click: "shield_quote_click",
        line_click: "shield_line_click",
        form_start: "shield_form_start",
        form_submit: "shield_form_submit",
        time_on_page: "shield_time_on_page",
        geo_region: "shield_geo_region",
        geo_ip_lookup: "shield_geo_ip_lookup"
    };

    const eventName = eventNameMap[type] || `shield_${String(type || "event")}`;
    try {
        window.posthog.capture(eventName, {
            path: window.location.pathname || "/",
            detail: detail || ""
        });
    } catch (error) {
        console.warn("PostHog capture failed.", error);
    }
};

const initializeIpGeoAnalytics = async () => {
    if (!window.__shieldAnalyticsConsent || document.body.getAttribute("data-skip-analytics") === "true") {
        return;
    }

    const cached = loadCachedGeo();
    if (cached) {
        trackAnalyticsEvent("geo_region", cached.label);
        return;
    }

    try {
        const resolved = await resolveVisitorRegionByIp();
        if (!resolved || !resolved.label || resolved.label === "Unknown") {
            return;
        }

        saveCachedGeo(createGeoCachePayload(resolved.label, resolved.source));
        trackAnalyticsEvent("geo_region", resolved.label);
        trackAnalyticsEvent("geo_ip_lookup");
    } catch (error) {
        console.warn("IP geo lookup failed.", error);
    }
};

const initializeFormAnalytics = () => {
    if (!window.__shieldAnalyticsConsent || document.body.getAttribute("data-skip-analytics") === "true") {
        return;
    }

    document.querySelectorAll("form:not([data-manual-form-analytics])").forEach((form, formIndex) => {
        const fields = Array.from(form.querySelectorAll("input, select, textarea")).filter((field) => {
            if (!(field instanceof HTMLElement)) {
                return false;
            }
            return field.getAttribute("type") !== "hidden" && field.getAttribute("name") !== "bot-field";
        });

        if (fields.length === 0) {
            return;
        }

        const formId = form.id || form.getAttribute("name") || `form-${formIndex + 1}`;
        let started = false;
        let submitted = false;
        let lastField = "";

        const snapshot = () => {
            const byName = (selector) => form.querySelector(selector);
            const getValue = (selector) => {
                const field = byName(selector);
                return field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement
                    ? String(field.value || "").trim()
                    : "";
            };
            const completed = fields.filter((field) => {
                const value = "value" in field ? String(field.value || "").trim() : "";
                return Boolean(value);
            }).length;
            const percent = fields.length > 0 ? Math.round((completed / fields.length) * 100) : 0;
            const coverageValue = getValue("#coverage-type") || getValue("[name='coverage_type']") || getValue("#intake-route") || "general";
            const zipValue = getValue("#zip-code") || getValue("[name='zip_code']") || getValue("#zip-input") || "";

            return {
                id: formId,
                formId,
                path: window.location.pathname || "/",
                createdAt: new Date().toISOString(),
                fullName: getValue("#full-name") || getValue("[name='full_name']"),
                email: getValue("#email") || getValue("[name='email']"),
                phone: getValue("#phone") || getValue("[name='phone']"),
                zipCode: zipValue,
                region: deriveArizonaRegion(zipValue),
                coverageType: coverageValue,
                intakeRoute: getValue("#intake-route") || coverageValue,
                lastField,
                completionPercent: percent
            };
        };

        fields.forEach((field) => {
            field.addEventListener("focus", () => {
                if (!started) {
                    started = true;
                    trackAnalyticsEvent("form_start", formId);
                }
                lastField = field.getAttribute("name") || field.id || "field";
            });

            field.addEventListener("input", () => {
                if (!started) {
                    started = true;
                    trackAnalyticsEvent("form_start", formId);
                }
                lastField = field.getAttribute("name") || field.id || "field";
            });

        });

        form.addEventListener("submit", () => {
            const data = snapshot();
            submitted = true;
            if (data.zipCode) {
                trackAnalyticsEvent("geo_region", data.region);
            }
            trackAnalyticsEvent("form_submit_attempt", formId);
            markFormCompleted(formId);
        });

        window.addEventListener("beforeunload", () => {
            if (!started || submitted) {
                return;
            }
            const data = snapshot();
            if (!data.zipCode && !data.email && !data.phone && !data.fullName) {
                return;
            }
            upsertIncompleteForm(data);
        });
    });
};

const applyText = (selector, value) => {
    document.querySelectorAll(selector).forEach((node) => {
        node.textContent = value;
    });
};

const applyLink = (selector, href, textValue) => {
    document.querySelectorAll(selector).forEach((node) => {
        if (!(node instanceof HTMLAnchorElement)) {
            return;
        }

        node.href = href;
        if (textValue) {
            node.textContent = textValue;
        }
    });
};

const websiteContentOwners = [
    { selector: SHIELD_COMPANY_SELECTOR + ", [data-agent-grid]", label: "Agency Settings", panel: "agency-settings" },
    { selector: "#legal-title, #legal-body, #legal-dates, #legal-pdf, #legal-status", label: "Agency Settings", panel: "agency-settings" },
    { selector: "#article-card-grid, #article-detail, #article-results-count, #article-list-status, #article-pagination", label: "Article Studio", panel: "article-studio" },
    { selector: "#resources-sections, #resources-count, #resources-status", label: "Resources / Article Studio", panel: "resources" },
    { selector: "[data-service-article]", label: "Article Studio", panel: "article-studio" },
    { selector: "#carrier-display-card", label: "Carrier directory / Integrations", panel: "integrations" }
];

const getWebsiteContentOwner = (element) => websiteContentOwners.find(({ selector }) => element.closest(selector)) || null;

const validateWebsiteAttribute = (attribute, value) => {
    if (!["href", "src"].includes(attribute)) return true;
    const text = String(value || "").trim();
    if (!text || /[\\\u0000-\u0020]/.test(text) || text.startsWith("//")) return false;
    if (attribute === "href" && /^(#[^\s]*|mailto:[^<>\s]+|tel:\+?[\d().-]+)$/i.test(text)) return true;
    try {
        const url = new URL(text, window.location.origin || "https://www.shield-assurance.com");
        return ["https:", "http:"].includes(url.protocol);
    } catch {
        return false;
    }
};

const websiteImageOriginals = new WeakMap();
const applyWebsiteAttribute = (element, attribute, value) => {
    if (!validateWebsiteAttribute(attribute, value)) throw new Error(`Invalid ${attribute} destination.`);
    if (attribute === "src" && element.tagName === "IMG") {
        if (!websiteImageOriginals.has(element)) {
            const nodes = [element, ...Array.from(element.closest("picture")?.querySelectorAll("source") || [])];
            websiteImageOriginals.set(element, { src: element.getAttribute("src"), nodes: nodes.map(node => ({ node, srcset: node.getAttribute("srcset") })) });
        }
        const original = websiteImageOriginals.get(element);
        original.nodes.forEach(({ node, srcset }) => {
            if (value === original.src && srcset !== null) node.setAttribute("srcset", srcset);
            else node.removeAttribute("srcset");
        });
    }
    element.setAttribute(attribute, value);
};

const applyPageTextOverride = (targetDocument, key, value) => {
    const attributeMatch = String(key).match(/^(.*)::attr\((placeholder|value|alt|aria-label|title|href|src|data-website-image-removed)\)$/);
    const textMatch = String(key).match(/^(.*)::text\((\d+)\)$/);
    const selector = (attributeMatch || textMatch || [])[1] || key;
    try {
        const target = targetDocument.querySelector(selector);
        if (!target) return;
        if (target.closest(SHIELD_COMPANY_SELECTOR) || target.querySelector(SHIELD_COMPANY_SELECTOR)) return;
        if (getWebsiteContentOwner(target)) return;
        if (attributeMatch) {
            const attribute = attributeMatch[2];
            if ((attribute === "href" && target.tagName !== "A") || (attribute === "src" && target.tagName !== "IMG")) return;
            applyWebsiteAttribute(target, attribute, value);
            return;
        }
        if (textMatch) {
            const nodes = Array.from(target.childNodes).filter((node) => node.nodeType === Node.TEXT_NODE);
            if (nodes[Number(textMatch[2])]) nodes[Number(textMatch[2])].nodeValue = value;
            return;
        }
        target.textContent = value;
    } catch (error) {
        console.warn("Website content override could not be applied.", key, error);
    }
};

const normalizeSocialUrl = (platform, value, fallbackUrl) => {
    const raw = String(value || "").trim();
    if (raw === "#") return "#";
    if (!raw) {
        return String(fallbackUrl || "").trim() || "#";
    }

    if (/^https?:\/\//i.test(raw)) {
        return raw;
    }

    if (/^www\./i.test(raw)) {
        return `https://${raw}`;
    }

    if (platform === "instagram") {
        const handle = raw.replace(/^@/, "").replace(/^instagram\.com\//i, "").replace(/^www\.instagram\.com\//i, "").split(/[/?#]/)[0].trim();
        if (handle && !handle.includes(" ")) {
            return `https://www.instagram.com/${handle}/`;
        }
    }

    if (platform === "threads") {
        const handle = raw.replace(/^@/, "").replace(/^threads\.net\/@/i, "").replace(/^www\.threads\.net\/@/i, "").split(/[/?#]/)[0].trim();
        if (handle && !handle.includes(" ")) {
            return `https://www.threads.net/@${handle}`;
        }
    }

    if (platform === "facebook") {
        const handle = raw.replace(/^@/, "").replace(/^facebook\.com\//i, "").replace(/^www\.facebook\.com\//i, "").split(/[/?#]/)[0].trim();
        if (handle && !handle.includes(" ")) {
            return `https://www.facebook.com/${handle}`;
        }
    }

    if (platform === "linkedin") {
        const cleaned = raw.replace(/^linkedin\.com\//i, "").replace(/^www\.linkedin\.com\//i, "").trim();
        if (!cleaned.includes(" ")) {
            if (cleaned.startsWith("company/") || cleaned.startsWith("in/")) {
                return `https://www.linkedin.com/${cleaned.replace(/^\/+/, "")}`;
            }
            return `https://www.linkedin.com/company/${cleaned.replace(/^\/+/, "")}/`;
        }
    }

    if (platform === "twitter") {
        const handle = raw.replace(/^@/, "").replace(/^x\.com\//i, "").replace(/^twitter\.com\//i, "").replace(/^www\.(x|twitter)\.com\//i, "").split(/[/?#]/)[0].trim();
        if (handle && !handle.includes(" ")) {
            return `https://x.com/${handle}`;
        }
    }

    if (/^[\w.-]+\.[a-z]{2,}(?:\/.*)?$/i.test(raw)) {
        return `https://${raw}`;
    }

    return String(fallbackUrl || "").trim() || "#";
};

const toggleLinkVisibility = (selector, href) => {
    document.querySelectorAll(selector).forEach((node) => {
        if (!(node instanceof HTMLAnchorElement)) {
            return;
        }

        const shouldHide = !href || href === "#";
        node.href = href || "#";
        node.classList.toggle("hidden", shouldHide);
    });
};

const renderAgentProfiles = (agents) => {
    const container = document.querySelector("[data-agent-grid]");
    if (!container) {
        return;
    }

    const list = Array.isArray(agents) && agents.length > 0 ? agents : SHIELD_DEFAULT_CONTENT.agents;

    container.innerHTML = list
        .map((agent) => {
            const name = String(agent.name || "Insurance Advisor").trim();
            const roleLabel = String(agent.roleLabel || "Team Member").trim();
            const title = String(agent.title || agent.agentTitle || "Shield Assurance LLC").trim();
            const bio = String(agent.bio || "Trusted guidance rooted in accountability and responsive service.").trim();
            const image = /^data:image\//.test(agent.image) || /^https?:\/\//.test(agent.image)
                ? agent.image
                : createPlaceholderImage(name);
            const safeName = escapeHtml(name);
            const safeRoleLabel = escapeHtml(roleLabel);
            const safeTitle = escapeHtml(title);
            const safeBio = escapeHtml(bio);

            return `
                <article class="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
                    <div class="flex flex-col gap-5 md:flex-row md:items-start">
                        <img src="${image}" alt="${safeName}" class="h-40 w-40 rounded-2xl object-cover border border-slate-200 bg-slate-100" loading="lazy">
                        <div class="space-y-3">
                            <div>
                                <p class="text-xs font-bold uppercase tracking-[0.25em] text-sky-600">${safeRoleLabel}</p>
                                <h3 class="display-font mt-2 text-2xl font-bold text-slate-900">${safeName}</h3>
                                <p class="text-sm font-semibold uppercase tracking-[0.25em] text-slate-500">${safeTitle}</p>
                            </div>
                            <p class="text-sm leading-relaxed text-slate-600">${safeBio}</p>
                        </div>
                    </div>
                </article>`;
        })
        .join("");
};

const applySiteContent = () => {
    const content = loadSiteContent();
    const { company, agents } = content;
    const phoneLink = `tel:${company.officePhoneLink}`;
    const emailLink = `mailto:${company.supportEmail}`;

    applyText("[data-site-phone-text]", company.officePhone);
    applyText("[data-site-email-text]", company.supportEmail);
    applyText("[data-site-az-license]", company.azLicense);
    applyText("[data-site-mailing-address]", company.mailingAddress);
    applyLink("[data-site-phone-link]", phoneLink);
    applyLink("[data-site-email-link]", emailLink);
    toggleLinkVisibility(
        "[data-site-linkedin-url]",
        normalizeSocialUrl("linkedin", company.linkedinUrl, SHIELD_SOCIAL_DEFAULTS.linkedin)
    );
    toggleLinkVisibility(
        "[data-site-facebook-url]",
        normalizeSocialUrl("facebook", company.facebookUrl, SHIELD_SOCIAL_DEFAULTS.facebook)
    );
    toggleLinkVisibility(
        "[data-site-instagram-url]",
        normalizeSocialUrl("instagram", company.instagramUrl, SHIELD_SOCIAL_DEFAULTS.instagram)
    );
    toggleLinkVisibility(
        "[data-site-threads-url]",
        normalizeSocialUrl("threads", company.threadsUrl, SHIELD_SOCIAL_DEFAULTS.threads)
    );
    toggleLinkVisibility(
        "[data-site-twitter-url]",
        normalizeSocialUrl("twitter", company.twitterUrl, SHIELD_SOCIAL_DEFAULTS.twitter)
    );
    toggleLinkVisibility(
        "[data-site-google-business-url]",
        normalizeSocialUrl("googleBusiness", company.googleBusinessUrl, SHIELD_SOCIAL_DEFAULTS.googleBusiness)
    );

    document.querySelectorAll("footer p").forEach((paragraph) => {
        const text = String(paragraph.textContent || "").trim();
        if (/^Arizona Property and Casualty License:/i.test(text) && !paragraph.querySelector("[data-site-az-license]")) {
            paragraph.innerHTML = `Arizona Property and Casualty License: <span class="text-slate-400" data-site-az-license>${escapeHtml(company.azLicense)}</span>`;
        }

        if ((text.includes("(mailing only)") || /^\d{1,6}\s+.+\b(?:St|Street|Ave|Avenue|Blvd|Boulevard|Rd|Road|Dr|Drive|Way|Ln|Lane)\b/i.test(text)) && !paragraph.querySelector("[data-site-mailing-address]")) {
            paragraph.replaceChildren(document.createElement("span"));
            paragraph.firstElementChild.dataset.siteMailingAddress = "";
            paragraph.firstElementChild.textContent = company.mailingAddress;
        }
    });

    document.querySelectorAll("[data-site-phone-link]").forEach((node) => {
        if (!(node instanceof HTMLAnchorElement)) {
            return;
        }

        if (node.querySelector("[data-site-phone-text]")) {
            return;
        }

        const plainText = String(node.textContent || "").trim();
        if (!plainText || /^call\s+/i.test(plainText)) {
            return;
        }

        node.textContent = company.officePhone;
    });

    document.querySelectorAll("[data-site-email-link]").forEach((node) => {
        if (!(node instanceof HTMLAnchorElement)) {
            return;
        }

        if (node.querySelector("[data-site-email-text]")) {
            return;
        }

        node.textContent = company.supportEmail;
    });

    document.querySelectorAll('script[type="application/ld+json"]').forEach((script) => {
        const schema = safeParse(script.textContent, null);
        if (!schema || typeof schema !== "object") return;
        const entities = Array.isArray(schema) ? schema : [schema, ...(Array.isArray(schema["@graph"]) ? schema["@graph"] : [])];
        entities.forEach((entity) => {
            if (!entity || entity.name !== "Shield Assurance LLC") return;
            const types = Array.isArray(entity["@type"]) ? entity["@type"] : [entity["@type"]];
            if (!types.some((type) => type === "InsuranceAgency" || type === "LocalBusiness")) return;
            entity.telephone = company.officePhoneLink;
            entity.email = company.supportEmail;
            entity.sameAs = ["linkedin", "facebook", "instagram", "threads", "twitter", "googleBusiness"]
                .map((platform) => normalizeSocialUrl(platform, company[`${platform}Url`], "#"))
                .filter((url) => url !== "#");
        });
        script.textContent = JSON.stringify(schema);
    });

    renderAgentProfiles(agents);

    const globalOverrides = content.pages && content.pages["*"];
    const isQuotePage = /^\/(get-a-quote|quote)(\/|$)/.test(window.location.pathname);
    if (globalOverrides && typeof globalOverrides === "object") {
        Object.entries(globalOverrides).forEach(([selector, text]) => {
            if (typeof text !== "string" || (isQuotePage && selector.startsWith("#site-header"))) return;
            applyPageTextOverride(document, selector, text);
        });
    }

    const pageOverrides = content.pages && content.pages[window.location.pathname];
    if (pageOverrides && typeof pageOverrides === "object") {
        Object.entries(pageOverrides).forEach(([selector, text]) => {
            if (typeof text === "string") applyPageTextOverride(document, selector, text);
        });
    }
};

document.addEventListener("shield:content-updated", () => applySiteContent());
window.addEventListener("storage", (event) => {
    if (event.key === SHIELD_STORAGE_KEYS.siteContent) {
        siteContentCache = null;
        applySiteContent();
    } else if (event.key === SHIELD_CONSENT_KEY) {
        applyCookieConsent(event.newValue);
    }
});

const syncSiteContentFromBackend = async () => {
    const backend = window.ShieldBackend;
    if (!backend || !backend.isConfigured || typeof backend.getSiteContent !== "function") {
        return;
    }

    try {
        const payload = await backend.getSiteContent();
        if (!payload) {
            return;
        }

        saveSiteContent(payload);
    } catch (error) {
        console.warn("Could not sync site content from backend.", error);
    }
};

const initializeAnalytics = () => {
    if (!window.__shieldAnalyticsConsent || document.body.getAttribute("data-skip-analytics") === "true") {
        return;
    }

    trackAnalyticsEvent("page_view", window.location.pathname || "index.html");

    if (localStorage.getItem(SHIELD_STORAGE_KEYS.visitorDate) !== todayKey()) {
        localStorage.setItem(SHIELD_STORAGE_KEYS.visitorDate, todayKey());
        trackAnalyticsEvent("unique_visit");
    }

    document.querySelectorAll("[data-analytics-quote]").forEach((node) => {
        node.addEventListener("click", () => {
            trackAnalyticsEvent("quote_click", node.getAttribute("data-analytics-quote") || node.textContent.trim());
        });
    });

    document.querySelectorAll("[data-intake-route]").forEach((node) => {
        node.addEventListener("click", () => {
            trackAnalyticsEvent("line_click", node.getAttribute("data-intake-route") || "general");
        });
    });
};

window.ShieldSite = {
    companySelector: SHIELD_COMPANY_SELECTOR,
    getWebsiteContentOwner,
    validateWebsiteAttribute,
    applyWebsiteAttribute,
    loadSiteContent,
    saveSiteContent,
    loadLegalDocuments: () => loadSiteContent().legalDocuments || [],
    saveLegalDocuments: (documents) => saveSiteContent({ ...loadSiteContent(), legalDocuments: documents }).legalDocuments,
    loadAnalytics,
    saveAnalytics,
    resetAnalytics,
    createPlaceholderImage,
    trackAnalyticsEvent
};

// Shared site chrome: one header and call button everywhere except the quote and admin pages.
const initializeUniversalChrome = () => {
    const path = window.location.pathname;
    if (/^\/admin(\/|$)/.test(path)) {
        return;
    }

    const header = document.getElementById("site-header");
    if (header && !/^\/(get-a-quote|quote)(\/|$)/.test(path)) {
        const navLink = (href, label, forceActive) => {
            const active = forceActive || path.startsWith(href.replace(/\/$/, ""));
            return `<a href="${href}" class="${active ? "text-shieldBlue" : "hover:text-shieldBlue"}">${label}</a>`;
        };
        const mobileLink = (href, label) => `<a href="${href}" class="rounded-md px-2 py-2 hover:bg-slate-100">${label}</a>`;
        const template = document.createElement("template");
        template.innerHTML = `<header id="site-header" class="fixed inset-x-0 top-0 z-50 bg-white/85 backdrop-blur-md border-b border-slate-200/70">
            <nav class="mx-auto flex max-w-7xl items-center justify-between px-6 py-3 lg:px-8">
                <a href="/" class="flex items-center gap-3" aria-label="Shield Assurance home">
                    <span class="grid h-10 w-10 place-content-center rounded-xl bg-shieldNavy text-white"><i data-lucide="shield-check" class="h-5 w-5" aria-hidden="true"></i></span>
                    <span class="display-font text-lg font-extrabold tracking-tight text-slate-900">Shield Assurance <span class="text-shieldBlue">LLC</span></span>
                </a>
                <div class="hidden items-center gap-7 text-sm font-semibold text-slate-700 md:flex">
                    ${navLink("/services/", "Services")}${navLink("/resources/", "Resources", /^\/(resources|articles)(\/|$)/.test(path))}${navLink("/about/", "About")}${navLink("/claims/", "Claims")}
                    <a href="https://customerservice.agentinsure.com/EzLynxCustomerService/web/shieldassurance/account/login" target="_blank" rel="noopener noreferrer" class="rounded-lg bg-shieldNavy px-4 py-2 text-white">Client Portal ↗</a>
                    <a href="/get-a-quote/" data-analytics-quote="Header Quote CTA" class="btn-client-portal">Get a Quote</a>
                </div>
                <button id="mobile-menu-toggle" class="md:hidden text-slate-700 hover:text-slate-900 focus:outline-none ml-4" aria-label="Toggle menu" aria-expanded="false" aria-controls="mobile-menu">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" class="w-6 h-6"><path stroke-linecap="round" stroke-linejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" /></svg>
                </button>
            </nav>
            <div id="mobile-menu" class="hidden border-t border-slate-200 bg-white px-6 py-4 md:hidden"><div class="grid gap-2 text-sm font-semibold text-slate-700">${mobileLink("/services/", "Services")}${mobileLink("/resources/", "Resources")}${mobileLink("/about/", "About")}${mobileLink("/claims/", "Claims")}${mobileLink("/get-a-quote/", "Get a Quote")}</div></div>
        </header>`;
        header.replaceWith(template.content.firstElementChild);
    }

    if (!document.body.hasAttribute("data-suppress-floating-call") && !document.querySelector(".floating-call-btn")) {
        const call = document.createElement("a");
        call.href = `tel:${loadSiteContent().company.officePhoneLink}`;
        call.className = "floating-call-btn";
        call.setAttribute("data-site-phone-link", "");
        call.setAttribute("aria-label", "Call Us Now");
        call.innerHTML = '<i data-lucide="phone" aria-hidden="true"></i><span>Call Us Now</span>';
        document.body.appendChild(call);
    }
};

const initializeLegalFooterLinks = () => {
    if (/^\/admin(\/|$)/.test(window.location.pathname)) return;
    document.querySelectorAll("footer").forEach((footer) => {
        if (footer.querySelector('a[href="/terms-of-use/"]') && footer.querySelector('a[href="/privacy-policy/"]')) return;
        const nav = document.createElement("nav");
        nav.className = "site-legal-links";
        nav.setAttribute("aria-label", "Legal and account links");
        [["/terms-of-use/", "Terms of Use"], ["/privacy-policy/", "Privacy Policy"]].forEach(([href, label]) => {
            const link = document.createElement("a");
            link.href = href;
            link.textContent = label;
            nav.appendChild(link);
        });
        footer.appendChild(nav);
    });
};

const initializeCallButtonAvoidance = () => {
    const button = document.querySelector(".floating-call-btn");
    if (!button || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;

    let pointer = null;
    let pointerPinned = false;
    let releaseTimer = 0;
    let anchorRect = button.getBoundingClientRect();

    window.addEventListener("resize", () => {
        if (!button.classList.contains("is-tucked")) anchorRect = button.getBoundingClientRect();
    }, { passive: true });

    const updatePosition = () => {
        if (!pointer) return;
        const gapX = Math.max(anchorRect.left - pointer.x, 0, pointer.x - anchorRect.right);
        const gapY = Math.max(anchorRect.top - pointer.y, 0, pointer.y - anchorRect.bottom);
        const distance = Math.hypot(gapX, gapY);
        if (distance > 170) {
            pointerPinned = false;
            button.classList.remove("is-tucked");
        } else if (distance < 88 && !pointerPinned && !button.matches(":focus")) {
            button.classList.add("is-tucked");
        }
    };

    document.addEventListener("pointermove", (event) => {
        if (event.pointerType !== "mouse") return;
        pointer = { x: event.clientX, y: event.clientY };
        if (button.contains(event.target)) {
            pointerPinned = true;
            button.classList.remove("is-tucked");
            return;
        }
        updatePosition();
    }, { passive: true });

    button.addEventListener("pointerenter", () => {
        window.clearTimeout(releaseTimer);
        pointerPinned = true;
        button.classList.remove("is-tucked");
    });

    button.addEventListener("pointerleave", () => {
        releaseTimer = window.setTimeout(() => {
            pointerPinned = false;
            updatePosition();
        }, 700);
    });

    button.addEventListener("focus", () => {
        pointerPinned = true;
        button.classList.remove("is-tucked");
    });

    button.addEventListener("blur", () => {
        pointerPinned = false;
        updatePosition();
    });
};

const SHIELD_CONSENT_KEY = "shield_cookie_consent_v1";
window.__shieldAnalyticsConsent = false;

const initializeClarityAnalytics = () => {
    if (!window.__shieldAnalyticsConsent || window.__shieldClarityInitialized || document.body.getAttribute("data-skip-analytics") === "true") {
        return;
    }

    const projectId = String(getAnalyticsConfig().clarityProjectId || "").trim();
    if (!projectId) return;

    window.__shieldClarityInitialized = true;
    window.clarity = window.clarity || function () {
        (window.clarity.q = window.clarity.q || []).push(arguments);
    };
    window.clarity("consent", true);

    const script = document.createElement("script");
    script.async = true;
    script.src = `https://www.clarity.ms/tag/${encodeURIComponent(projectId)}`;
    script.onerror = () => {
        window.__shieldClarityInitialized = false;
        console.warn("Clarity initialization skipped.");
    };
    document.head.appendChild(script);
};

const initializeAnalyticsSuite = () => {
    if (!window.__shieldAnalyticsConsent || window.__shieldAnalyticsInitialized || document.body.getAttribute("data-skip-analytics") === "true") {
        return;
    }

    window.__shieldAnalyticsInitialized = true;
    initializeClarityAnalytics();
    void initializeThirdPartyAnalytics();
    initializeAnalytics();
    initializeFormAnalytics();
    void initializeIpGeoAnalytics();
};

const applyCookieConsent = (choice) => {
    const accepted = choice === "accepted";
    window.__shieldAnalyticsConsent = accepted;
    document.dispatchEvent(new CustomEvent("shield:consent-updated", { detail: { analytics: accepted } }));
    if (!accepted) {
        try {
            localStorage.removeItem("shield-analytics-visitor");
            sessionStorage.removeItem("shield-analytics-session");
        } catch (error) {
            console.warn("Could not clear analytics identifiers after consent was declined.", error);
        }
    }
    try {
        if (window.posthog && typeof window.posthog.opt_in_capturing === "function") {
            if (accepted) window.posthog.opt_in_capturing();
            else window.posthog.opt_out_capturing();
        }
        if (typeof window.clarity === "function") {
            window.clarity("consent", accepted);
        }
    } catch (_) {}
    if (accepted) initializeAnalyticsSuite();
};

const initializeCookieBanner = () => {
    if (/^\/admin(\/|$)/.test(window.location.pathname)) {
        return;
    }
    let stored = "";
    try {
        stored = localStorage.getItem(SHIELD_CONSENT_KEY) || "";
        if (!stored) {
            const previousChoice = localStorage.getItem("shield_cookie_consent");
            if (previousChoice === "accepted" || previousChoice === "declined") {
                stored = previousChoice;
                localStorage.setItem(SHIELD_CONSENT_KEY, stored);
            }
        }
    } catch (_) {}
    if (stored === "accepted" || stored === "declined") {
        applyCookieConsent(stored);
        return;
    }
    applyCookieConsent("");
    if (document.querySelector("[data-cookie-banner]")) {
        return;
    }

    const banner = document.createElement("div");
    banner.setAttribute("data-cookie-banner", "");
    banner.setAttribute("role", "dialog");
    banner.setAttribute("aria-label", "Cookie preferences");
    banner.className = "cookie-banner";
    banner.innerHTML = '<div class="cookie-banner-inner"><p class="cookie-banner-text">We use cookies to optimize your experience, analyze site traffic, and protect your data in accordance with our <a href="/privacy-policy/">Privacy Policy</a> and <a href="/terms-of-use/">Terms of Use</a>.</p>'
        + '<div class="cookie-banner-actions"><button type="button" class="cookie-btn cookie-btn-secondary" data-cookie-choice="declined">Decline</button>'
        + '<button type="button" class="cookie-btn cookie-btn-primary" data-cookie-choice="accepted">Accept</button></div></div>';
    banner.addEventListener("click", (event) => {
        const button = event.target instanceof Element ? event.target.closest("[data-cookie-choice]") : null;
        if (!button) return;
        const choice = button.getAttribute("data-cookie-choice");
        try { localStorage.setItem(SHIELD_CONSENT_KEY, choice); } catch (_) {}
        applyCookieConsent(choice);
        banner.remove();
    });
    document.body.appendChild(banner);
};

const initializeFaqAnalytics = () => {
    document.querySelectorAll("[data-faq-group] details").forEach((details) => {
        const group = details.closest("[data-faq-group]");
        const summary = details.querySelector("summary");
        if (!group || !summary) return;
        details.open = false;
        details.addEventListener("toggle", () => {
            if (!details.open) return;
            const question = details.getAttribute("data-faq-question")
                || summary.textContent.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48)
                || "faq-question";
            const faqGroup = group.getAttribute("data-faq-group") || "faq";
            trackAnalyticsEvent("faq_open", `${faqGroup}:${question}`);
        });
    });
};

const initializeCardSliders = () => {
    document.querySelectorAll("[data-card-slider]").forEach((slider, sliderIndex) => {
        const cards = Array.from(slider.children).filter((child) => child.hasAttribute("data-card-slide"));
        if (cards.length < 2) return;

        const delay = Math.max(5000, Number(slider.getAttribute("data-autoplay")) || 6500);
        const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
        const label = slider.getAttribute("data-slider-label") || `Card set ${sliderIndex + 1}`;
        const controls = document.createElement("div");
        controls.className = "card-slider-controls";
        controls.setAttribute("aria-label", `${label} controls`);

        const previous = document.createElement("button");
        previous.type = "button";
        previous.className = "card-slider-nav";
        previous.textContent = "Previous";
        previous.setAttribute("aria-label", `Previous ${label} card`);

        const pause = document.createElement("button");
        pause.type = "button";
        pause.className = "card-slider-pause";
        pause.textContent = "Pause";
        pause.setAttribute("aria-pressed", "false");

        const next = document.createElement("button");
        next.type = "button";
        next.className = "card-slider-nav";
        next.textContent = "Next";
        next.setAttribute("aria-label", `Next ${label} card`);

        const status = document.createElement("p");
        status.className = "card-slider-status";
        status.setAttribute("aria-live", "polite");
        status.setAttribute("aria-atomic", "true");

        const dots = document.createElement("div");
        dots.className = "card-slider-dots";
        dots.setAttribute("role", "group");
        dots.setAttribute("aria-label", `Choose ${label} card`);

        const hashId = window.location.hash.slice(1);
        const hashCard = hashId ? document.getElementById(hashId)?.closest("[data-card-slide]") : null;
        const hashIndex = hashCard ? cards.indexOf(hashCard) : -1;
        let activeIndex = hashIndex >= 0 ? hashIndex : Math.max(0, cards.findIndex((card) => card.getAttribute("data-card-active") === "true"));
        let timer = 0;
        let inView = true;
        let userPaused = hashIndex >= 0;

        const showCard = (index, announce = true) => {
            activeIndex = (index + cards.length) % cards.length;
            cards.forEach((card, cardIndex) => {
                const active = cardIndex === activeIndex;
                card.hidden = !active;
                card.setAttribute("aria-hidden", String(!active));
                card.classList.toggle("is-active", active);
            });
            Array.from(dots.children).forEach((dot, dotIndex) => {
                dot.setAttribute("aria-pressed", String(dotIndex === activeIndex));
            });
            status.textContent = `${activeIndex + 1} of ${cards.length}`;
            if (announce) slider.dispatchEvent(new CustomEvent("shield:card-slider-change", { detail: { index: activeIndex } }));
        };

        const stopTimer = () => {
            window.clearInterval(timer);
            timer = 0;
        };

        const startTimer = () => {
            stopTimer();
            if (userPaused || reducedMotion.matches || document.visibilityState !== "visible" || !inView) return;
            timer = window.setInterval(() => showCard(activeIndex + 1, false), delay);
        };

        const syncMotionPreference = () => {
            pause.disabled = reducedMotion.matches;
            pause.textContent = reducedMotion.matches ? "Motion off" : (userPaused ? "Play" : "Pause");
            pause.setAttribute("aria-pressed", String(userPaused || reducedMotion.matches));
            startTimer();
        };

        const togglePause = () => {
            userPaused = !userPaused;
            pause.textContent = userPaused ? "Play" : "Pause";
            pause.setAttribute("aria-pressed", String(userPaused));
            startTimer();
        };

        cards.forEach((card, index) => {
            card.classList.add("card-slider-slide");
            card.setAttribute("role", "group");
            card.setAttribute("aria-roledescription", "slide");
            card.setAttribute("aria-label", `${index + 1} of ${cards.length}`);
            const dot = document.createElement("button");
            dot.type = "button";
            dot.className = "card-slider-dot";
            dot.setAttribute("aria-label", `Show ${label} card ${index + 1}`);
            dot.addEventListener("click", () => {
                showCard(index);
                startTimer();
            });
            dots.appendChild(dot);
        });

        previous.addEventListener("click", () => {
            showCard(activeIndex - 1);
            startTimer();
        });
        next.addEventListener("click", () => {
            showCard(activeIndex + 1);
            startTimer();
        });
        pause.addEventListener("click", togglePause);

        controls.append(previous, pause, dots, status, next);
        slider.classList.add("is-enhanced");
        slider.setAttribute("aria-roledescription", "carousel");
        slider.setAttribute("aria-label", label);
        slider.appendChild(controls);
        showCard(activeIndex, false);

        slider.addEventListener("pointerenter", stopTimer);
        slider.addEventListener("pointerleave", startTimer);
        slider.addEventListener("focusin", stopTimer);
        slider.addEventListener("focusout", () => window.setTimeout(startTimer));
        slider.addEventListener("keydown", (event) => {
            if (event.key === "ArrowLeft") {
                event.preventDefault();
                showCard(activeIndex - 1);
            } else if (event.key === "ArrowRight") {
                event.preventDefault();
                showCard(activeIndex + 1);
            }
        });
        document.addEventListener("visibilitychange", startTimer);
        reducedMotion.addEventListener?.("change", syncMotionPreference);

        if ("IntersectionObserver" in window) {
            const observer = new IntersectionObserver((entries) => {
                inView = Boolean(entries[0]?.isIntersecting);
                startTimer();
            }, { threshold: 0.2 });
            observer.observe(slider);
        } else {
            startTimer();
        }
        syncMotionPreference();
    });
};

document.addEventListener("DOMContentLoaded", () => {
    if (new URLSearchParams(window.location.search).has("admin-preview")) {
        document.body.setAttribute("data-skip-analytics", "true");
    }

    initializeUniversalChrome();
    initializeLegalFooterLinks();
    initializeCallButtonAvoidance();
    initializeCookieBanner();

    applySiteContent();
    initializeCardSliders();
    initializeFaqAnalytics();
    if (!/^\/admin(\/|$)/.test(window.location.pathname)) {
        void syncSiteContentFromBackend();
    }

    let pageStartedAt = Date.now();
    document.addEventListener("shield:consent-updated", () => { pageStartedAt = Date.now(); });
    const persistPageTime = () => {
        const now = Date.now();
        const seconds = Math.min(15, Math.floor((now - pageStartedAt) / 1000));
        pageStartedAt = now;
        if (seconds < 1 || !window.__shieldAnalyticsConsent || document.body.getAttribute("data-skip-analytics") === "true") return;
        trackAnalyticsEvent("time_on_page", {
            path: window.location.pathname || "/",
            seconds
        });
    };

    if (document.body.getAttribute("data-skip-analytics") !== "true") {
        window.setInterval(() => {
            if (document.visibilityState === "visible") persistPageTime();
            else pageStartedAt = Date.now();
        }, 15000);
        document.addEventListener("visibilitychange", () => {
            if (document.visibilityState === "hidden") persistPageTime();
            pageStartedAt = Date.now();
        });
        window.addEventListener("pagehide", persistPageTime);
    }

    if (window.lucide) {
        window.lucide.createIcons();
    }

    const yearTargets = document.querySelectorAll("[data-current-year]");
    yearTargets.forEach((node) => {
        node.textContent = String(new Date().getFullYear());
    });

    const header = document.getElementById("site-header");
    const menuToggle = document.getElementById("mobile-menu-toggle");
    const mobileMenu = document.getElementById("mobile-menu");

    const closeMenu = () => {
        if (!mobileMenu || !menuToggle) {
            return;
        }

        mobileMenu.classList.add("hidden");
        menuToggle.setAttribute("aria-expanded", "false");
    };

    if (menuToggle && mobileMenu) {
        menuToggle.addEventListener("click", () => {
            const opening = mobileMenu.classList.contains("hidden");
            mobileMenu.classList.toggle("hidden", !opening);
            menuToggle.setAttribute("aria-expanded", String(opening));
        });

        mobileMenu.querySelectorAll("a").forEach((link) => {
            link.addEventListener("click", closeMenu);
        });

        document.addEventListener("click", (event) => {
            const target = event.target;
            if (!(target instanceof Element)) {
                return;
            }

            if (!mobileMenu.contains(target) && !menuToggle.contains(target)) {
                closeMenu();
            }
        });

        document.addEventListener("keydown", (event) => {
            if (event.key === "Escape") {
                closeMenu();
            }
        });
    }

    const onScroll = () => {
        const usesSiteBackground = document.body.classList.contains("site-modern");
        const isMobile = window.matchMedia("(max-width: 768px)").matches;
        const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

        if (usesSiteBackground && !isMobile && !prefersReducedMotion) {
            const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
            const progress = Math.min(1, Math.max(0, window.scrollY / maxScroll));
            const verticalOffset = 18 - progress * 42;
            const scale = 1.035 + progress * 0.035;
            document.body.style.setProperty(
                "--shield-background-transform",
                `translate3d(0, ${verticalOffset.toFixed(1)}px, 0) scale(${scale.toFixed(4)})`
            );
        }

        if (!header) {
            return;
        }

        if (window.scrollY > 12) {
            header.classList.add("shadow-sm");
        } else {
            header.classList.remove("shadow-sm");
        }
    };

    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });

    const revealItems = document.querySelectorAll(".reveal");
    if ("IntersectionObserver" in window && revealItems.length > 0) {
        const observer = new IntersectionObserver(
            (entries, obs) => {
                entries.forEach((entry) => {
                    if (!entry.isIntersecting) {
                        return;
                    }

                    entry.target.classList.add("visible");
                    obs.unobserve(entry.target);
                });
            },
            { threshold: 0.12 }
        );

        revealItems.forEach((item) => observer.observe(item));
    } else {
        revealItems.forEach((item) => item.classList.add("visible"));
    }
});
