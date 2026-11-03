(function () {
    const actions = {
        "articles.edit": "#studio-new-article, #btn-save-draft, [data-studio-pane=write], [data-studio-pane=details], #studio-editor-content, #studio-recovery-restore, [data-studio-action=revise]",
        "articles.review": "#studio-review-panel, [data-studio-action=assign-draft], [data-studio-action=assign-article]",
        "articles.publish": "[data-studio-action=unpublish], [data-studio-action=restore]",
        "articles.delete": "[data-studio-action=delete-draft], [data-studio-action=delete-article]",
        "leads.edit": "[data-detail-action=save], [data-detail-action=pipeline], [data-detail-action=route], #lead-detail-status",
        "leads.export": "#export-leads-page, [data-detail-action=export]",
        "website.publish": "#website-editor-save, #website-editor-reset, #website-editor-fields, #website-element-apply",
        "agency.manage": "#company-settings-form, #agent-form, #agent-reset, [data-agent-edit], [data-agent-remove]",
        "legal.publish": "#legal-document-form",
        "resources.manage": "#resource-form, #resource-new, [data-resource-action]",
        "integrations.manage": "#integration-form, #carrier-form"
    };
    const initialize = (getProfile) => {
        const locked = new WeakMap();
        const lock = (node, denied) => {
            if (!denied) {
                const previous = locked.get(node);
                if (previous) {
                    node.inert = previous.inert;
                    if ("disabled" in node) node.disabled = previous.disabled;
                    node.title = previous.title;
                    locked.delete(node);
                }
                return;
            }
            if (!locked.has(node)) locked.set(node, { inert: node.inert, disabled: node.disabled, title: node.title });
            node.inert = true;
            if ("disabled" in node) node.disabled = true;
            node.title = "Your account does not have permission for this action.";
        };
        const apply = () => {
            const profile = getProfile();
            if (!profile) return;
            const can = (key) => window.ShieldAccess.can(profile, key);
            document.querySelectorAll("[data-admin-panel-target]").forEach((node) => {
                node.toggleAttribute("data-access-hidden", !window.ShieldAccess.canPanel(profile, node.dataset.adminPanelTarget));
            });
            document.querySelectorAll("[data-role-only=admin]").forEach((node) => {
                const studioTab = node.hasAttribute("data-studio-tab");
                node.toggleAttribute("data-access-hidden", studioTab ? !can("articles.view") : !profile.is_owner);
            });
            Object.entries(actions).forEach(([permission, selector]) => {
                document.querySelectorAll(selector).forEach((node) => {
                    lock(node, !can(permission));
                });
            });
            document.querySelectorAll("[data-agency-section-target], [data-agency-section]").forEach((node) => {
                const section = node.dataset.agencySectionTarget || node.dataset.agencySection;
                node.toggleAttribute("data-access-hidden", !can(section === "legal" ? "legal.view" : "agency.view"));
            });
            const publish = document.getElementById("btn-publish-article");
            if (publish) lock(publish, !can("articles.publish") && !can("articles.submit"));
        };
        new MutationObserver(apply).observe(document.body, { childList: true, subtree: true });
        return { apply };
    };
    window.ShieldAccessUI = { initialize };
})();
