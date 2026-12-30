(function () {
    const singletonKey = "primary";
    const localLeadQueueKey = "shieldLocalLeadsQueue";
    const localSubmittedLeadKey = "shieldSubmittedLeadsCache";

    // The Supabase client consumes the auth hash on creation, so remember whether this visit came from an invite or reset link.
    const authLinkType = /access_token=/.test(window.location.hash) ? ((window.location.hash.match(/[#&]type=([a-z]+)/) || [])[1] || "") : "";
    let pendingAuthType = authLinkType === "invite" || authLinkType === "recovery" ? authLinkType : "";

    const config = window.SHIELD_SUPABASE_CONFIG || {};
    const hasConfig = Boolean(config.url && config.anonKey);
    const supabaseLib = window.supabase;
    const hasClientLib = Boolean(supabaseLib && typeof supabaseLib.createClient === "function");
    const isReady = hasConfig && hasClientLib;

    const client = isReady
        ? supabaseLib.createClient(config.url, config.anonKey, {
            auth: {
                persistSession: true,
                autoRefreshToken: true,
                detectSessionInUrl: true
            }
        })
        : null;

    let accountAuthInitialization;
    const rememberAccountSetup = (type, userId) => {
        pendingAuthType = type;
        try {
            if (type) sessionStorage.setItem("shield-account-setup", JSON.stringify({ type, userId }));
            else sessionStorage.removeItem("shield-account-setup");
        } catch (error) {
            console.warn("Password setup state could not be retained across refreshes.", error.message);
        }
    };
    if (client?.auth?.onAuthStateChange) {
        client.auth.onAuthStateChange((event, session) => {
            if (event === "PASSWORD_RECOVERY") rememberAccountSetup("recovery", session?.user?.id);
            if (event === "SIGNED_OUT") rememberAccountSetup("", "");
        });
    }
    const initializeAccountAuth = () => {
        if (accountAuthInitialization) return accountAuthInitialization;
        accountAuthInitialization = (async () => {
            if (!client) throw new Error("Account authentication is unavailable.");
            const fragment = new URLSearchParams(window.location.hash.replace(/^#/, ""));
            const params = new URLSearchParams(window.location.search);
            const type = params.get("auth");
            if (fragment.has("error") || fragment.has("error_description")) {
                window.history.replaceState(null, "", window.location.pathname);
                throw new Error("This account link is invalid, expired, or already used. Request a fresh link from Forgot password.");
            }
            if (fragment.has("token_hash")) {
                const hash = fragment.get("token_hash");
                window.history.replaceState(null, "", window.location.pathname);
                if (!["invite", "recovery"].includes(type)) throw new Error("Invalid account link type. Request a new email.");
                const { data, error } = await client.auth.verifyOtp({ token_hash: hash, type });
                if (error || !data?.user) throw new Error("This account link is invalid, expired, or already used. Request a fresh link from Forgot password.");
                rememberAccountSetup(type, data.user.id);
            }
            let crmHandoff = null;
            try {
                crmHandoff = JSON.parse(sessionStorage.getItem("shield-crm-sso") || "null");
                sessionStorage.removeItem("shield-crm-sso");
            } catch (error) { console.warn("CRM sign-in state could not be read.", error.message); }
            if (crmHandoff?.hash && Date.now() - Number(crmHandoff.at) < 120000) {
                const { data, error } = await client.auth.verifyOtp({ token_hash: crmHandoff.hash, type: "magiclink" });
                if (error || !data?.user) throw new Error("The CRM sign-in expired. Open Website admin from the CRM again or sign in here.");
            }
            const { data, error } = await client.auth.getSession();
            if (error) throw error;
            const user = data.session?.user;
            if (pendingAuthType && user) rememberAccountSetup(pendingAuthType, user.id);
            if (!pendingAuthType && user) {
                try {
                    const stored = JSON.parse(sessionStorage.getItem("shield-account-setup") || "null");
                    if (stored?.userId === user.id && ["invite", "recovery"].includes(stored.type)) pendingAuthType = stored.type;
                } catch (error) { console.warn("Saved password setup state could not be read.", error.message); }
            }
        })().catch((error) => { accountAuthInitialization = null; throw error; });
        return accountAuthInitialization;
    };

    const safeUrl = (value) => {
        const url = String(value || "").trim();
        if (!url) {
            return "";
        }

        if (!/^https?:\/\//i.test(url)) {
            return "";
        }

        return url;
    };

    const createSubmissionId = () => {
        if (window.crypto && typeof window.crypto.randomUUID === "function") {
            return window.crypto.randomUUID();
        }
        return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
            const random = Math.floor(Math.random() * 16);
            return (char === "x" ? random : (random & 3) | 8).toString(16);
        });
    };

    const readLocalLeadQueue = () => {
        try {
            const raw = localStorage.getItem(localLeadQueueKey);
            const parsed = JSON.parse(raw || "[]");
            return Array.isArray(parsed) ? parsed : [];
        } catch (_) {
            return [];
        }
    };

    const writeLocalLeadQueue = (rows) => {
        try {
            localStorage.setItem(localLeadQueueKey, JSON.stringify(Array.isArray(rows) ? rows : []));
            return true;
        } catch (_) {
            return false;
        }
    };

    const readLocalSubmittedLeads = () => {
        try {
            const raw = localStorage.getItem(localSubmittedLeadKey);
            const parsed = JSON.parse(raw || "[]");
            return Array.isArray(parsed) ? parsed : [];
        } catch (_) {
            return [];
        }
    };

    const writeLocalSubmittedLeads = (rows) => {
        try {
            localStorage.setItem(localSubmittedLeadKey, JSON.stringify(Array.isArray(rows) ? rows : []));
        } catch (_) {}
    };

    const mapTableError = (error, tableName) => {
        const message = String((error && error.message) || "");
        const missingTable = message.includes("Could not find the table") || message.includes("schema cache");
        if (!missingTable) {
            return error;
        }

        return new Error(
            `Supabase table ${tableName} is missing in this project. Open Supabase SQL Editor and run supabase-schema.sql, then refresh the site.`
        );
    };

    const LEAD_API_ENDPOINT = "/api/leads/create";

    const getApiEndpoint = (path) => {
        const cleanPath = String(path || "").trim();
        if (!cleanPath) {
            return cleanPath;
        }

        if (/^https?:\/\//i.test(cleanPath)) {
            return cleanPath;
        }

        const configuredOrigin = safeUrl(window.SHIELD_API_ORIGIN || "");
        if (configuredOrigin) {
            return configuredOrigin.replace(/\/$/, "") + cleanPath;
        }

        const host = String(window.location && window.location.hostname || "").toLowerCase();
        if (host === "127.0.0.1" || host === "localhost") {
            return window.location.origin + cleanPath;
        }

        return cleanPath;
    };

    const postLeadToApi = async (payload) => {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 15000);

        let response;
        try {
            response = await fetch(getApiEndpoint(LEAD_API_ENDPOINT), {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
                signal: controller.signal
            });
        } catch (error) {
            if (error && error.name === "AbortError") {
                throw new Error("Lead API request timed out.");
            }
            throw error;
        } finally {
            clearTimeout(timeoutId);
        }

        let result = null;
        try {
            result = await response.json();
        } catch (_) {
            result = null;
        }

        if (!response.ok) {
            throw new Error((result && result.error) || "Lead API request failed.");
        }

        return result;
    };

    const normalizeLineBucket = (value) => {
        const raw = String(value || "").trim().toLowerCase();
        if (!raw) {
            return "general";
        }

        if (raw.includes("business") || raw.includes("commercial")) {
            return "commercial";
        }

        if (raw.includes("home") || raw.includes("property")) {
            return "property";
        }

        if (raw.includes("auto") || raw.includes("fleet") || raw.includes("vehicle")) {
            return "auto-fleet";
        }

        if (raw === "personal") {
            return "property";
        }

        return raw;
    };

    const normalizeBundleLines = (list) => {
        if (!Array.isArray(list)) {
            return [];
        }

        const set = new Set();
        list.forEach((line) => {
            const normalized = normalizeLineBucket(line);
            if (normalized && normalized !== "general") {
                set.add(normalized);
            }
        });
        return Array.from(set);
    };

    const normalizeStatusValue = (value) => {
        const raw = String(value || "").trim().toLowerCase();
        if (!raw) {
            return "New";
        }

        if (raw === "new") return "New";
        if (raw === "in progress" || raw === "in_progress" || raw === "inprogress") return "In Progress";
        if (raw === "quoted") return "Quoted";
        return String(value || "").trim() || "New";
    };

    const normalizePhoneValue = (value) => {
        const raw = String(value || "").trim();
        if (!raw) {
            return "";
        }
        const digits = raw.replace(/[^\d]/g, "");
        if (digits.length === 10) {
            return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
        }
        return raw;
    };

    const toIsoDateString = (value) => {
        const time = new Date(value || 0).getTime();
        if (!Number.isFinite(time) || time <= 0) {
            return new Date().toISOString();
        }
        return new Date(time).toISOString();
    };

    const leadSourceRank = (row) => {
        const id = String(row && row.id || "");
        if (id.startsWith("local-")) return 1;
        if (id.startsWith("submitted-")) return 2;
        return 3;
    };

    const leadCompletenessScore = (row) => {
        const fields = [row.client_name, row.email, row.phone, row.insurance_line, row.risk_details];
        const nonEmptyCount = fields.reduce((count, value) => count + (String(value || "").trim() ? 1 : 0), 0);
        return (leadSourceRank(row) * 10) + nonEmptyCount;
    };

    const isSameLeadRecord = (a, b) => {
        if (!a || !b) {
            return false;
        }

        if (String(a.id || "") && String(a.id || "") === String(b.id || "")) {
            return true;
        }

        const keyA = {
            email: String(a.email || "").trim().toLowerCase(),
            phone: String(a.phone || "").replace(/\D/g, ""),
            line: normalizeLineBucket(a.insurance_line),
            risk: String(a.risk_details || "").trim().toLowerCase()
        };
        const keyB = {
            email: String(b.email || "").trim().toLowerCase(),
            phone: String(b.phone || "").replace(/\D/g, ""),
            line: normalizeLineBucket(b.insurance_line),
            risk: String(b.risk_details || "").trim().toLowerCase()
        };

        if (!keyA.email && !keyA.phone) {
            return false;
        }

        const sameIdentity = keyA.email === keyB.email && keyA.phone === keyB.phone;
        const sameLine = keyA.line === keyB.line;
        const sameRisk = keyA.risk === keyB.risk;

        if (!(sameIdentity && sameLine && sameRisk)) {
            return false;
        }

        const aTime = new Date(a.submission_date || a.created_at || 0).getTime();
        const bTime = new Date(b.submission_date || b.created_at || 0).getTime();
        if (!Number.isFinite(aTime) || !Number.isFinite(bTime)) {
            return false;
        }

        return Math.abs(aTime - bTime) <= (1000 * 60 * 10);
    };

    const dedupeLeadRows = (rows) => {
        const result = [];
        (Array.isArray(rows) ? rows : []).forEach((row) => {
            const current = toLeadRowShape(row);
            if (!current) {
                return;
            }

            const existingIndex = result.findIndex((candidate) => isSameLeadRecord(candidate, current));
            if (existingIndex < 0) {
                result.push(current);
                return;
            }

            const existing = result[existingIndex];
            const best = leadCompletenessScore(current) >= leadCompletenessScore(existing) ? current : existing;
            result[existingIndex] = best;
        });

        return result;
    };

    const deriveLeadClassification = (lead) => {
        const metadata = lead && typeof lead.metadata === "object" ? lead.metadata : {};
        const routingContext = metadata.routingContext && typeof metadata.routingContext === "object" ? metadata.routingContext : {};
        const guide = metadata.guide && typeof metadata.guide === "object" ? metadata.guide : {};
        const assets = metadata.assets && typeof metadata.assets === "object" ? metadata.assets : {};

        const selectedLine = normalizeLineBucket(routingContext.selectedLine || guide.category || lead.insuranceLine || "");
        const bundleSelections = normalizeBundleLines(routingContext.bundleLines || assets.bundleSelections || []);
        const explicitBundleRequested = Boolean(routingContext.bundleRequested);
        const bundleRequested = explicitBundleRequested || bundleSelections.length > 1;

        const primaryLine = selectedLine === "general" ? normalizeLineBucket(lead.insuranceLine || "") : selectedLine;
        const sourceChannel = String(routingContext.sourceChannel || metadata.sourceChannel || "").trim();

        return {
            primaryLine: primaryLine || "general",
            bundleRequested,
            bundleLines: bundleSelections,
            sourceChannel,
            entryType: String(routingContext.entryType || "").trim().toLowerCase(),
            selectedLine: String(routingContext.selectedLine || guide.category || "").trim().toLowerCase()
        };
    };

    const toLeadRowShape = (row) => {
        if (!row || typeof row !== "object") {
            return null;
        }

        const createdAt = toIsoDateString(row.created_at || row.submission_date);
        const submittedAt = toIsoDateString(row.submission_date || row.created_at);

        return {
            id: row.id,
            submission_id: row.submission_id || row.submissionId || "",
            created_at: createdAt,
            submission_date: submittedAt,
            client_name: String(row.client_name || row.clientName || "").trim(),
            email: String(row.email || "").trim().toLowerCase(),
            phone: normalizePhoneValue(row.phone || ""),
            insurance_line: row.insurance_line || row.insuranceLine || "general",
            risk_details: String(row.risk_details || row.riskDetails || "").trim(),
            status: normalizeStatusValue(row.status || "New"),
            source: String(row.source || "website"),
            intake_route: row.intake_route || row.intakeRoute || "general",
            source_page: row.source_page || row.sourcePage || "/quote",
            metadata: row.metadata && typeof row.metadata === "object" ? row.metadata : {}
        };
    };

    const normalizeQueueLeadToRow = (queued, index) => {
        const q = queued && typeof queued === "object" ? queued : {};
        const guide = q.guide && typeof q.guide === "object" ? q.guide : {};
        const routing = q.routing && typeof q.routing === "object" ? q.routing : {};
        const assets = q.assets && typeof q.assets === "object" ? q.assets : {};
        const routingContext = q.routingContext && typeof q.routingContext === "object" ? q.routingContext : {};

        const leadCandidate = {
            insuranceLine: guide.category || routingContext.selectedLine || "general",
            metadata: {
                ...q,
                guide,
                assets,
                routing,
                routingContext: {
                    ...routingContext,
                    selectedLine: routingContext.selectedLine || guide.category || "",
                    entryType: routingContext.entryType || "",
                    sourceChannel: routingContext.sourceChannel || q.sourceChannel || "",
                    bundleRequested: Boolean(routingContext.bundleRequested || (Array.isArray(assets.bundleSelections) && assets.bundleSelections.length > 1)),
                    bundleLines: Array.isArray(routingContext.bundleLines)
                        ? routingContext.bundleLines
                        : (Array.isArray(assets.bundleSelections) ? assets.bundleSelections : [])
                }
            }
        };

        const classification = deriveLeadClassification(leadCandidate);
        return toLeadRowShape({
            id: q.id || `local-${index + 1}`,
            submission_id: q.submissionId || q.submission_id || "",
            created_at: q.submittedAt || q.created_at || new Date().toISOString(),
            submission_date: q.submittedAt || q.submission_date || new Date().toISOString(),
            client_name: routing.fullName || q.client_name || q.clientName || "",
            email: routing.email || q.email || "",
            phone: routing.phone || q.phone || "",
            insurance_line: classification.primaryLine,
            risk_details: q.riskDetails || "Coverage Plan Review Request (Local Queue)",
            status: normalizeStatusValue(q.status || "New"),
            source: q.source || q.metadata && q.metadata.crmSource || "website",
            intake_route: q.intakeRoute || "coverage-guide-intake-v3",
            source_page: q.page || q.sourcePage || "/quote",
            metadata: {
                ...leadCandidate.metadata,
                routingContext: {
                    ...leadCandidate.metadata.routingContext,
                    lineBucket: classification.primaryLine,
                    bundleRequested: classification.bundleRequested,
                    bundleLines: classification.bundleLines,
                    priorityTier: classification.bundleRequested ? "high-bundle" : "standard"
                }
            }
        });
    };

    const enqueueLocalLead = (payload, errorMessage) => {
        const queued = readLocalLeadQueue().filter((item) => String(item && (item.submissionId || item.submission_id) || "") !== String(payload.submission_id || ""));
        const localId = `local-${payload.submission_id}`;
        queued.unshift({
            id: localId,
            submissionId: payload.submission_id,
            created_at: payload.submission_date,
            submittedAt: payload.submission_date,
            status: payload.status || "New",
            sourcePage: payload.source_page,
            source: payload.source,
            intakeRoute: payload.intake_route,
            clientName: payload.client_name,
            email: payload.email,
            phone: payload.phone,
            riskDetails: payload.risk_details,
            payload,
            metadata: payload.metadata,
            routingContext: payload.metadata && payload.metadata.routingContext ? payload.metadata.routingContext : {},
            guide: payload.metadata && payload.metadata.guide ? payload.metadata.guide : {},
            assets: payload.metadata && payload.metadata.assets ? payload.metadata.assets : {},
            saveError: String(errorMessage || "")
        });
        const localPersisted = writeLocalLeadQueue(queued);
        const localRow = toLeadRowShape({
            id: localId,
            created_at: payload.submission_date,
            ...payload
        });
        localRow.localPersisted = localPersisted;
        return localRow;
    };

    const removeQueuedLead = (submissionId) => {
        const queue = readLocalLeadQueue();
        const remaining = queue.filter((item) => String(item && (item.submissionId || item.submission_id || item.payload?.submission_id) || "") !== String(submissionId || ""));
        writeLocalLeadQueue(remaining);
    };

    const cacheSubmittedLead = (rowLike) => {
        const row = toLeadRowShape(rowLike);
        if (!row) return;
        const cache = readLocalSubmittedLeads();
        const next = [row, ...cache.filter((existing) => String(existing && existing.id || "") !== String(row.id || ""))]
            .slice(0, 500);
        writeLocalSubmittedLeads(next);
    };

    const buildQueuedLeadPayload = (queued) => {
        const row = queued && typeof queued === "object" ? queued : {};
        if (row.payload && typeof row.payload === "object") {
            return {
                ...row.payload,
                submission_id: row.payload.submission_id || row.submissionId || row.submission_id || createSubmissionId()
            };
        }
        const metadata = row.metadata && typeof row.metadata === "object" ? row.metadata : {};
        const routing = row.routing && typeof row.routing === "object" ? row.routing : {};
        const guide = row.guide && typeof row.guide === "object" ? row.guide : {};
        const routingContext = metadata.routingContext && typeof metadata.routingContext === "object" ? metadata.routingContext : {};
        return {
            submission_id: row.submissionId || row.submission_id || createSubmissionId(),
            submission_date: row.submittedAt || row.submission_date || row.created_at || new Date().toISOString(),
            client_name: row.clientName || row.client_name || routing.fullName || "",
            email: row.email || routing.email || "",
            phone: row.phone || routing.phone || "",
            insurance_line: row.insuranceLine || guide.category || routingContext.selectedLine || "general",
            risk_details: row.riskDetails || "Coverage review request",
            status: row.status || "New",
            intake_route: row.intakeRoute || "general",
            source_page: row.sourcePage || row.page || "/",
            source: metadata.crmSource || "website",
            needs_enrichment: metadata.needs_enrichment !== false,
            ai_status: metadata.needs_enrichment === false ? "not_requested" : "pending",
            lead_context: metadata.lead_context || { routingContext, guide, assets: row.assets || {} },
            producer_id: metadata.producer_id || null,
            metadata
        };
    };

    let flushingLocalLeadQueue = false;
    const flushLocalLeadQueue = async () => {
        if (!client || !window.navigator.onLine || flushingLocalLeadQueue) return;
        flushingLocalLeadQueue = true;
        try {
            const queue = readLocalLeadQueue();
            for (const queued of queue) {
                const payload = buildQueuedLeadPayload(queued);
                const persistedQueue = readLocalLeadQueue().map((item) => item.id === queued.id
                    ? { ...item, submissionId: payload.submission_id, payload }
                    : item);
                if (!writeLocalLeadQueue(persistedQueue)) break;
                try {
                    const result = await postLeadToApi(payload);
                    const createdRow = result && result.lead ? result.lead : {
                        id: `submitted-${payload.submission_id}`,
                        created_at: payload.submission_date,
                        ...payload
                    };
                    cacheSubmittedLead(createdRow);
                    const remaining = readLocalLeadQueue().filter((item) => item.id !== queued.id);
                    writeLocalLeadQueue(remaining);
                } catch (error) {
                    const remaining = readLocalLeadQueue().map((item) => item.id === queued.id
                        ? { ...item, saveError: error.message || String(error) }
                        : item);
                    writeLocalLeadQueue(remaining);
                    break;
                }
            }
        } finally {
            flushingLocalLeadQueue = false;
        }
    };

    window.addEventListener("online", () => { void flushLocalLeadQueue(); });
    window.setTimeout(() => { void flushLocalLeadQueue(); }, 1200);

    const getSessionUser = async () => {
        if (!client) {
            return null;
        }

        const { data } = await client.auth.getUser();
        return data.user || null;
    };

    const signIn = async (email, password) => {
        if (!client) {
            throw new Error("Supabase is not configured.");
        }

        const { data, error } = await client.auth.signInWithPassword({ email, password });
        if (error) {
            throw error;
        }

        return data.user;
    };

    const signOut = async () => {
        if (!client) {
            return;
        }

        await client.auth.signOut();
    };

    const getSiteContent = async () => {
        if (!client) {
            return null;
        }

        const { data, error } = await client
            .from("site_content")
            .select("payload")
            .eq("singleton_key", singletonKey)
            .single();

        if (error) {
            throw mapTableError(error, "public.site_content");
        }

        return data ? data.payload : null;
    };

    const saveSiteContent = async (payload) => {
        if (!client) {
            throw new Error("Supabase is not configured.");
        }

        const user = await getSessionUser();
        if (!user) {
            throw new Error("You must be signed in.");
        }

        const { error } = await client
            .from("site_content")
            .update(
                {
                    payload,
                    updated_at: new Date().toISOString(),
                    updated_by: user.id
                }
            ).eq("singleton_key", singletonKey).select("singleton_key").single();

        if (error) {
            throw mapTableError(error, "public.site_content");
        }
    };

    const uploadWebsiteAsset = async (file, originalName = "website-image") => {
        if (!client) throw new Error("Supabase is not configured.");
        if (!(file instanceof Blob) || !["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
            throw new Error("Choose a PNG, JPG, or WebP image.");
        }
        if (file.size > 3 * 1024 * 1024) {
            throw new Error("The processed image is larger than 3 MB. Choose a smaller image.");
        }
        const user = await getSessionUser();
        if (!user) throw new Error("You must be signed in to upload website images.");
        const extension = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
        const stem = String(originalName || "website-image")
            .replace(/\.[^.]+$/, "")
            .replace(/[^a-z0-9]+/gi, "-")
            .replace(/^-+|-+$/g, "")
            .slice(0, 48) || "website-image";
        const path = `${user.id}/${Date.now()}-${window.crypto?.randomUUID?.() || Math.random().toString(36).slice(2)}-${stem}.${extension}`;
        const { error } = await client.storage
            .from("website-assets")
            .upload(path, file, {
                cacheControl: "31536000",
                contentType: file.type,
                upsert: false
            });
        if (error) throw new Error(`Website image upload failed. ${error.message}`);
        const { data } = client.storage.from("website-assets").getPublicUrl(path);
        if (!data?.publicUrl) throw new Error("The uploaded image URL could not be created.");
        return data.publicUrl;
    };

    const listArticles = async ({ search = "", status = "all", page = 1, pageSize = 20 } = {}) => {
        if (!client) {
            return { articles: [], total: 0, page: 1, pageSize: 20 };
        }

        const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
        const safePageSize = Math.min(50, Math.max(1, Number.parseInt(pageSize, 10) || 20));
        const offset = (safePage - 1) * safePageSize;
        let query = client
            .from("articles")
            .select("id, slug, title, excerpt, category, content_type, related_service_url, status, noindex, published_at, updated_at", { count: "exact" })
            .order("updated_at", { ascending: false })
            .range(offset, offset + safePageSize - 1);

        if (Array.isArray(status)) {
            query = query.in("status", status);
        } else {
            const safeStatus = String(status || "all").trim().toLowerCase();
            if (safeStatus !== "all") query = query.eq("status", safeStatus);
        }

        const safeSearch = String(search || "").replace(/[^a-z0-9\s-]/gi, " ").replace(/\s+/g, " ").trim();
        if (safeSearch) query = query.or(`title.ilike.%${safeSearch}%,slug.ilike.%${safeSearch}%,excerpt.ilike.%${safeSearch}%`);

        const { data, error, count } = await query;
        if (error) throw mapTableError(error, "public.articles");

        return { articles: Array.isArray(data) ? data : [], total: Number(count || 0), page: safePage, pageSize: safePageSize };
    };

    const getArticle = async (id) => {
        if (!client) {
            throw new Error("Supabase is not configured.");
        }

        const { data, error } = await client
            .from("articles")
            .select("*")
            .eq("id", id)
            .maybeSingle();

        if (error) {
            throw mapTableError(error, "public.articles");
        }

        return data || null;
    };

    const saveArticle = async (article) => {
        if (!client) {
            throw new Error("Supabase is not configured.");
        }

        const user = await getSessionUser();
        if (!user) {
            throw new Error("You must be signed in.");
        }

        const slug = String(article.slug || "").trim().toLowerCase();
        const title = String(article.title || "").trim();
        const contentHtml = String(article.contentHtml || "").trim();
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
            throw new Error("Use a URL slug with lowercase letters, numbers, and hyphens.");
        }
        if (!title || !contentHtml) {
            throw new Error("Article title and content are required.");
        }

        const status = ["draft", "review", "published", "archived"].includes(article.status)
            ? article.status
            : "draft";
        const row = {
            slug,
            title,
            excerpt: String(article.excerpt || "").trim(),
            category: String(article.category || "Insurance").trim(),
            content_type: String(article.contentType || "Guide").trim(),
            content_html: contentHtml,
            author_name: String(article.authorName || "").trim(),
            author_credentials: String(article.authorCredentials || "").trim(),
            reviewer_name: String(article.reviewerName || "").trim(),
            reviewer_credentials: String(article.reviewerCredentials || "").trim(),
            cover_image_url: String(article.coverImageUrl || "").trim(),
            cover_image_alt: String(article.coverImageAlt || "").trim(),
            related_service_url: String(article.relatedServiceUrl || "").trim(),
            og_title: String(article.ogTitle || "").trim(),
            og_description: String(article.ogDescription || "").trim(),
            canonical_url: String(article.canonicalUrl || "").trim(),
            sources: Array.isArray(article.sources) ? article.sources : [],
            status,
            noindex: article.noindex !== false,
            published_at: status === "published" ? (article.publishedAt || new Date().toISOString()) : null,
            updated_at: new Date().toISOString(),
            updated_by: user.id
        };

        const request = article.id
            ? client.from("articles").update(row).eq("id", article.id)
            : client.from("articles").insert(row);
        const { data, error } = await request.select().single();

        if (error) {
            throw mapTableError(error, "public.articles");
        }

        return data;
    };

    const requireUser = async () => {
        if (!client) {
            throw new Error("Supabase is not configured.");
        }
        const user = await getSessionUser();
        if (!user) {
            throw new Error("You must be signed in.");
        }
        return user;
    };

    const getAccessToken = async () => {
        const { data } = await client.auth.getSession();
        return data && data.session ? data.session.access_token : "";
    };

    const getMyProfile = async () => {
        if (!client) return null;
        const user = await getSessionUser();
        if (!user) return null;
        const { data, error } = await client
            .from("profiles")
            .select("id, email, full_name, role, active, is_owner, role_title, permissions")
            .eq("id", user.id)
            .maybeSingle();
        if (error) throw mapTableError(error, "public.profiles");
        return data || null;
    };

    const listProfiles = async () => {
        await requireUser();
        const { data, error } = await client.rpc("get_team_accounts");
        if (error) throw error;
        if (!Array.isArray(data)) throw new Error("The team account report returned an invalid response.");
        return data;
    };
    const listArticleAssignees = async () => {
        await requireUser();
        const { data, error } = await client.rpc("list_article_assignees");
        if (error) throw error;
        if (!Array.isArray(data)) throw new Error("The article assignee directory returned an invalid response.");
        return data;
    };

    const updateProfile = async (id, changes) => {
        await requireUser();
        const row = {};
        if (typeof changes?.roleTitle === "string") row.role_title = changes.roleTitle.trim().slice(0, 80);
        if (changes?.permissions) row.permissions = window.ShieldAccess.normalize(changes.permissions);
        if (changes && typeof changes.active === "boolean") row.active = changes.active;
        if (changes && typeof changes.fullName === "string") row.full_name = changes.fullName.trim().slice(0, 120);
        const { data, error } = await client.from("profiles").update(row).eq("id", id).select("id").single();
        if (error) throw mapTableError(error, "public.profiles");
        if (!data) throw new Error("The team member could not be updated. Reload and verify your admin access.");
    };

    const countArticleBuckets = async () => {
        const counts = { draft: 0, review: 0, published: 0, archived: 0 };
        if (!client) return counts;

        const head = { count: "exact", head: true };
        const results = await Promise.all([
            client.from("article_drafts").select("id", head).in("workflow_status", ["draft", "changes_requested"]),
            client.from("article_drafts").select("id", head).eq("workflow_status", "in_review"),
            client.from("articles").select("id", head).eq("status", "published"),
            client.from("articles").select("id", head).eq("status", "archived")
        ]);
        ["draft", "review", "published", "archived"].forEach((key, index) => {
            if (results[index].error) throw mapTableError(results[index].error, "public.article_drafts");
            counts[key] = Number(results[index].count || 0);
        });
        return counts;
    };

    const setArticleStatus = async (id, status) => {
        const user = await requireUser();
        if (!["published", "archived"].includes(status)) {
            throw new Error("Unknown article status.");
        }

        const publishing = status === "published";
        const { error } = await client
            .from("articles")
            .update({ status, noindex: !publishing, updated_at: new Date().toISOString(), updated_by: user.id })
            .eq("id", id);
        if (error) {
            throw mapTableError(error, "public.articles");
        }

        if (publishing) {
            const { error: dateError } = await client
                .from("articles")
                .update({ published_at: new Date().toISOString() })
                .eq("id", id)
                .is("published_at", null);
            if (dateError) throw mapTableError(dateError, "public.articles");
        }
    };

    const draftListColumns = "id, article_id, slug, title, excerpt, category, related_service_url, workflow_status, review_notes, author_id, assigned_to, submitted_at, updated_at, author:profiles!article_drafts_author_id_fkey(full_name, email), assignee:profiles!article_drafts_assigned_to_fkey(full_name, email)";

    const listDrafts = async ({ workflow = ["draft", "changes_requested"], search = "", page = 1, pageSize = 10 } = {}) => {
        await requireUser();
        const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
        const safePageSize = Math.min(50, Math.max(1, Number.parseInt(pageSize, 10) || 10));
        const offset = (safePage - 1) * safePageSize;
        let query = client
            .from("article_drafts")
            .select(draftListColumns, { count: "exact" })
            .in("workflow_status", workflow)
            .order("updated_at", { ascending: false })
            .range(offset, offset + safePageSize - 1);

        const safeSearch = String(search || "").replace(/[^a-z0-9\s-]/gi, " ").replace(/\s+/g, " ").trim();
        if (safeSearch) query = query.or(`title.ilike.%${safeSearch}%,excerpt.ilike.%${safeSearch}%`);

        const { data, error, count } = await query;
        if (error) throw mapTableError(error, "public.article_drafts");
        return { articles: Array.isArray(data) ? data : [], total: Number(count || 0), page: safePage, pageSize: safePageSize };
    };

    const getDraft = async (id) => {
        await requireUser();
        const { data, error } = await client.from("article_drafts").select("*").eq("id", id).maybeSingle();
        if (error) throw mapTableError(error, "public.article_drafts");
        return data || null;
    };

    const saveDraft = async (draft) => {
        const user = await requireUser();
        const slug = String(draft.slug || "").trim().toLowerCase();
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
            throw new Error("Use a title with letters or numbers so the article link can be created.");
        }

        const row = {
            slug,
            title: String(draft.title || "").trim(),
            excerpt: String(draft.excerpt || "").trim(),
            category: String(draft.category || "Insurance").trim(),
            content_type: String(draft.contentType || "Guide").trim(),
            content_html: String(draft.contentHtml || "").trim(),
            author_name: String(draft.authorName || "").trim(),
            author_credentials: String(draft.authorCredentials || "").trim(),
            reviewer_name: String(draft.reviewerName || "").trim(),
            reviewer_credentials: String(draft.reviewerCredentials || "").trim(),
            cover_image_url: String(draft.coverImageUrl || "").trim(),
            cover_image_alt: String(draft.coverImageAlt || "").trim(),
            related_service_url: String(draft.relatedServiceUrl || "").trim(),
            og_title: String(draft.ogTitle || "").trim(),
            og_description: String(draft.ogDescription || "").trim(),
            canonical_url: String(draft.canonicalUrl || "").trim(),
            sources: Array.isArray(draft.sources) ? draft.sources : [],
            published_at: draft.publishedAt || null
        };

        const recoverConfirmedInsert = async () => {
            const existing = await getDraft(draft.createId);
            if (!existing || !Object.keys(row).every(key => JSON.stringify(existing[key]) === JSON.stringify(row[key]))) {
                throw new Error("This draft was changed in another tab. Open the saved draft before retrying; your recovery copy is retained.");
            }
            return existing;
        };
        let request;
        if (draft.id) {
            request = client.from("article_drafts").update(row).eq("id", draft.id);
            if (draft.expectedUpdatedAt) request = request.eq("updated_at", draft.expectedUpdatedAt);
        } else {
            request = client.from("article_drafts").insert({ ...row, author_id: user.id, ...(draft.createId ? { id: draft.createId } : {}) });
        }
        const { data, error } = await request.select().maybeSingle();
        if (error?.code === "23505" && draft.createId && !draft.id && /article_drafts_pkey/.test(error.message || "")) return recoverConfirmedInsert();
        if (error) throw mapTableError(error, "public.article_drafts");
        if (!data) throw new Error("This draft changed in another tab or is no longer editable. Reopen it before saving. Your browser recovery copy is retained.");
        return data;
    };

    const deleteDraft = async (id) => {
        await requireUser();
        const { error } = await client.from("article_drafts").delete().eq("id", id);
        if (error) throw mapTableError(error, "public.article_drafts");
    };

    const callWorkflow = async (name, args) => {
        await requireUser();
        const { data, error } = await client.rpc(name, args);
        if (error) throw error;
        return data || {};
    };

    const sendNotificationEmails = async (notificationIds) => {
        const ids = Array.isArray(notificationIds) ? notificationIds.filter(Boolean) : [];
        if (!ids.length || !client) return;
        try {
            const token = await getAccessToken();
            await fetch(getApiEndpoint("/api/notify-article-event"), {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                body: JSON.stringify({ notificationIds: ids })
            });
        } catch (error) {
            console.warn("Email notification could not be sent.", error);
        }
    };

    // Workflow actions return the ids of the in-app alerts they created so matching emails can be sent.
    const runWorkflowAction = async (name, args) => {
        const result = await callWorkflow(name, args);
        void sendNotificationEmails(result.notification_ids);
        return result;
    };

    const submitDraft = (id) => runWorkflowAction("submit_draft", { p_id: id });
    const requestChanges = (id, note) => runWorkflowAction("request_changes", { p_id: id, p_note: note });
    const publishDraft = (id) => runWorkflowAction("publish_draft", { p_id: id });
    const assignDraft = (id, userId, note) => runWorkflowAction("assign_draft", { p_id: id, p_assignee: userId, p_note: note || "" });
    const reviseArticle = (articleId, userId, note) => runWorkflowAction("create_draft_from_article", { p_article_id: articleId, p_assignee: userId || null, p_note: note || "" });
    const withdrawDraft = async (id) => { await callWorkflow("withdraw_draft", { p_id: id }); };

    const listNotifications = async ({ limit = 20 } = {}) => {
        await requireUser();
        const { data, error } = await client
            .from("notifications")
            .select("id, type, title, body, link, read_at, created_at")
            .order("created_at", { ascending: false })
            .limit(Math.min(50, Math.max(1, limit)));
        if (error) throw mapTableError(error, "public.notifications");
        return Array.isArray(data) ? data : [];
    };

    const markNotificationsRead = async (ids) => {
        await callWorkflow("mark_notifications_read", { p_ids: Array.isArray(ids) && ids.length ? ids : null });
    };

    const inviteUser = async ({ email, fullName, roleTitle, permissions, action = "invite" }) => {
        await requireUser();
        const token = await getAccessToken();
        const response = await fetch(getApiEndpoint("/api/invite-user"), {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
            body: JSON.stringify({ email, fullName, roleTitle, permissions, action })
        });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) {
            throw new Error(body.error || "The invitation could not be sent.");
        }
        return body;
    };

    const sendPasswordReset = async (email) => {
        const response = await fetch(getApiEndpoint("/api/invite-user?flow=recovery"), {
            method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email })
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Unable to request a password reset email.");
    };

    const setPassword = async (password) => {
        if (!client) throw new Error("Supabase is not configured.");
        const { error } = await client.auth.updateUser({ password });
        if (error) throw error;
        rememberAccountSetup("", "");
    };
    const recordDashboardVisit = async () => {
        const { error } = await client.rpc("record_dashboard_visit");
        if (error) throw error;
    };
    const listAccountAudit = async () => {
        await requireUser();
        const { data, error } = await client.from("account_audit").select("id, subject_id, action, details, created_at").order("created_at", { ascending: false }).limit(50);
        if (error) throw error;
        return data || [];
    };

    const getPendingAuthType = () => pendingAuthType;

    const deleteArticle = async (id) => {
        if (!client) {
            throw new Error("Supabase is not configured.");
        }

        const user = await getSessionUser();
        if (!user) {
            throw new Error("You must be signed in.");
        }

        const { error } = await client.from("articles").delete().eq("id", id);
        if (error) {
            throw mapTableError(error, "public.articles");
        }
    };

    const resourceColumns = "id, type, title, description, url, icon, sort_order, published";

    const listPublishedResources = async () => {
        if (!client) {
            return [];
        }
        const { data, error } = await client
            .from("resources")
            .select(resourceColumns)
            .eq("published", true)
            .order("sort_order", { ascending: true })
            .order("title", { ascending: true });
        if (error) {
            throw mapTableError(error, "public.resources");
        }
        return Array.isArray(data) ? data : [];
    };

    const listResources = async () => {
        if (!client) {
            throw new Error("Supabase is not configured.");
        }
        const rows = [];
        let total;
        do {
            const { data, error, count } = await client
                .from("resources")
                .select(resourceColumns, { count: "exact" })
                .order("type", { ascending: true })
                .order("sort_order", { ascending: true })
                .order("id", { ascending: true })
                .range(rows.length, rows.length + 499);
            if (error) throw mapTableError(error, "public.resources");
            if (!Array.isArray(data) || !Number.isInteger(count) || count < 0) {
                throw new Error("The shared resource catalog returned an invalid response.");
            }
            total = count;
            if (!data.length && rows.length < total) {
                throw new Error("The shared resource catalog could not be loaded completely. Refresh to retry.");
            }
            rows.push(...data);
        } while (rows.length < total);
        return rows;
    };

    const saveResource = async (resource) => {
        if (!client) {
            throw new Error("Supabase is not configured.");
        }
        const user = await getSessionUser();
        if (!user) {
            throw new Error("You must be signed in.");
        }
        const row = {
            type: resource.type,
            title: String(resource.title || "").trim(),
            description: String(resource.description || "").trim(),
            url: String(resource.url || "").trim(),
            icon: String(resource.icon || "link").trim().toLowerCase() || "link",
            sort_order: Number.parseInt(resource.sort_order, 10) || 0,
            published: resource.published !== false,
            updated_at: new Date().toISOString(),
            updated_by: user.id
        };
        const request = resource.id
            ? client.from("resources").update(row).eq("id", resource.id)
            : client.from("resources").insert(row);
        const { error } = await request;
        if (error) {
            throw mapTableError(error, "public.resources");
        }
    };

    const deleteResource = async (id) => {
        if (!client) {
            throw new Error("Supabase is not configured.");
        }
        const { error } = await client.from("resources").delete().eq("id", id);
        if (error) {
            throw mapTableError(error, "public.resources");
        }
    };

    const legalDocumentColumns = "id, slug, title, effective_date, last_revised, content_html, pdf_url, updated_at, updated_by";

    const normalizeLegalDocumentRow = (row) => row ? ({
        id: row.id,
        slug: row.slug,
        title: row.title || "",
        effectiveDate: row.effective_date || "",
        lastRevised: row.last_revised || "",
        contentHtml: row.content_html || "",
        pdfUrl: row.pdf_url || "",
        updatedAt: row.updated_at || ""
    }) : null;

    const listLegalDocuments = async () => {
        if (!client) return [];
        const { data, error } = await client
            .from("legal_documents")
            .select(legalDocumentColumns)
            .order("slug", { ascending: true });
        if (error) throw mapTableError(error, "public.legal_documents");
        return Array.isArray(data) ? data.map(normalizeLegalDocumentRow) : [];
    };

    const getLegalDocument = async (slug) => {
        if (!client) return null;
        const { data, error } = await client
            .from("legal_documents")
            .select(legalDocumentColumns)
            .eq("slug", String(slug || ""))
            .maybeSingle();
        if (error) throw mapTableError(error, "public.legal_documents");
        return normalizeLegalDocumentRow(data);
    };

    const saveLegalDocument = async (document) => {
        if (!client) throw new Error("Supabase is not configured.");
        const user = await getSessionUser();
        if (!user) throw new Error("You must be signed in.");
        const slug = String(document.slug || "").trim();
        if (!["terms-of-use", "privacy-policy"].includes(slug)) {
            throw new Error("Choose a supported legal document.");
        }
        const row = {
            slug,
            title: String(document.title || "").trim(),
            effective_date: document.effectiveDate || null,
            last_revised: document.lastRevised || null,
            content_html: String(document.contentHtml || ""),
            pdf_url: String(document.pdfUrl || "").trim() || null,
            updated_at: new Date().toISOString(),
            updated_by: user.id
        };
        const { data: existing, error: lookupError } = await client
            .from("legal_documents")
            .select("id")
            .eq("slug", slug)
            .maybeSingle();
        if (lookupError) throw mapTableError(lookupError, "public.legal_documents");
        const request = existing
            ? client.from("legal_documents").update(row).eq("id", existing.id)
            : client.from("legal_documents").insert(row);
        const { error } = await request;
        if (error) throw mapTableError(error, "public.legal_documents");
    };

    const listPublishedArticles = async ({ category = "", serviceUrl = "", search = "", page = 1, pageSize = 9 } = {}) => {
        if (!client) {
            return { articles: [], total: 0, page: 1, pageSize: 9 };
        }

        const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
        const safePageSize = Math.min(24, Math.max(1, Number.parseInt(pageSize, 10) || 9));
        const offset = (safePage - 1) * safePageSize;
        let query = client
            .from("articles")
            .select("id, slug, title, excerpt, category, content_type, published_at, cover_image_alt, related_service_url, og_title, og_description, canonical_url, noindex, sources", { count: "exact" })
            .eq("status", "published")
            .lte("published_at", new Date().toISOString())
            .order("published_at", { ascending: false })
            .range(offset, offset + safePageSize - 1);

        const safeCategory = String(category || "").trim();
        if (safeCategory) {
            query = query.eq("category", safeCategory);
        }

        const safeServiceUrl = String(serviceUrl || "").trim();
        if (safeServiceUrl) {
            query = query.eq("related_service_url", safeServiceUrl);
        }

        const safeSearch = String(search || "").replace(/[^a-z0-9\s-]/gi, " ").replace(/\s+/g, " ").trim();
        if (safeSearch) {
            query = query.or(`title.ilike.%${safeSearch}%,excerpt.ilike.%${safeSearch}%`);
        }

        const { data, error, count } = await query;
        if (error) {
            throw mapTableError(error, "public.articles");
        }

        return { articles: Array.isArray(data) ? data : [], total: Number(count || 0), page: safePage, pageSize: safePageSize };
    };

    const getPublishedArticle = async (slug) => {
        if (!client) {
            return null;
        }

        const { data, error } = await client
            .from("articles")
            .select("id, slug, title, excerpt, category, content_type, content_html, published_at, updated_at, author_name, author_credentials, reviewer_name, reviewer_credentials, cover_image_url, cover_image_alt, related_service_url, og_title, og_description, canonical_url, noindex, sources")
            .eq("slug", String(slug || ""))
            .eq("status", "published")
            .lte("published_at", new Date().toISOString())
            .maybeSingle();

        if (error) {
            throw mapTableError(error, "public.articles");
        }

        return data || null;
    };

    const getLeadSearchText = (row) => {
        const metadata = row && row.metadata && typeof row.metadata === "object" ? row.metadata : {};
        const attribution = metadata.campaignAttribution && typeof metadata.campaignAttribution === "object" ? metadata.campaignAttribution : {};
        const touchText = (touch) => {
            if (!touch || typeof touch !== "object") return "";
            const clickIds = touch.clickIds && typeof touch.clickIds === "object" ? Object.values(touch.clickIds) : [];
            return [touch.utm_source, touch.utm_medium, touch.utm_campaign, touch.utm_content, touch.utm_term, touch.landingPage, ...clickIds].filter(Boolean).join(" ");
        };
        return [
            row.client_name, row.email, row.phone, row.insurance_line, row.risk_details,
            row.source, row.source_page, row.intake_route, row.submission_id,
            metadata.businessName, metadata.businessType, metadata.coverageInterest,
            touchText(attribution.firstTouch), touchText(attribution.lastTouch)
        ].filter(Boolean).join(" ").toLowerCase();
    };

    const listLeadPage = async (options = {}) => {
        if (!client) throw new Error("Supabase is not configured.");
        const page = Math.max(1, Math.floor(Number(options.page) || 1));
        const pageSize = 25;
        const query = String(options.query || "").trim().slice(0, 120);
        const statuses = ["New", "In Progress", "Quoted"];
        if (options.status && options.status !== "All" && !statuses.includes(options.status)) throw new Error("Invalid lead status.");
        const filtered = (request) => {
            if (query) {
                const term = query.replace(/[\\%_(),."']/g, " ").trim().replace(/\s+/g, " ");
                if (!term) throw new Error("Enter a name, contact, coverage, or campaign to search.");
                request = request.or(["client_name", "email", "phone", "insurance_line", "risk_details", "source",
                    "metadata->campaignAttribution->lastTouch->>utm_campaign",
                    "metadata->campaignAttribution->firstTouch->>utm_campaign"].map((field) => `${field}.ilike.%${term}%`).join(","));
            }
            if (options.line) request = request.eq("insurance_line", options.line);
            if (options.source) request = request.eq("source", options.source);
            for (const [field, operator] of [["from", "gte"], ["to", "lt"]]) {
                if (!options[field]) continue;
                const raw = String(options[field]);
                const date = new Date(`${raw}T00:00:00Z`);
                if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== raw) throw new Error("Enter a valid date.");
                if (field === "to") date.setUTCDate(date.getUTCDate() + 1);
                request = request[operator]("submission_date", date.toISOString());
            }
            if (options.from && options.to && options.from > options.to) throw new Error("Start date must not be after end date.");
            return request;
        };
        let rows = filtered(client.from("leads").select("id, submission_id, created_at, submission_date, client_name, email, phone, insurance_line, risk_details, status, intake_route, source_page, source, metadata", { count: "exact" }));
        if (options.status && options.status !== "All") rows = rows.eq("status", options.status);
        rows = rows.order("submission_date", { ascending: false }).order("id", { ascending: false })
            .range((page - 1) * pageSize, page * pageSize - 1);
        const [result, ...counts] = await Promise.all([
            rows, ...statuses.map((status) => filtered(client.from("leads").select("id", { count: "exact", head: true })).eq("status", status))
        ]);
        for (const response of [result, ...counts]) if (response.error) throw mapTableError(response.error, "public.leads");
        return {
            rows: (result.data || []).map(toLeadRowShape), total: result.count || 0, page, pageSize,
            counts: Object.fromEntries(statuses.map((status, index) => [status, counts[index].count || 0]))
        };
    };

    const listLeads = async (query, status) => {
        const normalizedStatus = String(status || "").trim().toLowerCase();
        const showAllStatuses = !normalizedStatus || normalizedStatus === "all" || normalizedStatus.includes("all");
        const normalizedQuery = String(query || "").trim().toLowerCase();

        let dbRows = [];
        if (client) {
            const selectMatrix = [
                "id, submission_id, created_at, submission_date, client_name, email, phone, insurance_line, risk_details, status, intake_route, source_page, source, metadata",
                "id, created_at, submission_date, client_name, email, phone, insurance_line, risk_details, status, intake_route, source_page, source, metadata",
                "id, created_at, submission_date, client_name, email, phone, insurance_line, risk_details, status, intake_route, source_page, metadata",
                "id, created_at, submission_date, client_name, email, phone, insurance_line, risk_details, status, intake_route",
                "id, created_at, submission_date, client_name, email, phone, insurance_line, risk_details, status"
            ];

            let lastError = null;
            for (const selectClause of selectMatrix) {
                let request = client
                    .from("leads")
                    .select(selectClause)
                    .order("submission_date", { ascending: false })
                    .limit(250);

                if (!showAllStatuses) {
                    request = request.eq("status", normalizeStatusValue(status));
                }

                const { data, error } = await request;
                if (error) {
                    lastError = error;
                    continue;
                }

                dbRows = Array.isArray(data) ? data.map(toLeadRowShape).filter(Boolean) : [];
                lastError = null;
                break;
            }

            if (lastError) {
                throw mapTableError(lastError, "public.leads");
            }
        }

        const queued = readLocalLeadQueue();
        const localRows = queued
            .map((row, index) => normalizeQueueLeadToRow(row, index))
            .filter(Boolean)
            .filter((row) => {
                if (!showAllStatuses) {
                    return String(row.status || "").toLowerCase() === String(normalizeStatusValue(status) || "").toLowerCase();
                }
                return true;
            })
            .filter((row) => {
                if (!normalizedQuery) {
                    return true;
                }
                return getLeadSearchText(row).includes(normalizedQuery);
            });

        const submittedCacheRows = readLocalSubmittedLeads()
            .map((row) => toLeadRowShape(row))
            .filter(Boolean)
            .filter((row) => {
                if (!showAllStatuses) {
                    return String(row.status || "").toLowerCase() === String(normalizeStatusValue(status) || "").toLowerCase();
                }
                return true;
            })
            .filter((row) => {
                if (!normalizedQuery) {
                    return true;
                }
                return getLeadSearchText(row).includes(normalizedQuery);
            });

        const merged = dedupeLeadRows([...localRows, ...submittedCacheRows, ...dbRows])
            .filter((row) => !normalizedQuery || getLeadSearchText(row).includes(normalizedQuery))
            .sort((a, b) => {
                const aDate = new Date(a.submission_date || a.created_at || 0).getTime();
                const bDate = new Date(b.submission_date || b.created_at || 0).getTime();
                return bDate - aDate;
            })
            .slice(0, 250);

        return merged;
    };

    const updateLeadStatus = async (leadId, status) => {
        const normalizedStatus = normalizeStatusValue(status);
        const leadIdString = String(leadId || "");
        if (leadIdString.startsWith("local-")) {
            const queue = readLocalLeadQueue();
            const idxById = queue.findIndex((row) => String(row && row.id || "") === leadIdString);
            const index = idxById >= 0 ? idxById : (Number(leadIdString.split("local-")[1]) - 1);
            if (index >= 0 && index < queue.length) {
                queue[index] = { ...(queue[index] || {}), id: leadIdString, status: normalizedStatus };
                writeLocalLeadQueue(queue);
            }
            return;
        }

        if (!client) {
            throw new Error("Supabase is not configured.");
        }

        const { error } = await client
            .from("leads")
            .update({ status: normalizedStatus })
            .eq("id", Number(leadId));

        if (error) {
            throw mapTableError(error, "public.leads");
        }
    };

    const getIntegrationSettings = async () => {
        if (!client) {
            throw new Error("Supabase is not configured.");
        }

        const [privateResult, runtimeResult] = await Promise.all([
            client
                .from("integration_settings")
                .select("crm_api_key")
                .eq("singleton_key", singletonKey)
                .single(),
            client
                .from("public_runtime_settings")
                .select("crm_webhook_url, notification_webhook_url, pipeline_webhook_url, carrier_url_business, carrier_url_home, carrier_url_auto")
                .eq("singleton_key", singletonKey)
                .single()
        ]);

        if (privateResult.error) {
            throw mapTableError(privateResult.error, "public.integration_settings");
        }
        if (runtimeResult.error) {
            throw mapTableError(runtimeResult.error, "public.public_runtime_settings");
        }

        return {
            crmApiKey: privateResult.data.crm_api_key || "",
            crmWebhookUrl: runtimeResult.data.crm_webhook_url || "",
            notificationWebhookUrl: runtimeResult.data.notification_webhook_url || "",
            pipelineWebhookUrl: runtimeResult.data.pipeline_webhook_url || "",
            carrierUrlBusiness: runtimeResult.data.carrier_url_business || "",
            carrierUrlHome: runtimeResult.data.carrier_url_home || "",
            carrierUrlAuto: runtimeResult.data.carrier_url_auto || ""
        };
    };

    const saveIntegrationSettings = async (settings) => {
        if (!client) {
            throw new Error("Supabase is not configured.");
        }

        const user = await getSessionUser();
        if (!user) {
            throw new Error("You must be signed in.");
        }

        const privatePayload = {
            singleton_key: singletonKey,
            updated_at: new Date().toISOString(),
            updated_by: user.id
        };
        const hasKey = Object.hasOwn(settings, "crmApiKey");
        if (hasKey) privatePayload.crm_api_key = String(settings.crmApiKey || "").trim();
        const runtimePayload = {
            singleton_key: singletonKey,
            updated_at: new Date().toISOString(),
            updated_by: user.id
        };
        const runtimeFields = {
            crmWebhookUrl: "crm_webhook_url", notificationWebhookUrl: "notification_webhook_url",
            pipelineWebhookUrl: "pipeline_webhook_url", carrierUrlBusiness: "carrier_url_business",
            carrierUrlHome: "carrier_url_home", carrierUrlAuto: "carrier_url_auto"
        };
        Object.entries(runtimeFields).forEach(([key, column]) => {
            if (!Object.hasOwn(settings, key)) return;
            const value = String(settings[key] || "").trim();
            if (value) {
                let url;
                try { url = new URL(value); } catch (_) { throw new Error("Integration URLs must be valid HTTP(S) addresses."); }
                if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) throw new Error("Integration URLs must use HTTP(S) without embedded credentials.");
            }
            runtimePayload[column] = value;
        });
        if (hasKey) {
            const { error } = await client.from("integration_settings").upsert(privatePayload, { onConflict: "singleton_key" });
            if (error) throw mapTableError(error, "public.integration_settings");
        }
        if (Object.keys(runtimePayload).length > 3) {
            const { error } = await client.from("public_runtime_settings").upsert(runtimePayload, { onConflict: "singleton_key" });
            if (error) throw new Error(`${hasKey ? "The private API key was saved, but endpoint settings failed. Retry to finish saving. " : ""}${mapTableError(error, "public.public_runtime_settings").message}`);
        }
    };

    const getRuntimeSettings = async () => {
        if (!client) {
            return {};
        }

        const { data, error } = await client
            .from("public_runtime_settings")
            .select("crm_webhook_url, notification_webhook_url, pipeline_webhook_url, carrier_url_business, carrier_url_home, carrier_url_auto")
            .eq("singleton_key", singletonKey)
            .single();

        if (error) {
            return {};
        }

        return {
            crmWebhookUrl: data.crm_webhook_url || "",
            notificationWebhookUrl: data.notification_webhook_url || "",
            pipelineWebhookUrl: data.pipeline_webhook_url || "",
            carrierUrlBusiness: data.carrier_url_business || "",
            carrierUrlHome: data.carrier_url_home || "",
            carrierUrlAuto: data.carrier_url_auto || ""
        };
    };

    const createLead = async (lead) => {
        const classification = deriveLeadClassification(lead || {});
        const baseMetadata = lead && typeof lead.metadata === "object" ? lead.metadata : {};
        const submissionId = String(lead.submissionId || baseMetadata.submissionId || createSubmissionId());
        const existingRoutingContext = baseMetadata.routingContext && typeof baseMetadata.routingContext === "object"
            ? baseMetadata.routingContext
            : {};

        const enrichedMetadata = {
            ...baseMetadata,
            routingContext: {
                ...existingRoutingContext,
                sourceChannel: classification.sourceChannel,
                entryType: classification.entryType,
                selectedLine: classification.selectedLine,
                lineBucket: classification.primaryLine,
                bundleRequested: classification.bundleRequested,
                bundleLines: classification.bundleLines,
                priorityTier: classification.bundleRequested ? "high-bundle" : "standard"
            }
        };

        const payload = {
            submission_id: submissionId,
            website: String(lead.website || "").trim(),
            submission_date: new Date().toISOString(),
            client_name: String(lead.clientName || "").trim(),
            email: String(lead.email || "").trim(),
            phone: String(lead.phone || "").trim(),
            insurance_line: classification.primaryLine,
            risk_details: String(lead.riskDetails || "").trim(),
            status: "New",
            intake_route: String(lead.intakeRoute || "general").trim(),
            source_page: String(lead.sourcePage || window.location.pathname || "contact"),
            source: String(baseMetadata.crmSource || classification.sourceChannel || "website").trim() || "website",
            needs_enrichment: baseMetadata.needs_enrichment !== false,
            ai_status: baseMetadata.needs_enrichment === false ? "not_requested" : "pending",
            lead_context: baseMetadata.lead_context && typeof baseMetadata.lead_context === "object"
                ? baseMetadata.lead_context
                : {
                    routingContext: enrichedMetadata.routingContext,
                    guide: enrichedMetadata.guide || {},
                    assets: enrichedMetadata.assets || {}
                },
            producer_id: String(baseMetadata.producer_id || "").trim() || null,
            metadata: enrichedMetadata
        };

        enqueueLocalLead(payload, "Awaiting secure server receipt.");
        try {
            const result = await postLeadToApi(payload);
            if (result && result.spam) {
                removeQueuedLead(submissionId);
                return { id: `spam-${submissionId}`, submission_id: submissionId, spam: true };
            }
            const createdRow = toLeadRowShape(result && result.lead ? result.lead : {
                id: `submitted-${Date.now()}`,
                created_at: payload.submission_date,
                ...payload
            });
            if (result && result.duplicate) createdRow.duplicate = true;
            removeQueuedLead(submissionId);
            cacheSubmittedLead(createdRow);
            return createdRow;
        } catch (error) {
            return enqueueLocalLead(payload, error.message || String(error));
        }
    };

    const pushLeadToPipeline = async (lead) => {
        await requireUser();
        const token = await getAccessToken();
        const response = await fetch(getApiEndpoint("/api/leads/push"), {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
            body: JSON.stringify({ id: lead && lead.id })
        });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) {
            const error = new Error(body.error || "The CRM did not confirm this push.");
            error.pipeline = body.pipeline || null;
            throw error;
        }
        return body;
    };

    const getLeadPipelineStatus = async (leadId) => {
        await requireUser();
        const token = await getAccessToken();
        const response = await fetch(getApiEndpoint(`/api/leads/push?id=${encodeURIComponent(leadId)}`), {
            headers: { Authorization: `Bearer ${token}` }
        });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.error || "Pipeline status is unavailable.");
        return body;
    };

    const getCarrierRoute = async (line) => {
        const runtimeSettings = await getRuntimeSettings();
        const normalized = String(line || "").toLowerCase();
        if (normalized.includes("business") || normalized.includes("commercial")) {
            return runtimeSettings.carrierUrlBusiness || "";
        }

        if (normalized.includes("home") || normalized.includes("property")) {
            return runtimeSettings.carrierUrlHome || "";
        }

        if (normalized.includes("auto") || normalized.includes("fleet")) {
            return runtimeSettings.carrierUrlAuto || "";
        }

        return runtimeSettings.carrierUrlBusiness || runtimeSettings.carrierUrlHome || runtimeSettings.carrierUrlAuto || "";
    };

    const recordAnalyticsEvent = async (event) => {
        if (!isReady) throw new Error("Shared analytics is not configured.");
        const response = await fetch(`${config.url.replace(/\/$/, "")}/rest/v1/rpc/record_analytics_event`, {
            method: "POST",
            keepalive: true,
            headers: {
                apikey: config.anonKey,
                ...(/^sb_publishable_/.test(config.anonKey) ? {} : { Authorization: `Bearer ${config.anonKey}` }),
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ p_event: event })
        });
        if (!response.ok) throw new Error(`Analytics collection failed (${response.status}). Apply analytics-schema.sql if it has not been installed.`);
    };

    const getAnalyticsReport = async (days) => {
        if (!client) throw new Error("Supabase is not configured.");
        const { data, error } = await client.rpc("get_analytics_report", { p_days: days });
        if (error) throw new Error(`Shared analytics could not load. Apply analytics-schema.sql and sign in as an admin. ${error.message}`);
        return data;
    };

    const getLeadReport = async (days) => {
        if (!client) throw new Error("Supabase is not configured.");
        const { data, error } = await client.rpc("get_lead_report", { p_days: days });
        if (error) throw new Error(`Lead totals could not load. Apply lead-report-schema.sql. ${error.message}`);
        return data;
    };

    window.ShieldBackend = {
        recordAnalyticsEvent,
        getAnalyticsReport,
        getLeadReport,
        isConfigured: isReady,
        getSessionUser,
        signIn,
        signOut,
        getSiteContent,
        saveSiteContent,
        uploadWebsiteAsset,
        listArticles,
        getArticle,
        saveArticle,
        getMyProfile,
        listProfiles,
        listArticleAssignees,
        recordDashboardVisit,
        listAccountAudit,
        initializeAccountAuth,
        updateProfile,
        countArticleBuckets,
        setArticleStatus,
        deleteArticle,
        listDrafts,
        getDraft,
        saveDraft,
        deleteDraft,
        submitDraft,
        withdrawDraft,
        requestChanges,
        publishDraft,
        assignDraft,
        reviseArticle,
        listNotifications,
        markNotificationsRead,
        inviteUser,
        sendPasswordReset,
        setPassword,
        getPendingAuthType,
        listPublishedArticles,
        getPublishedArticle,
        listLegalDocuments,
        getLegalDocument,
        saveLegalDocument,
        listPublishedResources,
        listResources,
        saveResource,
        deleteResource,
        listLeads,
        listLeadPage,
        updateLeadStatus,
        getIntegrationSettings,
        saveIntegrationSettings,
        createLead,
        pushLeadToPipeline,
        getLeadPipelineStatus,
        getCarrierRoute
    };
})();
