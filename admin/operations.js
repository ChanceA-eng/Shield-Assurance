(function () {
    const integrationFields = {
        crmWebhookUrl: "crm-webhook-url", crmApiKey: "crm-api-key",
        notificationWebhookUrl: "notification-webhook-url"
    };
    const routeFields = { carrierUrlBusiness: "carrier-business", carrierUrlHome: "carrier-home", carrierUrlAuto: "carrier-auto" };
    const filterTeam = (profiles, { search = "", role = "", access = "" }) => profiles.filter((person) => (
        (!search || `${person.full_name || ""} ${person.email} ${person.role_title || ""}`.toLowerCase().includes(search.toLowerCase()))
        && (!role || (person.role_title || person.role).toLowerCase().includes(role.toLowerCase()))
        && (!access || person.active === (access === "active"))
    ));
    const summarizeTeam = (profiles) => ({
        total: profiles.length,
        admins: profiles.filter((person) => person.active && person.is_owner).length,
        writers: profiles.filter((person) => person.active && !person.is_owner).length,
        inactive: profiles.filter((person) => !person.active).length
    });
    const validateEndpoint = (value) => {
        if (!value) return true;
        try {
            const url = new URL(value);
            return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password;
        } catch (_) {
            return false;
        }
    };

    const create = ({ backend, getProfile, setStatus }) => {
        const byId = (id) => document.getElementById(id);
        const integrationForm = byId("integration-form");
        const routeForm = byId("carrier-form");
        const fields = { ...integrationFields, ...routeFields };
        let saved = null;
        let integrationBusy = false;
        const read = (group) => Object.fromEntries(Object.entries(group).map(([key, id]) => [key, byId(id).value.trim()]));
        const dirty = (group) => saved && Object.entries(read(group)).some(([key, value]) => value !== saved[key]);
        const syncIntegrations = () => {
            integrationForm.inert = integrationBusy || !saved;
            routeForm.inert = integrationBusy || !saved;
            byId("integrations-reload").disabled = integrationBusy;
            byId("integrations-draft-state").textContent = integrationBusy ? "Loading or saving shared configuration..." : !saved ? "Configuration unavailable." : dirty(fields) ? "Unpublished configuration changes." : "Configuration is up to date.";
            [["integration", integrationFields], ["carrier", routeFields]].forEach(([prefix, group]) => {
                byId(`${prefix}-save`).disabled = integrationBusy || !dirty(group);
                byId(`${prefix}-discard`).disabled = integrationBusy || !dirty(group);
            });
            if (!saved) return;
            byId("integrations-webhooks-count").textContent = Object.keys(integrationFields).filter((key) => key !== "crmApiKey" && saved[key]).length;
            byId("integrations-routes-count").textContent = Object.keys(routeFields).filter((key) => saved[key]).length;
            byId("integrations-key-state").textContent = saved.crmApiKey ? "Configured" : "Not set";
            document.querySelectorAll("[data-configuration-state]").forEach((node) => {
                const configured = Boolean(saved[node.dataset.configurationState]);
                node.textContent = configured ? "Configured" : "Not configured";
                node.dataset.configured = String(configured);
            });
        };
        const loadIntegrations = async () => {
            if (integrationBusy || (dirty(fields) && !window.confirm("Discard unpublished integration and routing changes before reloading?"))) return;
            integrationBusy = true;
            syncIntegrations();
            try {
                const settings = await backend.getIntegrationSettings();
                saved = Object.fromEntries(Object.keys(fields).map((key) => [key, settings[key] || ""]));
                Object.entries(fields).forEach(([key, id]) => { byId(id).value = saved[key]; });
                byId("integration-status").classList.add("hidden");
                byId("carrier-status").classList.add("hidden");
            } catch (error) {
                setStatus(byId("integration-status"), error.message || "Unable to load shared configuration. Use Reload to retry.", "error");
            } finally {
                integrationBusy = false;
                syncIntegrations();
            }
        };
        const saveGroup = async (group, prefix) => {
            if (!saved || integrationBusy) return;
            const payload = read(group);
            const invalid = Object.entries(payload).find(([key, value]) => key !== "crmApiKey" && !validateEndpoint(value));
            if (invalid) {
                setStatus(byId(`${prefix}-status`), "Use an HTTP(S) URL without embedded credentials, or clear the field to disable it.", "error");
                return;
            }
            integrationBusy = true;
            syncIntegrations();
            try {
                await backend.saveIntegrationSettings(payload);
                Object.assign(saved, payload);
                setStatus(byId(`${prefix}-status`), "Shared configuration saved. Configured does not mean delivery or availability has been verified.", "ok");
            } catch (error) {
                setStatus(byId(`${prefix}-status`), error.message || "Unable to save configuration.", "error");
            } finally {
                integrationBusy = false;
                syncIntegrations();
            }
        };
        [["integration", integrationForm, integrationFields], ["carrier", routeForm, routeFields]].forEach(([prefix, form, group]) => {
            form.addEventListener("input", syncIntegrations);
            form.addEventListener("submit", (event) => { event.preventDefault(); void saveGroup(group, prefix); });
            byId(`${prefix}-discard`).addEventListener("click", () => {
                if (!saved || integrationBusy || !window.confirm("Discard unpublished changes in this section?")) return;
                Object.entries(group).forEach(([key, id]) => { byId(id).value = saved[key]; });
                syncIntegrations();
            });
        });
        byId("integrations-reload").addEventListener("click", loadIntegrations);
        byId("integration-key-toggle").addEventListener("click", () => {
            const key = byId("crm-api-key");
            key.type = key.type === "password" ? "text" : "password";
            byId("integration-key-toggle").textContent = key.type === "password" ? "Show key" : "Hide key";
            byId("integration-key-toggle").setAttribute("aria-pressed", String(key.type === "text"));
        });
        window.addEventListener("beforeunload", (event) => {
            if (integrationBusy || dirty(fields)) { event.preventDefault(); event.returnValue = ""; }
        });

        const teamForm = byId("team-invite-form");
        const teamList = byId("team-list");
        const teamStatus = byId("team-status");
        const access = window.ShieldAccess;
        const permissionPicker = (container, permissions = []) => {
            container.replaceChildren();
            access.groups.forEach(([label, ...actions]) => {
                const fieldset = document.createElement("fieldset");
                const legend = document.createElement("legend");
                legend.textContent = label;
                fieldset.appendChild(legend);
                actions.forEach(([key, title]) => {
                    const row = document.createElement("label");
                    const input = document.createElement("input");
                    input.type = "checkbox";
                    input.value = key;
                    input.checked = permissions.includes(key);
                    row.append(input, document.createTextNode(title));
                    fieldset.appendChild(row);
                });
                container.appendChild(fieldset);
            });
        };
        const picked = (container) => access.normalize(Array.from(container.querySelectorAll("input:checked")).map((node) => node.value));
        const invitePermissions = byId("team-invite-permissions");
        const populatePreset = (select, container) => {
            Object.keys(access.presets).forEach((label) => {
                const option = document.createElement("option");
                option.value = label; option.textContent = label; select.appendChild(option);
            });
            select.value = "No access";
            select.addEventListener("change", () => permissionPicker(container, access.presets[select.value]));
            container.addEventListener("change", () => { select.value = "Custom"; });
        };
        populatePreset(byId("team-invite-preset"), invitePermissions);
        permissionPicker(invitePermissions);
        const dialog = document.createElement("dialog");
        dialog.className = "account-access-dialog";
        const accessForm = document.createElement("form");
        const heading = document.createElement("h2");
        heading.className = "settings-list-heading";
        const roleLabel = document.createElement("label");
        roleLabel.textContent = "Role title (descriptive only)";
        const roleTitle = document.createElement("input");
        roleTitle.type = "text"; roleTitle.maxLength = 80; roleTitle.className = "dashboard-button block my-3";
        roleLabel.appendChild(roleTitle);
        const accessPreset = document.createElement("select");
        accessPreset.className = "dashboard-button my-3";
        accessPreset.setAttribute("aria-label", "Permission preset");
        const permissionGrid = document.createElement("div");
        permissionGrid.className = "team-permissions-grid";
        populatePreset(accessPreset, permissionGrid);
        const saveAccess = document.createElement("button");
        saveAccess.type = "submit"; saveAccess.className = "dashboard-button dashboard-button--primary mt-4"; saveAccess.textContent = "Save access";
        const cancel = document.createElement("button");
        cancel.type = "button"; cancel.className = "dashboard-button ml-3"; cancel.textContent = "Cancel";
        cancel.addEventListener("click", () => dialog.close());
        accessForm.append(heading, roleLabel, accessPreset, permissionGrid, saveAccess, cancel);
        dialog.appendChild(accessForm);
        document.body.appendChild(dialog);
        let selectedAccount = null;
        accessForm.addEventListener("submit", (event) => {
            event.preventDefault();
            if (!selectedAccount || selectedAccount.is_owner) return;
            const id = selectedAccount.id;
            const changes = { roleTitle: roleTitle.value, permissions: picked(permissionGrid) };
            void mutateTeam(async () => { await backend.updateProfile(id, changes); dialog.close(); }, "Account permissions updated.");
        });
        let profiles = [];
        let teamReady = false;
        let teamBusy = false;
        let teamPage = 1;
        const renderTeam = () => {
            const summary = teamReady ? summarizeTeam(profiles) : null;
            ["total", "admins", "writers", "inactive"].forEach((key) => { byId(`team-${key}-count`).textContent = summary ? summary[key] : "\u2014"; });
            teamForm.inert = teamBusy;
            invitePermissions.inert = teamBusy;
            accessForm.inert = teamBusy;
            teamList.inert = teamBusy;
            byId("team-reload").disabled = teamBusy;
            const filtered = filterTeam(profiles, { search: byId("team-search").value.trim(), role: byId("team-role-filter").value, access: byId("team-access-filter").value });
            const pages = Math.max(1, Math.ceil(filtered.length / 20));
            teamPage = Math.min(teamPage, pages);
            byId("team-results").textContent = !teamReady ? (teamBusy ? "Loading team..." : "Team unavailable. Reload to retry.") : `${filtered.length} of ${profiles.length} team members \u00b7 Page ${teamPage} of ${pages}${teamBusy ? " \u00b7 Updating..." : ""}`;
            byId("team-previous").disabled = teamBusy || teamPage <= 1;
            byId("team-next").disabled = teamBusy || teamPage >= pages;
            teamList.replaceChildren();
            if (!teamReady || !filtered.length) {
                const message = document.createElement("p");
                message.className = "workspace-empty";
                message.textContent = !teamReady ? (teamBusy ? "Loading team members..." : "Team could not be loaded.") : profiles.length ? "No team members match these filters." : "No team profiles found.";
                teamList.appendChild(message);
                return;
            }
            filtered.slice((teamPage - 1) * 20, teamPage * 20).forEach((person) => {
                const mine = person.is_owner === true;
                const row = document.createElement("article");
                row.className = "team-member-row";
                const info = document.createElement("div");
                const name = document.createElement("h3");
                name.textContent = `${person.full_name || person.email}${mine ? " (you)" : ""}`;
                const email = document.createElement("p");
                email.textContent = person.email;
                const status = document.createElement("p");
                const date = new Date(person.created_at);
                status.className = "content-footnote";
                status.textContent = `${person.is_owner ? "Owner \u00b7 Unrestricted access" : person.role_title || "Custom role"} \u00b7 ${person.active ? "Active access" : "Deactivated"}${Number.isNaN(date.getTime()) ? "" : ` \u00b7 Added ${date.toLocaleDateString()}`}`;
                info.append(name, email, status);
                const time = value => value ? new Date(value).toLocaleString() : "Not recorded";
                const lifecycle = document.createElement("p");
                lifecycle.className = "content-footnote";
                lifecycle.textContent = `Account created: ${time(person.account_created_at)} \u00b7 Email confirmed: ${time(person.email_confirmed_at)} \u00b7 Password: ${person.password_configured ? "Configured" : "Not set"} \u00b7 First dashboard entry: ${time(person.first_dashboard_at)} \u00b7 Last sign-in: ${time(person.last_sign_in_at)} \u00b7 Last dashboard activity: ${time(person.last_dashboard_at)}`;
                info.appendChild(lifecycle);
                const controls = document.createElement("div");
                controls.className = "workspace-actions";
                [["Manage access", "access"], [person.password_configured ? "Send reset link" : "Resend setup", person.password_configured ? "reset" : "resend"], [person.active ? "Deactivate" : "Reactivate", person.active ? "deactivate" : "activate"]].forEach(([label, action]) => {
                    const button = document.createElement("button");
                    button.type = "button";
                    button.className = "dashboard-button";
                    button.textContent = label;
                    button.dataset.teamAction = action;
                    button.dataset.teamId = person.id;
                    button.disabled = mine && action !== "reset" && action !== "resend";
                    controls.appendChild(button);
                });
                row.append(info, controls);
                teamList.appendChild(row);
            });
        };
        const fetchTeam = async () => {
            profiles = await backend.listProfiles();
            teamReady = true;
            const events = await backend.listAccountAudit();
            byId("team-audit").replaceChildren();
            events.forEach((event) => {
                const line = document.createElement("p");
                line.className = "content-footnote mb-2";
                const person = profiles.find((row) => row.id === event.subject_id);
                line.textContent = `${new Date(event.created_at).toLocaleString()} \u00b7 ${person?.full_name || person?.email || "Account"} \u00b7 ${event.action.replace(/_/g, " ")}${event.details?.kind ? ` (${event.details.kind})` : ""}`;
                byId("team-audit").appendChild(line);
            });
        };
        const loadTeam = async () => {
            if (teamBusy || !getProfile()?.is_owner) return;
            teamBusy = true;
            renderTeam();
            try {
                await fetchTeam();
                teamStatus.classList.add("hidden");
            } catch (error) {
                setStatus(teamStatus, error.message || "Unable to load the team.", "error");
            } finally {
                teamBusy = false;
                renderTeam();
            }
        };
        const mutateTeam = async (action, message) => {
            if (teamBusy) return;
            teamBusy = true;
            renderTeam();
            try {
                await action();
                setStatus(teamStatus, message, "ok");
                try {
                    await fetchTeam();
                } catch (error) {
                    setStatus(teamStatus, `${message} The team list could not be refreshed: ${error.message}. Reload to retry.`, "error");
                }
            } catch (error) {
                setStatus(teamStatus, error.message || "The team action could not be completed.", "error");
            } finally {
                teamBusy = false;
                renderTeam();
            }
        };
        teamForm.addEventListener("submit", (event) => {
            event.preventDefault();
            const email = byId("team-invite-email").value.trim();
            const payload = { email, fullName: byId("team-invite-name").value.trim(), roleTitle: byId("team-invite-role").value, permissions: picked(invitePermissions) };
            void mutateTeam(async () => {
                await backend.inviteUser(payload); teamForm.reset(); permissionPicker(invitePermissions); byId("team-invite-preset").value = "No access";
            }, `Setup email accepted by the provider for ${email}. Check account activity for setup and sign-in; delivery is not confirmed.`);
        });
        teamList.addEventListener("click", (event) => {
            const button = event.target.closest("[data-team-action]");
            const person = profiles.find((entry) => entry.id === button?.dataset.teamId);
            if (!person) return;
            const action = button.dataset.teamAction;
            if (action === "access") {
                if (person.is_owner) return;
                selectedAccount = person;
                heading.textContent = `Access for ${person.full_name || person.email}`;
                roleTitle.value = person.role_title || "";
                permissionPicker(permissionGrid, person.permissions || []);
                accessPreset.value = "Custom";
                dialog.showModal();
                return;
            }
            if (!["reset", "resend"].includes(action) && person.is_owner) return;
            if (action === "deactivate" && !window.confirm(`Deactivate ${person.full_name || person.email}? They will lose dashboard access.`)) return;
            void mutateTeam(() => ["reset", "resend"].includes(action) ? backend.inviteUser({ email: person.email, action }) : backend.updateProfile(person.id, { active: action === "activate" }), ["reset", "resend"].includes(action) ? "Email accepted by the provider. Delivery is not confirmed." : action === "activate" ? "Access restored." : "Access removed.");
        });
        ["team-search", "team-role-filter", "team-access-filter"].forEach((id) => byId(id).addEventListener(id !== "team-access-filter" ? "input" : "change", () => { teamPage = 1; renderTeam(); }));
        byId("team-reload").addEventListener("click", loadTeam);
        ["previous", "next"].forEach((direction) => byId(`team-${direction}`).addEventListener("click", () => { teamPage += direction === "next" ? 1 : -1; renderTeam(); }));
        syncIntegrations();
        renderTeam();
        return { loadIntegrations, loadTeam };
    };
    const api = { create, filterTeam, summarizeTeam, validateEndpoint };
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    else window.ShieldOperations = api;
})();
