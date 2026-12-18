(function (root, factory) {
    const api = factory();
    if (typeof module === "object" && module.exports) module.exports = api;
    else root.ShieldDashboard = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
    "use strict";

    const number = (value) => new Intl.NumberFormat("en-US").format(value);
    const escape = (value) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
    const rate = (summary) => summary.starts ? summary.converting / summary.starts * 100 : 0;
    const duration = (seconds) => {
        const total = Math.round(seconds);
        return total >= 60 ? `${Math.floor(total / 60)}m ${total % 60}s` : `${total}s`;
    };
    const delta = (current, previous) => previous ? `${current >= previous ? "+" : ""}${((current - previous) / previous * 100).toFixed(1)}%` : current ? "New activity" : "No change";
    const dateLabel = (day) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
    const metrics = ["visitors", "views", "starts", "leads"];
    let report = null;
    let selectedMetric = "visitors";
    let requestId = 0;

    const validateReport = (value, days) => {
        const validCount = (n) => Number.isSafeInteger(n) && n >= 0;
        if (!value || value.days !== days || !value.current || !value.previous
            || !Array.isArray(value.series) || value.series.length !== days
            || !value.breakdowns || typeof value.breakdowns !== "object"
            || !Number.isFinite(Date.parse(value.generatedAt))) throw new Error("The analytics service returned an invalid report.");
        for (const summary of [value.current, value.previous]) {
            if (!["visitors", "views", "sessions", "starts", "leads", "selections", "faq_opens", "converting", "engaged", "seconds", "errors"].every((key) => validCount(summary[key]))
                || summary.converting > summary.starts) throw new Error("The analytics summary is invalid.");
        }
        const start = Date.parse(`${value.start}T00:00:00Z`);
        const end = Date.parse(`${value.end}T00:00:00Z`);
        if (value.timezone !== "UTC" || !Number.isFinite(start) || end - start !== (days - 1) * 86400000) throw new Error("The analytics reporting dates are invalid.");
        value.series.forEach((row, index) => {
            if (row.day !== new Date(start + index * 86400000).toISOString().slice(0, 10)
                || !metrics.every((key) => validCount(row[key]))) throw new Error("The analytics timeline is invalid.");
        });
        for (const kind of ["sources", "pages", "devices", "regions", "campaigns", "coverage", "faq_questions"]) {
            const rows = value.breakdowns[kind];
            if (rows !== undefined && (!Array.isArray(rows) || !rows.every((row) => typeof row.label === "string"
                && ["visitors", "views", "leads", "seconds", "selections", "faq_opens"].every((key) => validCount(row[key]))))) throw new Error("The analytics breakdown is invalid.");
        }
        return value;
    };

    const validateLeadReport = (value, analytics) => {
        const validCount = (n) => Number.isSafeInteger(n) && n >= 0;
        if (!value || value.days !== analytics.days || value.start !== analytics.start || value.end !== analytics.end
            || !["current", "previous", "allTime", "sinceTracking"].every((key) => validCount(value[key]))
            || value.current > value.allTime || value.sinceTracking > value.allTime
            || (value.trackingSince !== null && !Number.isFinite(Date.parse(value.trackingSince)))
            || !Array.isArray(value.series) || value.series.length !== analytics.series.length
            || !value.series.every((row, index) => row.day === analytics.series[index].day && validCount(row.leads))
            || !Array.isArray(value.sources) || !value.sources.every((row) => typeof row.label === "string" && validCount(row.leads))) {
            throw new Error("The lead report is invalid.");
        }
        return value;
    };

    // Lead totals come from the CRM leads table; analytics "leads" are consent-tracked success confirmations only.
    const mergeLeadReport = (analytics, leads) => {
        const summary = (period, received) => ({ ...analytics[period], confirmations: analytics[period].leads, leads: received });
        if (!leads) return {
            ...analytics, lead: null,
            current: summary("current", null), previous: summary("previous", null),
            series: analytics.series.map((row) => ({ ...row, confirmations: row.leads, leads: null }))
        };
        return {
            ...analytics,
            lead: { allTime: leads.allTime, sinceTracking: leads.sinceTracking, trackingSince: leads.trackingSince, sources: leads.sources },
            current: summary("current", leads.current), previous: summary("previous", leads.previous),
            series: analytics.series.map((row, index) => ({ ...row, confirmations: row.leads, leads: leads.series[index].leads }))
        };
    };

    const completionText = (summary) => summary.starts ? `${rate(summary).toFixed(1)}%` : "No tracked starts";

    const funnelHtml = (data) => {
        const current = data.current;
        const stages = [["Tracked sessions", current.sessions], ["Request started", current.starts], ["Started & completed", current.converting]];
        const baseline = Math.max(current.sessions, current.starts, 1);
        const completion = current.starts
            ? `<strong>${rate(current).toFixed(1)}<small>%</small></strong><p>${number(current.converting)} of ${number(current.starts)} tracked ${current.starts === 1 ? "start" : "starts"} completed</p>`
            : `<strong>--</strong><p>No consented request starts in this period</p>`;
        const lead = data.lead;
        const since = lead && lead.trackingSince ? new Date(lead.trackingSince).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "";
        const sources = lead ? lead.sources.filter((row) => row.leads > 0).slice(0, 4) : [];
        const reconcile = lead
            ? `<div class="dashboard-lead-reconcile"><div><span>Leads received <small>all visitors, from your CRM</small></span><strong>${number(current.leads)}</strong></div><div><span>Tracked success confirmations <small>visitors who accepted analytics</small></span><strong>${number(current.confirmations)}</strong></div>${sources.length ? `<ul>${sources.map((row) => `<li><span>${escape(row.label)}</span><b>${number(row.leads)}</b></li>`).join("")}</ul>` : ""}<p>${since ? `Funnel tracking began ${escape(since)} UTC; ${number(lead.sinceTracking)} of ${number(lead.allTime)} all-time leads arrived after it.` : `Funnel tracking has not recorded any events yet; ${number(lead.allTime)} all-time leads are in your CRM.`} Visitors who decline analytics still submit leads but are not part of the funnel.</p></div>`
            : `<div class="dashboard-lead-reconcile"><p>Lead totals are unavailable, so this card reflects consented analytics only.</p></div>`;
        return stages.map(([label, count], i) => `<div class="dashboard-funnel-stage"><div><span><b>0${i + 1}</b>${label}</span><strong>${number(count)}</strong></div><div class="dashboard-funnel-track"><span style="width:${count / baseline * 100}%"></span></div></div>`).join("")
            + `<div class="dashboard-completion"><span>Tracked completion</span>${completion}</div>${reconcile}`;
    };

    const insights = (data) => {
        const current = data.current;
        const previous = data.previous;
        if (!current.views && !current.starts && !current.leads) return [
            { tone: "neutral", title: "Your baseline starts here", copy: "No visits or leads were received in this period. Test a public page after accepting analytics, then refresh this report." }
        ];
        const items = [];
        const untracked = current.leads === null ? 0 : Math.max(0, current.leads - (current.confirmations || 0));
        if (untracked) items.push({
            tone: "neutral", title: `${number(current.leads)} ${current.leads === 1 ? "lead" : "leads"} received this period`,
            copy: `${number(untracked)} came from visitors who declined analytics${data.lead && data.lead.trackingSince && Date.parse(data.lead.trackingSince) > Date.parse(`${data.start}T00:00:00Z`) ? " or arrived before tracking began" : ""}, so they count as leads but not in the tracked funnel.`
        });
        if (previous.visitors) {
            const growth = (current.visitors - previous.visitors) / previous.visitors * 100;
            items.push({ tone: growth >= 0 ? "positive" : "attention", title: growth >= 0 ? "Your reach is growing" : "Reach is below the prior period", copy: `${Math.abs(growth).toFixed(1)}% ${growth >= 0 ? "more" : "fewer"} unique browsers than the previous ${data.days} days. Compare sources and campaign activity.` });
        } else items.push({ tone: "neutral", title: "Building your comparison", copy: "There is no visitor baseline in the prior period yet. Comparisons become more useful as collection continues." });
        const source = (data.breakdowns.sources || []).find((row) => row.views > 0);
        if (source) items.push({ tone: "neutral", title: "Your leading acquisition source", copy: `${source.label} brought ${number(source.views)} page views. Use campaign-tagged links to separate your outreach.` });
        if (current.errors) items.push({ tone: "attention", title: "Some requests were not confirmed", copy: `${number(current.errors)} submission error events were measured. Test the request flow and check the lead pipeline.` });
        else if (current.starts && !untracked) items.push({
            tone: current.converting ? "positive" : "attention",
            title: current.converting ? "Turn interest into conversations" : "Tracked starts are not becoming requests",
            copy: `${rate(current).toFixed(1)}% of tracked sessions that started a request also recorded success in this period. ${current.starts < 20 ? "Limited activity: treat this as a signal, not a firm trend." : "Review the flow on your most-used device."}`
        });
        return items.slice(0, 3);
    };

    const chartSvg = (series, metric, compact = false) => {
        const width = compact ? 240 : 800;
        const height = compact ? 45 : 248;
        const pad = compact ? { left: 0, right: 0, top: 4, bottom: 1 } : { left: 40, right: 18, top: 20, bottom: 32 };
        const max = Math.max(...series.map((row) => row[metric]), 1);
        const ceiling = Math.max(4, Math.ceil(max / 4) * 4);
        const plotWidth = width - pad.left - pad.right;
        const plotHeight = height - pad.top - pad.bottom;
        const points = series.map((row, i) => [pad.left + i * plotWidth / Math.max(series.length - 1, 1), pad.top + plotHeight * (1 - row[metric] / ceiling)]);
        const line = points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(2)},${y.toFixed(2)}`).join(" ");
        const baseline = height - pad.bottom;
        const area = `${line} L${points[points.length - 1][0]},${baseline} L${pad.left},${baseline} Z`;
        const grid = compact ? "" : Array.from({ length: 5 }, (_, i) => {
            const y = pad.top + plotHeight * i / 4;
            return `<line x1="${pad.left}" y1="${y}" x2="${width - pad.right}" y2="${y}" class="chart-grid"/><text x="${pad.left - 10}" y="${y + 4}" text-anchor="end">${number(ceiling * (1 - i / 4))}</text>`;
        }).join("");
        const labels = compact ? "" : [...new Set([0, Math.round((series.length - 1) / 3), Math.round((series.length - 1) * 2 / 3), series.length - 1])].map((i) => `<text x="${points[i][0]}" y="${height - 7}" text-anchor="${i === 0 ? "start" : i === series.length - 1 ? "end" : "middle"}">${escape(dateLabel(series[i].day))}</text>`).join("");
        const dots = compact ? "" : points.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="5" class="chart-point"><title>${escape(dateLabel(series[i].day))}: ${number(series[i][metric])} ${metric}</title></circle>`).join("");
        return `<svg viewBox="0 0 ${width} ${height}" ${compact ? 'preserveAspectRatio="none"' : `role="img" aria-label="Daily ${metric}, ${dateLabel(series[0].day)} to ${dateLabel(series[series.length - 1].day)}. Daily values are available in View daily data."`}><title>${compact ? "" : `Daily ${metric}`}</title>${grid}<path d="${area}" class="chart-area"/><path d="${line}" class="chart-line"/>${dots}${labels}</svg>`;
    };

    const get = (id) => document.getElementById(id);
    const set = (id, value) => { get(id).textContent = value; };
    const empty = (copy) => `<p class="dashboard-empty">${escape(copy)}</p>`;
    const breakdown = (id, rows, key = "views", limit = 5) => {
        const entries = rows.filter((row) => row[key] > 0).slice(0, limit);
        const total = key === "views" ? report.current.views : report.current.selections;
        get(id).innerHTML = entries.length ? entries.map((row, index) => {
            const percent = total ? row[key] / total * 100 : 0;
            return `<div class="dashboard-bar-row"><div><span><b class="dashboard-rank">${String(index + 1).padStart(2, "0")}</b>${escape(row.label)}</span><strong>${number(row[key])}<small>${percent.toFixed(0)}%</small></strong></div><div class="dashboard-bar-track"><span style="width:${percent.toFixed(2)}%"></span></div></div>`;
        }).join("") : empty("No measured activity in this period.");
    };
    const renderChart = () => {
        if (!report) return;
        const unavailable = selectedMetric === "leads" && report.current.leads === null;
        get("dashboard-chart").innerHTML = unavailable ? empty("Lead totals are unavailable.") : chartSvg(report.series, selectedMetric);
        document.querySelectorAll("[data-chart-metric]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.chartMetric === selectedMetric)));
    };
    const render = (data) => {
        report = data;
        const current = data.current;
        const previous = data.previous;
        const ids = { visitors: "visitors", views: "views", starts: "intake-starts", leads: "leads" };
        const deltas = { visitors: "visitors", views: "views", starts: "intake", leads: "leads" };
        metrics.forEach((key) => {
            const node = get(`metric-${deltas[key]}-delta`);
            if (current[key] === null) {
                set(`metric-${ids[key]}`, "--");
                node.textContent = "Lead totals unavailable";
                delete node.dataset.trend;
                get(`spark-${key}`).replaceChildren();
                return;
            }
            set(`metric-${ids[key]}`, number(current[key]));
            node.textContent = `${delta(current[key], previous[key])} vs. previous ${data.days} days`;
            node.dataset.trend = current[key] > previous[key] ? "up" : current[key] < previous[key] ? "down" : "flat";
            get(`spark-${key}`).innerHTML = chartSvg(data.series, key, true);
        });
        set("dashboard-date-range", `${dateLabel(data.start)} - ${dateLabel(data.end)}, ${data.end.slice(0, 4)}  /  compared with previous ${data.days} days  /  UTC`);
        set("dashboard-updated", `Updated ${new Date(data.generatedAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`);
        set("dashboard-sessions", number(current.sessions));
        set("dashboard-engaged", number(current.engaged));
        set("dashboard-time", duration(current.views ? current.seconds / current.views : 0));
        set("metric-completion", completionText(current));
        renderChart();
        get("dashboard-daily-body").innerHTML = data.series.map((row) => `<tr><th scope="row">${escape(row.day)}</th>${metrics.map((key) => `<td>${row[key] === null ? "--" : number(row[key])}</td>`).join("")}</tr>`).join("");
        get("analytics-insights").innerHTML = insights(data).map((item) => `<article class="dashboard-insight dashboard-insight--${item.tone}"><span class="dashboard-insight-marker" aria-hidden="true"></span><div><h3>${escape(item.title)}</h3><p>${escape(item.copy)}</p></div></article>`).join("");
        get("analytics-funnel").innerHTML = funnelHtml(data);
        breakdown("dashboard-sources", data.breakdowns.sources || []);
        breakdown("dashboard-campaigns", data.breakdowns.campaigns || [], "views", 3);
        breakdown("dashboard-regions", data.breakdowns.regions || [], "views", 4);
        breakdown("dashboard-coverage", data.breakdowns.coverage || [], "selections", 3);
        const devices = data.breakdowns.devices || [];
        const total = devices.reduce((sum, row) => sum + row.views, 0);
        get("dashboard-devices").innerHTML = total ? devices.filter((row) => row.views).map((row) => `<div><span>${escape(row.label)}</span><strong>${(row.views / total * 100).toFixed(0)}<small>%</small></strong><p>${number(row.views)} views</p></div>`).join("") : empty("No device data yet.");
        const pages = (data.breakdowns.pages || []).filter((row) => row.views > 0);
        get("dashboard-pages-body").innerHTML = pages.length ? pages.map((row) => `<tr><th scope="row"><span class="dashboard-page-path" title="${escape(row.label)}">${escape(row.label)}</span></th><td>${number(row.views)}</td><td>${number(row.visitors)}</td><td>${duration(row.views ? row.seconds / row.views : 0)}</td><td><span class="dashboard-table-count">${number(row.leads)}</span></td></tr>`).join("") : '<tr><td colspan="5" class="dashboard-empty">No page activity measured in this period.</td></tr>';
    };

    const refresh = async () => {
        const id = ++requestId;
        const days = Number(get("dashboard-period").value);
        const status = get("dashboard-status");
        const button = get("dashboard-refresh");
        button.disabled = true;
        status.dataset.state = "loading";
        status.textContent = "Loading shared analytics...";
        get("dashboard-chart").setAttribute("aria-busy", "true");
        try {
            const backend = window.ShieldBackend;
            const [analyticsResult, leadResult] = await Promise.allSettled([backend.getAnalyticsReport(days), backend.getLeadReport(days)]);
            if (analyticsResult.status === "rejected") throw analyticsResult.reason;
            const analytics = validateReport(analyticsResult.value, days);
            let leads = null;
            try {
                if (leadResult.status === "rejected") throw leadResult.reason;
                leads = validateLeadReport(leadResult.value, analytics);
            } catch (error) {
                console.error("Lead totals failed.", error);
            }
            if (id !== requestId) return;
            render(mergeLeadReport(analytics, leads));
            status.dataset.state = "connected";
            status.textContent = leads
                ? "Connected. Leads come from your CRM; traffic and funnel metrics count visitors who accepted analytics. Today is a partial day."
                : "Analytics connected, but lead totals could not load. Apply lead-report-schema.sql, then refresh.";
        } catch (error) {
            if (id !== requestId) return;
            report = null;
            document.querySelectorAll(".dashboard-kpi-value, .dashboard-engagement strong").forEach((node) => { node.textContent = "--"; });
            document.querySelectorAll(".dashboard-spark, .dashboard-breakdown, .dashboard-devices, .dashboard-funnel, .dashboard-insight-list, #dashboard-chart, #dashboard-daily-body, #dashboard-pages-body").forEach((node) => { node.replaceChildren(); });
            document.querySelectorAll(".dashboard-delta").forEach((node) => { node.textContent = "Data unavailable"; delete node.dataset.trend; });
            set("dashboard-updated", "Not connected");
            status.dataset.state = "error";
            status.textContent = error.message || "Analytics could not be loaded.";
            console.error("Dashboard analytics failed.", error);
        } finally {
            if (id === requestId) {
                button.disabled = false;
                get("dashboard-chart").setAttribute("aria-busy", "false");
            }
        }
    };

    if (typeof document !== "undefined") document.addEventListener("DOMContentLoaded", () => {
        get("dashboard-period").addEventListener("change", refresh);
        get("dashboard-refresh").addEventListener("click", refresh);
        document.querySelectorAll("[data-chart-metric]").forEach((button) => button.addEventListener("click", () => { selectedMetric = button.dataset.chartMetric; renderChart(); }));
        document.querySelectorAll("[data-dashboard-action]").forEach((button) => button.addEventListener("click", () => {
            document.querySelector(`[data-admin-panel-target="${button.dataset.dashboardAction}"]`).click();
        }));
    });
    return { refresh, validateReport, validateLeadReport, mergeLeadReport, funnelHtml, completionText, insights, chartSvg, rate, delta };
});
