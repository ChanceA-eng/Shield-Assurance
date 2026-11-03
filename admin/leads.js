(function () {
    "use strict";
    const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
    const date = (value) => {
        const parsed = new Date(value);
        return Number.isFinite(parsed.getTime()) ? parsed.toLocaleString() : "Not recorded";
    };
    const touch = (row) => row.metadata?.campaignAttribution?.lastTouch || row.metadata?.campaignAttribution?.firstTouch || {};
    const ROUTES = { "business-review-v1": "Business coverage review", "personal-review-v1": "Personal coverage review",
        "coverage-guide-intake-v3": "Coverage guide", business: "Contact form", general: "General request" };
    const routeLabel = (value) => {
        const key = String(value || "").trim();
        if (!key) return "";
        if (ROUTES[key]) return ROUTES[key];
        const ad = key.match(/^ad-(\w+)-coverage-v\d+$/);
        if (ad) return `${ad[1][0].toUpperCase()}${ad[1].slice(1)} coverage ad page`;
        return key.replace(/-?intake-?/gi, "-").replace(/-v\d+$/, "").replace(/^-+|-+$/g, "").replace(/-+/g, " ").replace(/^\w/, (c) => c.toUpperCase());
    };
    const pipelineText = (status) => {
        if (!status) return "CRM status unavailable.";
        const manual = status.manual || null;
        const automatic = status.automatic || null;
        const lines = [];
        if (manual?.lastResult === "failed") lines.push(`Last push failed ${date(manual.lastAttemptAt)}: ${manual.lastError || "the CRM did not respond"}.`);
        if (manual?.lastPushedAt) lines.push(`In the CRM pipeline. Last pushed ${date(manual.lastPushedAt)}${manual.lastPushedBy ? ` by ${manual.lastPushedBy}` : ""}.`);
        if (automatic) lines.push(automatic.forwarded ? `Sent to the CRM automatically when submitted (${date(automatic.at)}).` : `Not sent automatically when submitted${automatic.error ? `: ${automatic.error}` : "."}`);
        if (!lines.length) lines.push("No CRM delivery recorded for this request yet.");
        if (status.configured === false) lines.push("The CRM connection is not configured on the server.");
        return lines.join(" ");
    };
    let rows = [];
    let page = 1;
    let request = 0;
    let timer;
    let focusReturn = null;
    const get = (id) => document.getElementById(id);
    const fields = { query: "leads-query", status: "leads-filter-status", line: "leads-filter-line",
        source: "leads-filter-source", from: "leads-filter-from", to: "leads-filter-to" };
    const filters = () => Object.fromEntries(Object.entries(fields).map(([key, id]) => [key, get(id).value.trim()]));
    const message = (copy, error = false) => {
        get("leads-message").textContent = copy;
        get("leads-message").dataset.state = error ? "error" : "ready";
    };
    const exportRows = (items) => {
        const quote = (value) => `"${String(value ?? "").replace(/^[=+@\t\r-]/, "'$&").replace(/"/g, '""')}"`;
        const header = ["Received", "Name", "Email", "Phone", "Coverage", "Status", "Request", "Submission ID", "Source", "Source page", "Route",
            "First source", "First medium", "First campaign", "First content", "First term", "First Google click ID", "First Facebook click ID", "First Microsoft click ID",
            "Last source", "Last medium", "Last campaign", "Last content", "Last term", "Last Google click ID", "Last Facebook click ID", "Last Microsoft click ID"];
        const csv = [header, ...items.map((row) => {
            const first = row.metadata?.campaignAttribution?.firstTouch || {};
            const last = row.metadata?.campaignAttribution?.lastTouch || {};
            return [row.submission_date || row.created_at, row.client_name, row.email, row.phone, row.insurance_line, row.status,
                row.risk_details, row.submission_id, row.source, row.source_page, routeLabel(row.intake_route),
                first.utm_source, first.utm_medium, first.utm_campaign, first.utm_content, first.utm_term, first.clickIds?.gclid, first.clickIds?.fbclid, first.clickIds?.msclkid,
                last.utm_source, last.utm_medium, last.utm_campaign, last.utm_content, last.utm_term, last.clickIds?.gclid, last.clickIds?.fbclid, last.clickIds?.msclkid];
        })].map((row) => row.map(quote).join(",")).join("\r\n");
        const url = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8;" }));
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = `shield-leads-${new Date().toISOString().slice(0, 10)}.csv`;
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    const refresh = async () => {
        const id = ++request;
        const options = filters();
        get("leads-results").setAttribute("aria-busy", "true");
        get("leads-refresh").disabled = true;
        get("export-leads-page").disabled = true;
        get("leads-previous").disabled = true;
        get("leads-next").disabled = true;
        message("Loading shared leads...");
        try {
            const result = await window.ShieldBackend.listLeadPage({ ...options, page });
            if (id !== request) return;
            if (page > 1 && (page - 1) * result.pageSize >= result.total) {
                page = Math.max(1, Math.ceil(result.total / result.pageSize));
                return await refresh();
            }
            rows = result.rows;
            const counts = result.counts;
            get("leads-count-all").textContent = Object.values(counts).reduce((a, b) => a + b, 0).toLocaleString();
            for (const [status, suffix] of [["New", "new"], ["In Progress", "progress"], ["Quoted", "quoted"]]) get(`leads-count-${suffix}`).textContent = counts[status].toLocaleString();
            document.querySelectorAll("[data-leads-status]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.leadsStatus === options.status)));
            get("leads-results").innerHTML = rows.length ? rows.map((row) => {
                const attribution = touch(row);
                return `<tr><th scope="row"><button type="button" data-open-lead="${escape(row.id)}">${escape(row.client_name || "Unnamed prospect")}</button><small>${escape(row.metadata?.businessName || row.email || row.phone || "No contact recorded")}</small></th><td>${escape(row.insurance_line || "Not recorded")}</td><td>${escape(attribution.utm_source || row.source || "Not recorded")}<small>${escape(attribution.utm_campaign || "")}</small></td><td>${escape(date(row.submission_date || row.created_at))}</td><td><span class="lead-badge" data-status="${escape(row.status)}">${escape(row.status)}</span></td><td><button type="button" data-open-lead="${escape(row.id)}" class="lead-open" aria-label="View request for ${escape(row.client_name)}">View &rarr;</button></td></tr>`;
            }).join("") : '<tr><td colspan="6" class="leads-empty">No submitted leads match these filters. Try clearing filters or choosing another date range.</td></tr>';
            const totalPages = Math.max(1, Math.ceil(result.total / result.pageSize));
            get("leads-page-label").textContent = `${result.total ? (page - 1) * result.pageSize + 1 : 0}-${Math.min(page * result.pageSize, result.total)} of ${result.total.toLocaleString()} requests · Page ${page} of ${totalPages}`;
            get("leads-previous").disabled = page <= 1;
            get("leads-next").disabled = page >= totalPages;
            get("export-leads-page").disabled = rows.length === 0;
            message("Connected to shared lead records. Export includes only the current page.");
        } catch (error) {
            if (id !== request) return;
            rows = [];
            get("leads-results").replaceChildren();
            for (const suffix of ["all", "new", "progress", "quoted"]) get(`leads-count-${suffix}`).textContent = "--";
            get("leads-page-label").textContent = "Leads unavailable";
            message(error.message || "Unable to load shared leads.", true);
            console.error("Lead workspace failed.", error);
        } finally {
            if (id === request) {
                get("leads-results").setAttribute("aria-busy", "false");
                get("leads-refresh").disabled = false;
            }
        }
    };
    document.addEventListener("DOMContentLoaded", () => {
        const dialog = document.createElement("dialog");
        dialog.className = "lead-drawer";
        dialog.setAttribute("aria-labelledby", "lead-detail-title");
        document.body.appendChild(dialog);
        dialog.addEventListener("close", () => {
            if (focusReturn?.isConnected) focusReturn.focus();
            else get("leads-refresh").focus();
        });
        const open = (row, trigger) => {
            focusReturn = trigger;
            const metadata = row.metadata || {};
            const first = metadata.campaignAttribution?.firstTouch || {};
            const last = touch(row);
            const entry = (label, value) => `<div><dt>${label}</dt><dd>${escape(value || "Not recorded")}</dd></div>`;
            dialog.innerHTML = `<header><div><p class="dashboard-eyebrow">COVERAGE REQUEST</p><h2 id="lead-detail-title">${escape(row.client_name || "Unnamed prospect")}</h2><p>${escape(date(row.submission_date || row.created_at))}</p></div><button type="button" data-detail-action="close" aria-label="Close lead details" class="dashboard-button">&times;</button></header>
                <div class="lead-drawer-body"><section><h3>Contact &amp; coverage</h3><dl>${entry("Business", metadata.businessName)}${entry("Email", row.email)}${entry("Phone", row.phone)}${entry("Preferred contact", metadata.preferredContactMethod)}${entry("ZIP", metadata.zip)}${entry("Coverage", metadata.coverageInterest || metadata.coverage || row.insurance_line)}</dl></section>
                <section><h3>Request</h3><p class="lead-request-copy">${escape(row.risk_details || "No additional details")}</p></section>
                <section><h3>Acquisition details</h3><dl>${entry("Source", row.source)}${entry("First touch", [first.utm_source, first.utm_medium, first.utm_campaign].filter(Boolean).join(" / "))}${entry("Last touch", [last.utm_source, last.utm_medium, last.utm_campaign].filter(Boolean).join(" / "))}${entry("Entry page", row.source_page)}${entry("Route", routeLabel(row.intake_route))}${entry("Submission ID", row.submission_id || row.id)}</dl></section>
                <section><h3>Manage request</h3><label class="lead-status-label" for="lead-detail-status">Status</label><select id="lead-detail-status">${["New", "In Progress", "Quoted"].map((status) => `<option${row.status === status ? " selected" : ""}>${status}</option>`).join("")}</select><div class="lead-detail-actions"><button type="button" data-detail-action="save" class="dashboard-button">Save status</button><button type="button" data-detail-action="export" class="dashboard-button">Export request</button><button type="button" data-detail-action="pipeline" class="dashboard-button">Push to pipeline</button><button type="button" data-detail-action="route" class="dashboard-button">Carrier routing</button></div><p id="lead-pipeline-status" class="lead-pipeline-status">${escape(row.metadata?.pipeline ? pipelineText({ manual: row.metadata.pipeline }) : "Checking CRM status...")}</p><p id="lead-detail-message" role="status" aria-live="polite"></p></section></div>`;
            const showPipeline = (status) => { const node = get("lead-pipeline-status"); if (node && dialog.dataset.leadId === String(row.id)) node.textContent = pipelineText(status); };
            dialog.dataset.leadId = String(row.id);
            window.ShieldBackend.getLeadPipelineStatus(row.id).then(showPipeline, () => showPipeline(row.metadata?.pipeline ? { manual: row.metadata.pipeline } : null));
            dialog.onclick = async (event) => {
                const button = event.target.closest("[data-detail-action]");
                if (!button) return;
                const action = button.dataset.detailAction;
                if (action === "close") { dialog.close(); return; }
                if (!window.ShieldAccess.can(window.ShieldCurrentProfile, action === "export" ? "leads.export" : "leads.edit")) {
                    get("lead-detail-message").textContent = "Your account does not have permission for this action.";
                    return;
                }
                if (action === "export") { exportRows([row]); return; }
                const status = get("lead-detail-message");
                const buttons = [...dialog.querySelectorAll("button:not([data-detail-action='close'])")];
                buttons.forEach((item) => { item.disabled = true; });
                status.textContent = "Working...";
                try {
                    if (action === "save") {
                        await window.ShieldBackend.updateLeadStatus(row.id, get("lead-detail-status").value);
                        row.status = get("lead-detail-status").value;
                        status.textContent = "Status saved.";
                        await refresh();
                    } else if (action === "pipeline") {
                        status.textContent = "Sending to the CRM...";
                        try {
                            const result = await window.ShieldBackend.pushLeadToPipeline(row);
                            row.metadata = { ...(row.metadata || {}), pipeline: result.pipeline };
                            status.textContent = result.message || "The CRM accepted this lead.";
                        } catch (error) {
                            if (error.pipeline) row.metadata = { ...(row.metadata || {}), pipeline: error.pipeline };
                            throw error;
                        } finally {
                            window.ShieldBackend.getLeadPipelineStatus(row.id).then(showPipeline, () => showPipeline({ manual: row.metadata?.pipeline }));
                        }
                    } else if (action === "route") {
                        const popup = window.open("about:blank", "_blank");
                        try {
                            const base = await window.ShieldBackend.getCarrierRoute(row.insurance_line);
                            if (!base) throw new Error("Carrier route URL is not configured.");
                            const url = new URL(base);
                            if (!["https:", "http:"].includes(url.protocol)) throw new Error("Carrier route URL must use HTTP or HTTPS.");
                            for (const [key, value] of Object.entries({ name: row.client_name, email: row.email, phone: row.phone, line: row.insurance_line, risk: row.risk_details })) url.searchParams.set(key, value || "");
                            if (!popup) throw new Error("Allow pop-ups to open the carrier route.");
                            popup.opener = null;
                            popup.location.replace(url.href);
                            status.textContent = "Carrier route opened.";
                        } catch (error) { popup?.close(); throw error; }
                    }
                } catch (error) {
                    status.textContent = error.message || "The action failed. Please try again.";
                    console.error("Lead action failed.", error);
                } finally { buttons.forEach((item) => { item.disabled = false; }); }
            };
            dialog.showModal();
            if (row.email) {
                const link = document.createElement("a");
                link.className = "dashboard-button";
                link.textContent = "Email prospect";
                link.href = `mailto:${encodeURIComponent(row.email)}`;
                dialog.querySelector(".lead-detail-actions").appendChild(link);
            }
            if (row.phone) {
                const link = document.createElement("a");
                link.className = "dashboard-button";
                link.textContent = "Call prospect";
                link.href = `tel:${String(row.phone).replace(/[^\d+]/g, "")}`;
                dialog.querySelector(".lead-detail-actions").appendChild(link);
            }
        };
        get("leads-results").addEventListener("click", (event) => {
            const button = event.target.closest("[data-open-lead]");
            if (!button) return;
            const row = rows.find((item) => String(item.id) === button.dataset.openLead);
            if (row) open(row, button);
        });
        const reload = () => { clearTimeout(timer); page = 1; void refresh(); };
        for (const id of Object.values(fields)) get(id).addEventListener(id === "leads-filter-status" || id.includes("-from") || id.includes("-to") ? "change" : "input", () => { clearTimeout(timer); timer = setTimeout(reload, 300); });
        document.querySelectorAll("[data-leads-status]").forEach((button) => button.addEventListener("click", () => { get(fields.status).value = button.dataset.leadsStatus; reload(); }));
        get("leads-clear").addEventListener("click", () => { for (const [key, id] of Object.entries(fields)) get(id).value = key === "status" ? "All" : ""; reload(); });
        get("leads-refresh").addEventListener("click", reload);
        get("leads-previous").addEventListener("click", () => { page--; void refresh(); });
        get("leads-next").addEventListener("click", () => { page++; void refresh(); });
        get("export-leads-page").addEventListener("click", () => exportRows(rows));
    });
    window.ShieldLeads = { refresh, pipelineText, routeLabel };
})();
