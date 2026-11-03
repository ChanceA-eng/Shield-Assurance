(function () {
    "use strict";

    const form = document.querySelector("[data-ad-lead-form]");
    if (!form) return;

    const kind = form.dataset.landingType || "personal";
    const status = document.getElementById("ad-form-status");
    const draftSyncStatus = document.getElementById("ad-draft-sync-status");
    const submit = form.querySelector("[type='submit']");
    const submissionIdField = form.elements.submission_id;
    const draftKey = `shield_ad_draft_${kind}_v1`;
    const draftTokenKey = `shield_ad_draft_token_${kind}_v1`;
    const resumeSessionKey = `shield_ad_resume_${kind}_v1`;
    const draftTtl = 24 * 60 * 60 * 1000;
    const remoteDraftTtl = 30 * 24 * 60 * 60 * 1000;
    const attributionKey = "shield_ad_campaign_attribution_v1";
    const resumeButton = document.getElementById("ad-resume-link");
    let remoteSaveTimer = 0;
    let remoteDraftSave = Promise.resolve(false);
    const campaignFields = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"];
    const clickIdFields = ["gclid", "gbraid", "wbraid", "fbclid", "msclkid", "ttclid"];

    const newSubmissionId = () => window.crypto && window.crypto.randomUUID
        ? window.crypto.randomUUID()
        : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
            const random = Math.floor(Math.random() * 16);
            return (char === "x" ? random : (random & 3) | 8).toString(16);
        });

    const newDraftToken = () => {
        if (!window.crypto || typeof window.crypto.getRandomValues !== "function") return "";
        const bytes = window.crypto.getRandomValues(new Uint8Array(32));
        return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    };

    const readDraftToken = () => {
        try {
            const stored = localStorage.getItem(draftTokenKey) || "";
            if (/^[a-f0-9]{64}$/.test(stored)) return stored;
            const created = newDraftToken();
            if (created) localStorage.setItem(draftTokenKey, created);
            return created;
        } catch (_) {
            return newDraftToken();
        }
    };

    let draftToken = readDraftToken();

    const getCurrentTouch = () => {
        const params = new URLSearchParams(window.location.search);
        const touch = { clickIds: {}, landingPage: window.location.pathname, capturedAt: new Date().toISOString() };
        campaignFields.forEach((key) => {
            const value = params.get(key);
            if (value) touch[key] = value.slice(0, 200);
        });
        clickIdFields.forEach((key) => {
            const value = params.get(key);
            if (value) touch.clickIds[key] = value.slice(0, 500);
        });
        try {
            const referrer = document.referrer ? new URL(document.referrer) : null;
            if (referrer) touch.referrer = referrer.origin + referrer.pathname;
        } catch (_) {}
        return touch;
    };

    const hasCampaignData = (touch) => campaignFields.some((key) => touch[key]) || Object.keys(touch.clickIds || {}).length > 0;

    const storeCampaignAttribution = (attribution) => {
        try {
            const serialized = JSON.stringify({ ...attribution, updatedAt: Date.now() });
            if (localStorage.getItem("shield_cookie_consent_v1") === "accepted") {
                localStorage.setItem(attributionKey, serialized);
                sessionStorage.removeItem(attributionKey);
            } else {
                sessionStorage.setItem(attributionKey, serialized);
            }
        } catch (_) {}
    };

    const getCampaignAttribution = () => {
        const current = getCurrentTouch();
        let previous = null;
        try {
            const accepted = localStorage.getItem("shield_cookie_consent_v1") === "accepted";
            previous = JSON.parse((accepted && localStorage.getItem(attributionKey)) || sessionStorage.getItem(attributionKey) || "null");
        } catch (_) {}
        const validPrevious = previous && Date.now() - Number(previous.updatedAt || 0) < 30 * 24 * 60 * 60 * 1000 ? previous : null;
        const hasCurrent = hasCampaignData(current);
        const attribution = {
            firstTouch: validPrevious && validPrevious.firstTouch ? validPrevious.firstTouch : current,
            lastTouch: hasCurrent ? current : (validPrevious && validPrevious.lastTouch ? validPrevious.lastTouch : current),
            landingKind: kind
        };
        storeCampaignAttribution(attribution);
        return attribution;
    };

    const setStatus = (message, tone) => {
        if (!status) return;
        status.textContent = message;
        status.dataset.state = tone || "";
        status.hidden = !message;
    };

    const formValues = () => Object.fromEntries(new FormData(form).entries());

    const draftValues = () => {
        const values = formValues();
        delete values.website;
        values.campaign_attribution = getCampaignAttribution();
        return values;
    };

    const applyDraftValues = (values) => {
        Object.entries(values || {}).forEach(([name, value]) => {
            if (name === "campaign_attribution") {
                storeCampaignAttribution(value);
                return;
            }
            const field = form.elements.namedItem(name);
            if (!field || name === "website") return;
            if (field.type === "checkbox") field.checked = value === "on" || value === true;
            else field.value = String(value || "");
        });
    };

    const saveDraft = () => {
        const draft = { savedAt: Date.now(), values: draftValues() };
        try { sessionStorage.setItem(draftKey, JSON.stringify(draft)); } catch (_) {}
    };

    const requestDraftApi = async (action, extra = {}) => {
        if (!draftToken) throw new Error("A return link is unavailable in this browser.");
        const response = await fetch("/api/ad-lead-drafts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action, kind, token: draftToken, ...extra })
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || "Draft service is unavailable.");
        return result;
    };

    const clearDraft = async () => {
        window.clearTimeout(remoteSaveTimer);
        await remoteDraftSave;
        try { sessionStorage.removeItem(draftKey); } catch (_) {}
        try { sessionStorage.removeItem(resumeSessionKey); } catch (_) {}
        try { localStorage.removeItem(draftTokenKey); } catch (_) {}
        if (draftToken) {
            try { await requestDraftApi("delete"); } catch (_) {}
        }
    };

    const saveRemoteDraft = async () => {
        if (!draftToken || form.hidden) {
            if (draftSyncStatus) draftSyncStatus.textContent = "Your progress could not be saved right now.";
            return false;
        }
        const values = { ...draftValues(), savedAt: Date.now() };
        if (!Object.values(values).some((value) => String(value || "").trim())) return false;
        if (draftSyncStatus) draftSyncStatus.textContent = "Saving your draft securely…";
        try {
            await requestDraftApi("save", { draft: values });
            if (draftSyncStatus) draftSyncStatus.textContent = "Your progress is saved for later.";
            return true;
        } catch (_) {
            if (draftSyncStatus) draftSyncStatus.textContent = "Your progress could not be saved. Please keep this page open and try again.";
            return false;
        }
    };

    const scheduleRemoteDraftSave = () => {
        window.clearTimeout(remoteSaveTimer);
        remoteSaveTimer = window.setTimeout(() => { remoteDraftSave = saveRemoteDraft(); }, 1200);
    };

    const removeResumeTokenFromUrl = () => {
        const params = new URLSearchParams(window.location.search);
        params.delete("resume");
        const query = params.toString();
        window.history.replaceState(null, "", window.location.pathname + (query ? `?${query}` : "") + window.location.hash);
    };

    const restoreDraft = async () => {
        let localDraft = null;
        try { localDraft = JSON.parse(sessionStorage.getItem(draftKey) || "null"); } catch (_) {}
        if (localDraft && Date.now() - Number(localDraft.savedAt || 0) > draftTtl) localDraft = null;

        const params = new URLSearchParams(window.location.search);
        let resumeToken = params.get("resume") || "";
        if (!resumeToken) {
            try { resumeToken = sessionStorage.getItem(resumeSessionKey) || ""; } catch (_) {}
        }
        if (resumeToken && /^[a-f0-9]{64}$/.test(resumeToken)) {
            draftToken = resumeToken;
            try { localStorage.setItem(draftTokenKey, draftToken); } catch (_) {}
        }

        if (resumeToken && draftToken === resumeToken) {
            try {
                const response = await requestDraftApi("load");
                applyDraftValues(response.draft || {});
                saveDraft();
                setStatus("Welcome back. Your saved information is ready.", "success");
            } catch (_) {
                if (localDraft && localDraft.values) {
                    applyDraftValues(localDraft.values);
                    setStatus("We couldn’t open that link, but restored the information saved in this browser.", "warning");
                } else {
                    setStatus("That return link is no longer available. You can start a new request below.", "warning");
                }
            }
            try { sessionStorage.removeItem(resumeSessionKey); } catch (_) {}
            removeResumeTokenFromUrl();
            return;
        }

        if (localDraft && localDraft.values) {
            applyDraftValues(localDraft.values);
            if (localDraft.values.submission_id) submissionIdField.value = localDraft.values.submission_id;
            setStatus("Your saved information is ready.", "");
            scheduleRemoteDraftSave();
        }

        if (draftToken) {
            try {
                const response = await requestDraftApi("load");
                const remote = response.draft || {};
                if (Number(remote.savedAt || 0) > Number(localDraft && localDraft.savedAt || 0)) {
                    applyDraftValues(remote);
                    saveDraft();
                    setStatus("Your saved coverage draft was restored.", "success");
                }
            } catch (_) {}
        }
    };

    const createRiskDetails = (values) => {
        if (kind === "business") {
            return [
                "Business coverage review requested from the Business Coverage landing page.",
                `Business name: ${values.business_name}`,
                `Business type: ${values.business_type}`,
                `Arizona ZIP: ${values.zip}`,
                `Coverage interest: ${values.coverage_interest}`,
                `Additional details: ${values.additional_details || "Not provided"}`
            ].join("\n");
        }
        return [
            "Personal coverage review requested from the Personal Coverage landing page.",
            `Coverage interest: ${values.coverage_interest}`,
            `Arizona ZIP: ${values.zip}`,
            `Additional details: ${values.additional_details || "Not provided"}`
        ].join("\n");
    };

    const sendBackupNotification = async (payload, riskDetails, attribution) => {
        const response = await fetch("/api/send-lead-notification", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                submissionId: payload.submissionId,
                sourcePage: payload.sourcePage,
                campaignAttribution: attribution,
                fullName: payload.clientName,
                primaryLabel: payload.coverageLabel,
                azZip: payload.zip,
                phone: payload.phone,
                email: payload.email,
                summary: payload.summary,
                riskDetails
            })
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || "Backup notification failed.");
        return result;
    };

    let formStarted = false;
    const trackFormStart = () => {
        if (formStarted) return;
        formStarted = true;
        if (window.ShieldSite && typeof window.ShieldSite.trackAnalyticsEvent === "function") {
            window.ShieldSite.trackAnalyticsEvent("form_start", form.id);
        }
    };
    const trackFormSubmitted = () => {
        if (window.ShieldSite && typeof window.ShieldSite.trackAnalyticsEvent === "function") {
            window.ShieldSite.trackAnalyticsEvent("form_submit", form.id);
        }
    };

    form.addEventListener("focusin", trackFormStart);
    form.addEventListener("input", (event) => {
        if (event.target && event.target.name !== "website" && event.target.name !== "submission_id") trackFormStart();
        saveDraft();
        scheduleRemoteDraftSave();
    });
    form.addEventListener("change", (event) => {
        saveDraft();
        scheduleRemoteDraftSave();
        if (event.target.name === "coverage_interest" && event.target.value && window.ShieldSite) {
            window.ShieldSite.trackAnalyticsEvent("line_click", event.target.value);
        }
    });

    resumeButton?.addEventListener("click", async () => {
        const emailField = form.elements.email;
        if (!emailField || !emailField.checkValidity()) {
            emailField?.reportValidity();
            return;
        }
        resumeButton.disabled = true;
        setStatus("Sending a link so you can finish later…", "");
        try {
            const draft = { ...draftValues(), email: emailField.value.trim(), savedAt: Date.now() };
            await requestDraftApi("send-link", { email: emailField.value.trim(), draft });
            if (draftSyncStatus) draftSyncStatus.textContent = "Your progress is saved for later.";
            setStatus("Check your email for a link to finish later. It will be available for 30 days.", "success");
        } catch (error) {
            setStatus(error.message || "We couldn’t send the resume link. Keep this tab open and try again.", "warning");
        } finally {
            resumeButton.disabled = false;
        }
    });
    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (!form.reportValidity()) return;
        const values = formValues();
        if (String(values.website || "").trim()) return;

        const attribution = getCampaignAttribution();
        const submissionId = submissionIdField.value || newSubmissionId();
        submissionIdField.value = submissionId;
        const coverageLabel = values.coverage_interest;
        const riskDetails = createRiskDetails(values);
        const payload = {
            submissionId,
            website: values.website || "",
            clientName: values.full_name,
            email: values.email,
            phone: values.phone,
            zip: values.zip,
            coverageLabel,
            insuranceLine: kind === "business" ? "commercial" : (coverageLabel === "Auto + Home" ? "bundle" : coverageLabel.toLowerCase()),
            riskDetails,
            intakeRoute: `ad-${kind}-coverage-v1`,
            sourcePage: window.location.pathname,
            metadata: {
                crmSource: "ad-landing-page",
                adLanding: true,
                landingKind: kind,
                businessName: values.business_name || "",
                businessType: values.business_type || "",
                coverageInterest: coverageLabel,
                zip: values.zip,
                campaignAttribution: attribution
            }
        };

        submit.disabled = true;
        submit.textContent = "Sending request…";
        setStatus("Sending your request securely…", "");
        let savedToDatabase = false;
        let localQueued = false;
        let localPersisted = false;
        let backupSent = false;
        let backupWarning = "";

        try {
            const backend = window.ShieldBackend;
            if (backend && typeof backend.createLead === "function") {
                const lead = await backend.createLead(payload);
                savedToDatabase = Boolean(lead && !String(lead.id || "").startsWith("local-"));
                localQueued = Boolean(lead && String(lead.id || "").startsWith("local-"));
                localPersisted = Boolean(lead && lead.localPersisted);
            }
        } catch (_) {}

        try {
            const notification = await sendBackupNotification(payload, riskDetails, attribution);
            backupSent = true;
            backupWarning = notification.warning || "";
        } catch (_) {}

        if (savedToDatabase) {
            form.hidden = true;
            void clearDraft();
            setStatus(backupWarning
                ? "Your request was saved. An advisor will follow up using the contact information you provided."
                : "Your request was received. An advisor will follow up using the contact information you provided.", "success");
            trackFormSubmitted();
        } else if (backupSent) {
            form.hidden = true;
            void clearDraft();
            setStatus(localPersisted
                ? "Your request was sent to our team. We’re retrying the secure database save; an advisor will follow up shortly."
                : "Your request was emailed to our team. An advisor will follow up shortly; please call us if you need immediate assistance.", "success");
            trackFormSubmitted();
        } else {
            if (window.ShieldSite) window.ShieldSite.trackAnalyticsEvent("review_submit_error", form.id);
            setStatus(localQueued && localPersisted
                ? "We couldn’t send your request right now. Your information is kept here and will be tried again when you reconnect. You can also call us."
                : "We couldn’t send your request just now. Your information is still here; please try again or call us.", "warning");
            submit.disabled = false;
            submit.textContent = "Send my request";
            return;
        }

    });

    form.querySelectorAll("a[data-direct-quote]").forEach((link) => {
        link.addEventListener("click", () => {
            if (window.ShieldSite && typeof window.ShieldSite.trackAnalyticsEvent === "function") {
                window.ShieldSite.trackAnalyticsEvent("quote_click", `ad-${kind}-ezlynx`);
            }
        });
    });

    submissionIdField.value = newSubmissionId();
    getCampaignAttribution();
    void restoreDraft();
})();
