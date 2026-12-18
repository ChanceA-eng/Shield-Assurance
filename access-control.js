(function (root) {
    const groups = [
        ["Analytics", ["analytics.view", "View reports"]],
        ["Leads", ["leads.view", "View requests"], ["leads.edit", "Update and route requests"], ["leads.export", "Export requests"]],
        ["Articles", ["articles.view", "View article library"], ["articles.edit", "Create and edit drafts"], ["articles.submit", "Submit drafts"], ["articles.review", "Review and assign"], ["articles.publish", "Publish and archive"], ["articles.delete", "Delete articles and drafts"]],
        ["Resources", ["resources.view", "View catalog"], ["resources.manage", "Manage catalog"]],
        ["Website", ["website.view", "View editor"], ["website.publish", "Edit and publish page content"]],
        ["Agency", ["agency.view", "View company and public profiles"], ["agency.manage", "Edit and publish company and profiles"]],
        ["Legal", ["legal.view", "View legal editor"], ["legal.publish", "Import, edit and publish policies"]],
        ["Integrations", ["integrations.view", "View configuration including private API key"], ["integrations.manage", "Change configuration"]]
    ];
    const keys = groups.flatMap(([, ...actions]) => actions.map(([key]) => key));
    const presets = {
        "No access": [],
        Writer: ["articles.view", "articles.edit", "articles.submit"],
        Editor: ["articles.view", "articles.edit", "articles.submit", "articles.review"],
        "Content publisher": ["articles.view", "articles.edit", "articles.submit", "articles.review", "articles.publish", "resources.view", "resources.manage"],
        "Lead manager": ["leads.view", "leads.edit", "leads.export"],
        Analyst: ["analytics.view"],
        "Website manager": ["website.view", "website.publish", "agency.view", "agency.manage", "legal.view", "legal.publish"],
        Custom: []
    };
    const can = (profile, permission) => Boolean(profile?.active && (profile.is_owner === true || profile.permissions?.includes(permission)));
    const normalize = (permissions) => {
        if (!Array.isArray(permissions) || permissions.some((key) => !keys.includes(key))) throw new Error("Choose only supported permissions.");
        const result = new Set(permissions);
        permissions.forEach((key) => {
            const group = key.split(".")[0];
            if (key !== `${group}.view`) result.add(`${group}.view`);
        });
        return [...result];
    };
    const panels = {
        overview: "analytics.view", "leads-pipeline": "leads.view", "article-studio": "articles.view",
        resources: "resources.view", "website-editor": "website.view", "landing-pages": "website.view", integrations: "integrations.view"
    };
    const canPanel = (profile, panel) => panel === "team" ? Boolean(profile?.active && profile.is_owner)
        : panel === "agency-settings" ? can(profile, "agency.view") || can(profile, "legal.view") : can(profile, panels[panel]);
    const api = { groups, keys, presets, can, normalize, canPanel };
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    else root.ShieldAccess = api;
})(typeof window !== "undefined" ? window : globalThis);
