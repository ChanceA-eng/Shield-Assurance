document.addEventListener("DOMContentLoaded", () => {
    const backend = window.ShieldBackend;
    const siteApi = window.ShieldSite;

    const view = {
        backendMissing: document.getElementById("backend-missing"),
        loginPanel: document.getElementById("admin-login-panel"),
        passwordPanel: document.getElementById("admin-password-panel"),
        shell: document.getElementById("admin-shell")
    };

    const loginForm = document.getElementById("admin-login-form");
    const loginStatus = document.getElementById("admin-login-status");
    const logoutButton = document.getElementById("admin-logout");
    const analyticsResetButton = document.getElementById("analytics-reset");

    const companyForm = document.getElementById("company-settings-form");
    const companyStatus = document.getElementById("company-settings-status");
    const legalDocumentForm = document.getElementById("legal-document-form");
    const legalDocumentStatus = document.getElementById("legal-document-status");
    const studioForm = document.getElementById("studio-article-form");
    const studioTitle = document.getElementById("studio-title");
    const studioSlug = document.getElementById("studio-slug");
    const studioCategory = document.getElementById("studio-category");
    const studioContentType = document.getElementById("studio-content-type");
    const studioStateNote = document.getElementById("studio-state-note");
    const studioSaveDraftButton = document.getElementById("btn-save-draft");
    const studioPublishButton = document.getElementById("btn-publish-article");
    const studioExcerpt = document.getElementById("studio-excerpt");
    const studioAuthor = document.getElementById("studio-author");
    const studioAuthorCredentials = document.getElementById("studio-author-credentials");
    const studioReviewer = document.getElementById("studio-reviewer");
    const studioReviewerCredentials = document.getElementById("studio-reviewer-credentials");
    const studioPublishedAt = document.getElementById("studio-published-at");
    const studioRelatedService = document.getElementById("studio-related-service");
    const studioCoverAlt = document.getElementById("studio-cover-alt");
    const studioOgTitle = document.getElementById("studio-og-title");
    const studioOgDescription = document.getElementById("studio-og-description");
    const studioSources = document.getElementById("studio-sources");
    const studioEditor = document.getElementById("studio-editor-content");
    const studioStatus = document.getElementById("studio-article-status");
    const studioPreview = document.getElementById("studio-preview");
    const studioCoverDropzone = document.getElementById("cover-dropzone");
    const studioCoverInput = document.getElementById("cover-file-input");
    const studioCoverPreview = document.getElementById("cover-preview-container");
    const studioCoverImage = document.getElementById("cover-preview-img");
    const studioArticleLibrary = document.getElementById("studio-article-library");
    const studioLibrarySearch = document.getElementById("studio-library-search");
    const studioListView = document.getElementById("studio-list-view");
    const studioEditorView = document.getElementById("studio-editor-view");
    const studioActionBar = document.getElementById("studio-action-bar");
    const studioStatusBadge = document.getElementById("studio-status-badge");
    const studioChecklist = document.getElementById("studio-checklist");
    const studioLibraryStatus = document.getElementById("studio-library-message");
    const studioLibraryPageLabel = document.getElementById("studio-library-page");
    const studioLibraryPrevious = document.getElementById("studio-library-previous");
    const studioLibraryNext = document.getElementById("studio-library-next");
    const studioNewArticleButton = document.getElementById("studio-new-article");

    const agentForm = document.getElementById("agent-form");
    const agentStatus = document.getElementById("agent-form-status");
    const agentList = document.getElementById("agent-list");
    const agentResetButton = document.getElementById("agent-form-reset");
    const headshotDropzone = document.getElementById("headshot-dropzone");
    const headshotInput = document.getElementById("agent-image");
    const headshotPreview = document.getElementById("agent-image-preview");
    const headshotLabel = document.getElementById("agent-image-label");
    const headshotPreviewWrap = document.getElementById("headshot-preview-wrap");
    const removeHeadshotButton = document.getElementById("agent-remove-image");
    const cropImageButton = document.getElementById("agent-crop-image");
    const cropModal = document.getElementById("crop-modal");
    const cropCanvas = document.getElementById("crop-canvas");
    const cropStyleFit = document.getElementById("crop-style-fit");
    const cropStyleBorder = document.getElementById("crop-style-border");
    const cropZoom = document.getElementById("crop-zoom");
    const cropPanX = document.getElementById("crop-pan-x");
    const cropPanY = document.getElementById("crop-pan-y");
    const cropApply = document.getElementById("crop-apply");
    const cropCancel = document.getElementById("crop-cancel");
    const cropClose = document.getElementById("crop-close");


    const integrationForm = document.getElementById("integration-form");
    const integrationStatus = document.getElementById("integration-status");
    const websiteEditorPage = document.getElementById("website-editor-page");
    const websiteEditorSearch = document.getElementById("website-editor-search");
    const websiteEditorFields = document.getElementById("website-editor-fields");
    const websiteEditorPreview = document.getElementById("website-editor-preview");
    const websiteEditorPreviewStatus = document.getElementById("website-editor-preview-status");
    const websiteEditorSave = document.getElementById("website-editor-save");
    const websiteEditorReset = document.getElementById("website-editor-reset");
    const websiteEditorOpenPage = document.getElementById("website-editor-open-page");
    const websiteEditorStatus = document.getElementById("website-editor-status");
    const websiteEditorTip = document.getElementById("website-editor-tip");

    const adminPanelButtons = Array.from(document.querySelectorAll("[data-admin-panel-target]"));
    const adminPanels = Array.from(document.querySelectorAll("[data-admin-panel]"));
    const adminSidebar = document.getElementById("admin-sidebar");
    const toggleSidebarButton = document.getElementById("btn-toggle-sidebar");
    const collapseIcon = document.getElementById("collapse-icon");

    const state = {
        content: siteApi ? siteApi.loadSiteContent() : null,
        legalDocuments: siteApi && typeof siteApi.loadLegalDocuments === "function" ? siteApi.loadLegalDocuments() : [],
        leads: [],
        imageDataUrl: "",
        websiteCopyDraft: {},
        articles: [],
        article: null,
        articlePage: 1,
        articlePageSize: 10,
        articleTotal: 0,
        articleSearch: "",
        articleTab: "draft",
        flash: "",
        profile: null
    };

    const isAdmin = () => state.profile?.is_owner === true;
    const can = (permission) => window.ShieldAccess.can(state.profile, permission);
    const accessUI = window.ShieldAccessUI.initialize(() => state.profile);

    const editableAttributeSelector = "input[placeholder], textarea[placeholder], input[type='button'][value], input[type='submit'][value], input[type='reset'][value], img[alt], [aria-label], [title]";

    const cropState = {
        sourceDataUrl: "",
        image: null,
        fileLabel: "",
        mode: "fit",
        zoom: 1,
        panX: 50,
        panY: 50,
        renderFrame: null,
        cropBox: null,
        drag: null
    };

    const escapeHtml = (value) => {
        return String(value || "")
            .replaceAll("&", "&amp;")
            .replaceAll("<", "&lt;")
            .replaceAll(">", "&gt;")
            .replaceAll('"', "&quot;")
            .replaceAll("'", "&#39;");
    };

    const setStatus = (node, message, tone) => {
        if (!node) {
            return;
        }
        node.className = "rounded-2xl px-4 py-3 text-sm";
        node.classList.remove("hidden");
        if (tone === "ok") {
            node.classList.add("bg-emerald-50", "text-emerald-700");
        } else if (tone === "pending") {
            node.classList.add("bg-sky-50", "text-sky-700");
        } else {
            node.classList.add("bg-rose-50", "text-rose-700");
        }
        node.textContent = message;
    };

    const setStudioFieldInvalid = (field, invalid) => {
        if (!field) return;
        field.classList.toggle("border-slate-300", !invalid);
        field.classList.toggle("border-rose-500", invalid);
        field.classList.toggle("ring-1", invalid);
        field.classList.toggle("ring-rose-200", invalid);
        if (invalid) field.setAttribute("aria-invalid", "true");
        else field.removeAttribute("aria-invalid");
        document.querySelector(`label[for="${field.id}"]`)?.classList.toggle("text-rose-700", invalid);
    };

    let studioValidationShown = false;
    let studioSaving = false;
    let studioDirty = false;
    let studioAutosave = null;
    let selectedStudioRecovery = null;
    let studioRouteRequest = 0;

    const studioDraftFields = () => ({
        title: studioTitle, excerpt: studioExcerpt, category: studioCategory,
        contentType: studioContentType, authorName: studioAuthor,
        authorCredentials: studioAuthorCredentials, reviewerName: studioReviewer,
        reviewerCredentials: studioReviewerCredentials, coverImageAlt: studioCoverAlt,
        relatedServiceUrl: studioRelatedService, ogTitle: studioOgTitle,
        ogDescription: studioOgDescription
    });
    const captureStudioDraft = () => {
        syncStudioSlug();
        return {
            ...Object.fromEntries(Object.entries(studioDraftFields()).map(([key, field]) => [key, field?.value || ""])),
            slug: studioSlug?.value || "",
            contentHtml: studioContentHtml(),
            coverImageUrl: studioCoverPreview?.classList.contains("hidden") ? "" : (studioCoverImage?.dataset.value || state.article?.cover_image_url || ""),
            canonicalUrl: state.article?.canonical_url || "",
            sources: (studioSources?.value || "").split(/\r?\n/).map(source => source.trim()).filter(Boolean),
            publishedAt: studioPublishedAt?.value ? new Date(studioPublishedAt.value).toISOString() : (state.article?.published_at || null)
        };
    };
    const setAutosaveStatus = (message, error = false) => {
        const node = document.getElementById("studio-autosave-status");
        if (node) {
            node.textContent = message;
            node.classList.toggle("text-red-700", error);
            node.classList.toggle("text-slate-600", !error);
        }
    };
    const markStudioChanged = () => {
        studioDirty = true;
        if (studioEditorIsOpen()) studioAutosave?.change();
    };
    const studioRecoveryCopies = () => {
        try {
            return state.profile ? window.ShieldArticleAutosave.recoveries(window.localStorage, state.profile.id) : [];
        } catch (error) {
            setAutosaveStatus("Browser recovery is unavailable: " + error.message, true);
            setStatus(studioStatus, "Browser recovery is unavailable: " + error.message, "error");
            return [];
        }
    };
    const renderStudioRecoveries = () => {
        const host = document.getElementById("studio-recoveries");
        if (!host) return;
        host.replaceChildren();
        studioRecoveryCopies().forEach(copy => {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-left text-sm font-semibold text-amber-950";
            button.textContent = `Recover ${copy.draft.title || "untitled article"} — ${new Date(copy.savedAt).toLocaleString()}`;
            button.addEventListener("click", () => {
                selectedStudioRecovery = copy;
                studioNavigate(copy.draft.id ? `#/articles/${copy.draft.id}/edit` : "#/articles/new");
            });
            host.appendChild(button);
        });
    };
    const startStudioAutosave = (recovery = null) => {
        studioAutosave?.stop();
        if (!window.ShieldArticleAutosave) {
            studioAutosave = null;
            setAutosaveStatus("Autosave could not load. Keep this tab open and check your connection before writing.", true);
            return;
        }
        const clientId = recovery?.clientId || window.crypto.randomUUID();
        const controller = window.ShieldArticleAutosave.create({
            storage: {
                setItem: (key, value) => window.localStorage.setItem(key, value),
                removeItem: key => window.localStorage.removeItem(key)
            }, userId: state.profile.id, clientId,
            key: recovery?.key, id: state.article?.id,
            expectedUpdatedAt: state.article?.updated_at,
            capture: captureStudioDraft,
            save: async (draft) => {
                const normalized = { ...draft, title: draft.title.trim() || "Untitled article", slug: draft.slug || `untitled-${clientId}` };
                return backend.saveDraft(normalized);
            },
            saved: (draft, stillDirty) => {
                if (studioAutosave !== controller) return;
                const isNew = !state.article?.id;
                state.article = { ...state.article, ...draft };
                studioDirty = stillDirty;
                if (isNew) {
                    studioCurrentHash = `#/articles/${draft.id}/edit`;
                    window.history.replaceState(null, "", studioCurrentHash);
                }
                updateStudioStateNote();
            },
            status: setAutosaveStatus
        });
        studioAutosave = controller;
        setAutosaveStatus("Changes save automatically to Drafts. Nothing is published automatically.");
    };
    const restoreStudioRecovery = (copy, asNew) => {
        if (!can("articles.edit")) return;
        if (asNew) {
            state.article = null;
            copy = { ...copy, key: undefined, clientId: window.crypto.randomUUID() };
        }
        Object.entries(studioDraftFields()).forEach(([key, field]) => { if (field) field.value = copy.draft[key] || ""; });
        if (asNew && studioTitle) studioTitle.value = (studioTitle.value || "Untitled article") + " (recovered copy)";
        studioEditor.innerHTML = copy.draft.contentHtml || "";
        normalizeStudioEditor();
        repairStudioLinks();
        resetStudioHistory();
        studioSources.value = (copy.draft.sources || []).join("\n");
        studioPublishedAt.value = copy.draft.publishedAt ? copy.draft.publishedAt.slice(0, 10) : "";
        studioCoverImage.dataset.value = copy.draft.coverImageUrl || "";
        studioCoverImage.src = copy.draft.coverImageUrl || "";
        studioCoverPreview.classList.toggle("hidden", !copy.draft.coverImageUrl);
        startStudioAutosave(copy);
        markStudioChanged();
        setStatus(studioStatus, asNew ? "Recovered as a separate draft. The saved article was not overwritten." : "Your browser recovery copy has been restored.", "ok");
    };
    let studioCurrentHash = "";

    const slugifyTitle = (title) => String(title || "")
        .toLowerCase()
        .replace(/['\u2019]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+/, "")
        .slice(0, 70)
        .replace(/-+$/, "");

    // Only published articles need a stable address; unpublished drafts follow their title.
    const syncStudioSlug = () => {
        if (!studioSlug || !studioTitle) return;
        if (state.article?.article_id && state.article.slug) return;
        studioSlug.value = slugifyTitle(studioTitle.value);
    };

    const syncStudioCategory = () => {
        const option = studioRelatedService?.selectedOptions?.[0];
        if (studioCategory && option?.dataset.category) studioCategory.value = option.dataset.category;
    };

    const updateStudioStateNote = () => {
        const draft = state.article;
        const workflow = draft?.workflow_status;
        const admin = can("articles.publish");
        const revising = Boolean(draft?.article_id);
        const labels = { draft: "Draft", in_review: "In review", changes_requested: "Changes requested" };
        if (studioStateNote) {
            studioStateNote.textContent = !draft
                ? (admin ? "New article. Save it as a draft or publish it." : "New article. Save it as a draft, then submit it for review when it is ready.")
                : revising
                    ? "You are revising a live article. Visitors keep seeing the published version until the changes are published."
                    : workflow === "in_review" ? "Submitted for review." : "This draft is not visible on the website.";
        }
        if (studioStatusBadge) {
            const tone = workflow === "in_review" ? "bg-sky-100 text-sky-800" : workflow === "changes_requested" ? "bg-amber-100 text-amber-800" : draft ? "bg-slate-200 text-slate-700" : "bg-slate-100 text-slate-600";
            studioStatusBadge.className = `rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wide ${tone}`;
            studioStatusBadge.textContent = draft ? (labels[workflow] || "Draft") + (revising ? " \u00b7 live article" : "") : "New";
        }
        const publishLabel = document.getElementById("btn-publish-article-label");
        if (publishLabel) publishLabel.textContent = admin ? (revising ? "Publish Changes" : "Publish") : "Submit for Review";
        const banner = document.getElementById("studio-review-banner");
        if (banner) {
            const notes = draft?.review_notes;
            banner.classList.toggle("hidden", !(notes && workflow === "changes_requested"));
            banner.textContent = notes ? `Changes requested: ${notes}` : "";
        }
        document.getElementById("studio-review-panel")?.classList.toggle("hidden", !(can("articles.review") && workflow === "in_review"));
    };

    const studioHasContent = () => Boolean(studioEditor?.textContent.trim() || studioEditor?.querySelector("img, hr, table"));

    // Trailing empty paragraphs are editing scaffolding, not article content.
    const studioContentHtml = () => {
        if (!studioEditor || !studioHasContent()) return "";
        const clone = studioEditor.cloneNode(true);
        while (clone.lastElementChild && clone.lastElementChild.tagName === "P" && !clone.lastElementChild.textContent.trim() && !clone.lastElementChild.querySelector("img")) {
            clone.lastElementChild.remove();
        }
        clone.querySelectorAll("[contenteditable]").forEach((node) => node.removeAttribute("contenteditable"));
        clone.querySelectorAll("blockquote, h2, h3, ul, ol, li").forEach((node) => {
            if (!node.textContent.trim() && !node.querySelector("img")) node.remove();
        });
        return clone.innerHTML.trim();
    };

    // Keeps a writable paragraph after the last block so the caret can always continue below it.
    const normalizeStudioEditor = () => {
        if (!studioEditor) return;
        if (!studioEditor.firstChild) studioEditor.innerHTML = "<p><br></p>";
        const last = studioEditor.lastElementChild;
        if (!last || last.tagName !== "P") {
            const paragraph = document.createElement("p");
            paragraph.innerHTML = "<br>";
            studioEditor.appendChild(paragraph);
        }
        studioEditor.classList.toggle("studio-empty", !studioHasContent());
    };

    const getStudioTopLevelNode = () => {
        const selection = window.getSelection();
        if (!selection || !selection.rangeCount || !studioEditor.contains(selection.anchorNode)) return null;
        let node = selection.anchorNode;
        if (node === studioEditor) return studioEditor.childNodes[Math.max(0, selection.anchorOffset - 1)] || null;
        while (node && node.parentNode !== studioEditor) node = node.parentNode;
        return node;
    };

    const selectStudioContents = (node) => {
        const range = document.createRange();
        range.selectNodeContents(node);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
    };

    let studioSavedRange = null;
    let studioHistory = [];
    let studioHistoryIndex = -1;
    let studioHistoryPending = false;
    let studioHistoryRestoring = false;
    const captureStudioSelection = () => {
        const selection = window.getSelection();
        if (!selection?.rangeCount || !studioEditor.contains(selection.anchorNode) || !studioEditor.contains(selection.focusNode)) return null;
        const path = (node) => {
            const indexes = [];
            while (node !== studioEditor) {
                indexes.unshift(Array.prototype.indexOf.call(node.parentNode.childNodes, node));
                node = node.parentNode;
            }
            return indexes;
        };
        return {
            anchor: path(selection.anchorNode), anchorOffset: selection.anchorOffset,
            focus: path(selection.focusNode), focusOffset: selection.focusOffset
        };
    };
    const updateStudioHistoryButtons = () => {
        const undo = document.querySelector('#studio-toolbar [data-cmd="undo"]');
        const redo = document.querySelector('#studio-toolbar [data-cmd="redo"]');
        if (undo) undo.disabled = studioHistoryIndex <= 0;
        if (redo) redo.disabled = studioHistoryIndex >= studioHistory.length - 1;
    };
    const resetStudioHistory = () => {
        studioSavedRange = null;
        studioHistoryPending = false;
        studioHistory = [{ html: studioEditor.innerHTML, selection: null }];
        studioHistoryIndex = 0;
        updateStudioHistoryButtons();
    };
    const recordStudioHistory = () => {
        studioHistoryPending = false;
        if (studioHistoryRestoring) return;
        const snapshot = { html: studioEditor.innerHTML, selection: captureStudioSelection() };
        if (studioHistory[studioHistoryIndex]?.html === snapshot.html) {
            if (snapshot.selection) studioHistory[studioHistoryIndex].selection = snapshot.selection;
            return;
        }
        studioHistory.splice(studioHistoryIndex + 1);
        studioHistory.push(snapshot);
        if (studioHistory.length > 100) studioHistory.shift();
        studioHistoryIndex = studioHistory.length - 1;
        updateStudioHistoryButtons();
    };
    const queueStudioHistory = () => {
        if (studioHistoryRestoring || studioHistoryPending) return;
        studioHistoryPending = true;
        // Native commands and DOM cleanup can emit several inputs for one toolbar action.
        queueMicrotask(() => { if (studioHistoryPending) recordStudioHistory(); });
    };
    const moveStudioHistory = (direction) => {
        if (studioHistoryPending) recordStudioHistory();
        const next = studioHistoryIndex + direction;
        if (next < 0 || next >= studioHistory.length) return;
        studioHistoryIndex = next;
        const snapshot = studioHistory[next];
        studioHistoryRestoring = true;
        try {
            studioEditor.innerHTML = snapshot.html;
            studioEditor.focus();
            const selection = window.getSelection();
            const locate = (path) => path.reduce((node, index) => node.childNodes[index], studioEditor);
            if (snapshot.selection) {
                const saved = snapshot.selection;
                selection.setBaseAndExtent(locate(saved.anchor), saved.anchorOffset, locate(saved.focus), saved.focusOffset);
            } else {
                const range = document.createRange();
                range.selectNodeContents(studioEditor);
                range.collapse(false);
                selection.removeAllRanges();
                selection.addRange(range);
            }
            studioSavedRange = selection.getRangeAt(0).cloneRange();
            studioEditor.dispatchEvent(new Event("input", { bubbles: true }));
        } finally {
            studioHistoryRestoring = false;
            updateStudioHistoryButtons();
        }
    };
    const restoreStudioRange = () => {
        const selection = window.getSelection();
        const current = selection.rangeCount ? selection.getRangeAt(0) : null;
        const range = current && studioEditor.contains(current.commonAncestorContainer) ? current.cloneRange() : studioSavedRange;
        studioEditor.focus();
        if (!range || !studioEditor.contains(range.commonAncestorContainer)) return;
        selection.removeAllRanges();
        selection.addRange(range);
    };

    const insertStudioBlock = (html, focusSelector) => {
        restoreStudioRange();
        const template = document.createElement("template");
        template.innerHTML = html.trim();
        const block = template.content.firstElementChild;
        const selection = window.getSelection();
        const range = selection.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
        if (range && studioEditor.contains(range.commonAncestorContainer)) {
            range.collapse(true);
            let anchor = range.startContainer;
            while (anchor !== studioEditor && anchor.parentNode !== studioEditor) anchor = anchor.parentNode;
            if (anchor === studioEditor) {
                studioEditor.insertBefore(block, studioEditor.childNodes[range.startOffset] || null);
            } else if (/^(P|H2|H3)$/.test(anchor.nodeName)) {
                // Split ordinary text blocks at the caret without losing the text on either side.
                const tail = range.cloneRange();
                tail.setEnd(anchor, anchor.childNodes.length);
                const after = anchor.cloneNode(false);
                after.appendChild(tail.extractContents());
                anchor.after(block);
                if (after.hasChildNodes()) block.after(after);
                if (!anchor.textContent && !anchor.querySelector("img, br")) anchor.remove();
            } else {
                anchor.after(block);
            }
        } else {
            studioEditor.appendChild(block);
        }
        if (!block.nextElementSibling || block.nextElementSibling.tagName !== "P") {
            const paragraph = document.createElement("p");
            paragraph.innerHTML = "<br>";
            block.after(paragraph);
        }
        normalizeStudioEditor();
        const target = (focusSelector && block.querySelector(focusSelector)) || block;
        selectStudioContents(target.lastChild && target.lastChild.nodeType === 3 ? target.lastChild : target);
        studioSavedRange = window.getSelection().getRangeAt(0).cloneRange();
        studioEditor.dispatchEvent(new Event("input", { bubbles: true }));
    };

    const setView = (mode) => {
        if (!view.backendMissing || !view.loginPanel || !view.shell) {
            return;
        }

        view.backendMissing.classList.toggle("hidden", mode !== "missing");
        view.loginPanel.classList.toggle("hidden", mode !== "login");
        view.passwordPanel?.classList.toggle("hidden", mode !== "password");
        view.shell.classList.toggle("hidden", mode !== "shell");
    };

    const setActiveAdminPanel = (panelName) => {
        if (state.profile && panelName !== "access-empty" && !window.ShieldAccess.canPanel(state.profile, panelName)) return;
        if (adminPanels.length === 0 || adminPanelButtons.length === 0) {
            return;
        }

        adminPanels.forEach((panel) => {
            const next = panel.getAttribute("data-admin-panel") === panelName;
            panel.classList.toggle("hidden", !next);
        });

        adminPanelButtons.forEach((button) => {
            const next = button.getAttribute("data-admin-panel-target") === panelName && !button.dataset.websitePage;
            button.classList.toggle("is-active", next);
            if (next) button.setAttribute("aria-current", "page");
            else button.removeAttribute("aria-current");
        });
        const activeButton = adminPanelButtons.find((button) => button.getAttribute("data-admin-panel-target") === panelName);
        const title = activeButton ? activeButton.textContent.trim() : "Overview & Insights";
        document.getElementById("active-panel-title")?.replaceChildren(document.createTextNode(title));
    };

    const setSidebarCollapsed = (collapsed) => {
        if (!adminSidebar) return;
        adminSidebar.classList.toggle("is-collapsed", collapsed);
        if (collapseIcon) collapseIcon.textContent = collapsed ? "\u00bb" : "\u00ab";
        if (toggleSidebarButton) toggleSidebarButton.setAttribute("aria-expanded", collapsed ? "false" : "true");
        try { localStorage.setItem("admin_sidebar_collapsed", collapsed ? "true" : "false"); } catch (_) {}
    };

    if (adminSidebar && toggleSidebarButton) {
        let collapsed = false;
        try { collapsed = localStorage.getItem("admin_sidebar_collapsed") === "true"; } catch (_) {}
        setSidebarCollapsed(collapsed);
        toggleSidebarButton.addEventListener("click", () => setSidebarCollapsed(!adminSidebar.classList.contains("is-collapsed")));
    }

    const getEditorPreviewDocument = () => {
        try {
            return websiteEditorPreview && websiteEditorPreview.contentDocument;
        } catch (error) {
            setStatus(websiteEditorStatus, error.message || "Unable to access the website preview. Reload it to retry.", "error");
            return null;
        }
    };

    let websiteSaving = false;
    let websiteLoading = false;
    let websitePreviewPath = "";
    let websitePreviewSearch = "";
    let websitePreviewRequest = 0;
    let websitePreviewTimer = null;
    let websitePreviewDeadline = 0;
    let websitePreviewMode = "edit";
    let websiteBaselines = new Map();
    const websitePageBaselines = new Map();
    const websiteSectionState = new Map();

    const syncWebsiteDraftState = () => {
        const page = websiteEditorPage.value;
        const count = Object.keys(state.websiteCopyDraft[page] || {}).length;
        const pages = Object.values(state.websiteCopyDraft).filter((draft) => Object.keys(draft).length).length;
        const draftState = document.getElementById("website-editor-draft-state");
        draftState.textContent = count
            ? `${count} unpublished ${count === 1 ? "change" : "changes"} on this page${pages > 1 ? ` · Drafts on ${pages} pages` : ""}`
            : pages ? `No changes on this page · Drafts on ${pages} other ${pages === 1 ? "page" : "pages"}` : "";
        if (pages) draftState.classList.remove("hidden");
        else draftState.classList.add("hidden");
        websiteEditorSave.disabled = websiteSaving || websiteLoading || !count;
        websiteEditorReset.disabled = websiteSaving || websiteLoading || !count;
        websiteEditorPage.disabled = websiteSaving;
        websiteEditorFields.inert = websiteSaving || websiteLoading;
        document.getElementById("website-editor-reload").disabled = websiteSaving;
        document.querySelectorAll("[data-preview-mode]").forEach((button) => { button.disabled = websiteSaving; });
    };

    const getStableTextSelector = (element) => {
        const escapeId = (id) => window.CSS && typeof window.CSS.escape === "function" ? window.CSS.escape(id) : id;
        if (element.id) {
            return `#${escapeId(element.id)}`;
        }

        const parts = [];
        let current = element;
        while (current && current !== current.ownerDocument.body) {
            if (current.id) {
                return `#${escapeId(current.id)} ${parts.length ? `> ${parts.join(" > ")}` : ""}`.trim();
            }

            let segment = current.tagName.toLowerCase();
            const parent = current.parentElement;
            if (!parent) {
                break;
            }
            const siblings = Array.from(parent.children).filter((sibling) => sibling.tagName === current.tagName);
            if (siblings.length > 1) {
                segment += `:nth-of-type(${siblings.indexOf(current) + 1})`;
            }
            parts.unshift(segment);
            current = parent;
        }
        return `body > ${parts.join(" > ")}`;
    };

    const getStableTextNodeKey = (node) => {
        const parent = node.parentElement;
        if (!parent) return "";
        const textNodes = Array.from(parent.childNodes).filter((child) => child.nodeType === Node.TEXT_NODE);
        return `${getStableTextSelector(parent)}::text(${textNodes.indexOf(node)})`;
    };

    const applyWebsiteCopyOverride = (previewDocument, key, value) => {
        const attribute = String(key).match(/^(.*)::attr\((placeholder|value|alt|aria-label|title|href|src)\)$/);
        const text = String(key).match(/^(.*)::text\((\d+)\)$/);
        const selector = (attribute || text || [])[1] || key;
        try {
            const target = previewDocument.querySelector(selector);
            if (!target) return;
            if (target.closest(siteApi.companySelector) || target.querySelector(siteApi.companySelector)) return;
            if (siteApi.getWebsiteContentOwner(target)) return;
            if (attribute) {
                siteApi.applyWebsiteAttribute(target, attribute[2], value);
                return;
            }
            if (text) {
                const nodes = Array.from(target.childNodes).filter((node) => node.nodeType === Node.TEXT_NODE);
                if (nodes[Number(text[2])]) nodes[Number(text[2])].nodeValue = value;
                return;
            }
            target.textContent = value;
        } catch (error) {
            console.warn("Website copy preview override failed.", key, error);
        }
    };

    const getWebsiteCopySection = (element) => {
        if (element.closest("#site-header")) return "Header";
        if (element.closest("footer")) return "Footer";
        if (element.closest("nav")) return "Navigation";
        const section = element.closest("section") || element.closest("main");
        if (!section) return "Page content";
        const heading = section.querySelector("h1, h2, h3");
        const title = String(heading?.textContent || "").replace(/\s+/g, " ").trim();
        return title ? `${section.tagName === "MAIN" ? "Page" : "Section"}: ${title}` : (section.tagName === "MAIN" ? "Page content" : "Section");
    };

    const collectWebsiteCandidates = (previewDocument, pagePath) => {
        const candidates = [];
        const walker = previewDocument.createTreeWalker(previewDocument.body, NodeFilter.SHOW_TEXT);
        let textNode;
        while ((textNode = walker.nextNode())) {
            const content = String(textNode.nodeValue || "").trim();
            const parent = textNode.parentElement;
            if (!parent) continue;
            const key = getStableTextNodeKey(textNode);
            if (!content && !websiteBaselines.has(key)) continue;
            if (pagePath === "*" && !parent.closest("#site-header, footer")) continue;
            if (siteApi.getWebsiteContentOwner(parent)) continue;
            if (parent.closest("script, style, svg, noscript, [aria-hidden='true'], [data-current-year], [data-site-phone-text], [data-site-email-text], [data-site-az-license], [contenteditable='true']")) continue;
            const hiddenFaqText = Boolean(parent.closest("details:not([open])"));
            const responsiveHeaderText = Boolean(parent.closest("#site-header"));
            if (!parent.getClientRects().length && !hiddenFaqText && !responsiveHeaderText) continue;
            candidates.push({ kind: "text", node: textNode, element: parent, key, value: content });
        }

        Array.from(previewDocument.querySelectorAll(`${editableAttributeSelector}, a[href], img[src]`)).forEach((element) => {
            if (pagePath === "*" && !element.closest("#site-header, footer")) return;
            if (siteApi.getWebsiteContentOwner(element)) return;
            ["placeholder", "value", "alt", "aria-label", "title", "href", "src"].forEach((attribute) => {
                if (attribute === "href" && element.tagName !== "A") return;
                if (attribute === "src" && element.tagName !== "IMG") return;
                if (attribute === "value" && !element.matches("input[type='button'], input[type='submit'], input[type='reset']")) return;
                const value = attribute === "alt" && element.tagName === "IMG" ? element.getAttribute(attribute) || "" : element.getAttribute(attribute);
                if (value === null || (!element.getClientRects().length && !element.closest("#site-header"))) return;
                candidates.push({ kind: "attribute", element, attribute, key: `${getStableTextSelector(element)}::attr(${attribute})`, value });
            });
        });
        return candidates;
    };

    const renderWebsiteEditorFields = () => {
        const previewDocument = getEditorPreviewDocument();
        if (!previewDocument || !websiteEditorFields || !websiteEditorPage) return;
        if (websiteLoading || !previewDocument.body) return;

        const pagePath = websiteEditorPage.value;
        const previewPath = previewDocument.location.pathname;
        const savedOverrides = state.content?.pages?.[pagePath] || {};
        const physicalPage = previewDocument.location.pathname;
        const effectiveOverrides = {
            ...(state.content?.pages?.["*"] || {}),
            ...(state.websiteCopyDraft["*"] || {}),
            ...(state.content?.pages?.[physicalPage] || {}),
            ...(state.websiteCopyDraft[physicalPage] || {})
        };
        Object.entries(effectiveOverrides).forEach(([selector, text]) => {
            if (typeof text === "string") applyWebsiteCopyOverride(previewDocument, selector, text);
        });

        const candidates = collectWebsiteCandidates(previewDocument, pagePath);

        const search = document.getElementById("website-editor-search");
        const filter = (search?.value || "").trim().toLowerCase();
        const visibleCandidates = candidates.filter((item) => !filter || item.value.toLowerCase().includes(filter));
        const groups = new Map();
        visibleCandidates.forEach((item) => {
            const section = getWebsiteCopySection(item.element);
            if (!groups.has(section)) groups.set(section, []);
            groups.get(section).push(item);
        });

        websiteEditorFields.replaceChildren();
        state.websiteCopyDraft[pagePath] ||= {};
        document.getElementById("website-editor-field-count").textContent = `${visibleCandidates.length} of ${candidates.length} editable items · ${groups.size} sections`;
        if (websiteEditorPreviewStatus) websiteEditorPreviewStatus.textContent = "Unsaved edits appear here only.";
        if (websiteEditorOpenPage) websiteEditorOpenPage.href = previewPath;

        if (!visibleCandidates.length) {
            const empty = document.createElement("p");
            empty.className = "rounded-xl border border-dashed border-slate-300 bg-white px-4 py-6 text-center text-sm text-slate-500";
            empty.textContent = filter ? "No copy matches that search." : "No visible text is available to edit on this page.";
            websiteEditorFields.appendChild(empty);
            return;
        }

        groups.forEach((items, sectionName) => {
            const group = document.createElement("details");
            const sectionKey = `${pagePath}:${sectionName}`;
            group.open = Boolean(filter) || (websiteSectionState.get(sectionKey) ?? (sectionName === "Header" || sectionName === "Footer" || groups.size === 1));
            group.addEventListener("toggle", () => { if (!filter) websiteSectionState.set(sectionKey, group.open); });
            group.className = "website-copy-section overflow-hidden";
            const summary = document.createElement("summary");
            summary.className = "website-copy-section-title";
            summary.textContent = `${sectionName} (${items.length})`;
            const groupBody = document.createElement("div");
            groupBody.className = "website-copy-section-body";

            items.forEach((item, index) => {
                const wrapper = document.createElement("div");
                wrapper.className = "website-copy-item";
                const labelRow = document.createElement("div");
                labelRow.className = "mb-2 flex items-center justify-between gap-2";
                const label = document.createElement("label");
                label.className = "website-copy-item-label";
                const excerpt = item.value.replace(/\s+/g, " ").trim();
                label.textContent = `${item.kind === "attribute" ? item.attribute : item.element.tagName.toLowerCase()} - ${excerpt.length > 54 ? `${excerpt.slice(0, 51)}...` : excerpt}`;
                const showButton = document.createElement("button");
                showButton.type = "button";
                showButton.className = "website-copy-show shrink-0";
                showButton.textContent = "Show in preview";
                showButton.addEventListener("click", () => {
                    previewDocument.querySelectorAll("[data-admin-copy-active]").forEach((node) => node.removeAttribute("data-admin-copy-active"));
                    item.element.setAttribute("data-admin-copy-active", "true");
                    const details = item.element.closest("details");
                    if (details) details.open = true;
                    item.element.scrollIntoView({ block: "center", behavior: "smooth" });
                });
                labelRow.append(label, showButton);

                const field = document.createElement("textarea");
                field.rows = Math.min(5, Math.max(2, Math.ceil(item.value.length / 72)));
                field.className = "w-full resize-y rounded-lg border border-slate-300 px-3 py-2 text-sm leading-6 text-slate-800 focus:border-shieldBlue focus:outline-none";
                field.value = item.value;
                if (!websiteBaselines.has(item.key)) websiteBaselines.set(item.key, savedOverrides[item.key] ?? item.value);
                field.setAttribute("aria-label", `Edit ${sectionName} item ${index + 1}`);
                field.addEventListener("focus", () => {
                    previewDocument.querySelectorAll("[data-admin-copy-active]").forEach((node) => node.removeAttribute("data-admin-copy-active"));
                    item.element.setAttribute("data-admin-copy-active", "true");
                });
                field.addEventListener("input", () => {
                    if (item.kind === "attribute" && !siteApi.validateWebsiteAttribute(item.attribute, field.value)) {
                        field.setCustomValidity("Use a valid web URL, site path, or (for links) #anchor, mailto:, or tel: destination. Encode spaces as %20.");
                        field.reportValidity();
                        return;
                    }
                    field.setCustomValidity("");
                    if (field.value === websiteBaselines.get(item.key)) delete state.websiteCopyDraft[pagePath][item.key];
                    else state.websiteCopyDraft[pagePath][item.key] = field.value;
                    if (item.kind === "attribute") siteApi.applyWebsiteAttribute(item.element, item.attribute, field.value);
                    else item.node.nodeValue = field.value;
                    syncWebsiteDraftState();
                });
                wrapper.append(labelRow, field);
                groupBody.appendChild(wrapper);
            });
            group.append(summary, groupBody);
            websiteEditorFields.appendChild(group);
        });
    };

    let websiteSelection = [];
    let websiteSelectionOwner = null;
    let websiteRevealTarget = null;
    let websitePendingImage = null;
    let websitePendingImageRemoval = null;
    const websiteElementImageTools = document.getElementById("website-element-image-tools");
    const websiteElementImageFile = document.getElementById("website-element-image-file");
    const websiteElementImagePreview = document.getElementById("website-element-image-preview");
    const websiteElementImageMeta = document.getElementById("website-element-image-meta");
    const websiteElementRemoveImage = document.getElementById("website-element-remove-image");
    const websiteElementDialog = document.getElementById("website-element-dialog");
    const websiteElementOptions = document.getElementById("website-element-options");
    const websiteElementStatus = document.getElementById("website-element-status");

    const clearWebsiteImageUpload = () => {
        websitePendingImage = null;
        websitePendingImageRemoval = null;
        if (websiteElementImageFile) websiteElementImageFile.value = "";
    };

    const openWebsiteElement = (target) => {
        if (websiteSaving || websiteLoading) return;
        const preview = getEditorPreviewDocument();
        const owner = siteApi.getWebsiteContentOwner(target);
        const managed = document.getElementById("website-element-manage");
        const apply = document.getElementById("website-element-apply");
        const reveal = document.getElementById("website-element-reveal");
        const summary = target.closest("summary");
        const selectedImage = target.tagName === "IMG" ? target : null;
        clearWebsiteImageUpload();
        websiteElementImageTools?.classList.toggle("hidden", !selectedImage || Boolean(owner));
        if (selectedImage && websiteElementImagePreview) {
            websiteElementImagePreview.src = selectedImage.getAttribute("src") || "";
            websiteElementImagePreview.alt = selectedImage.getAttribute("alt") || "";
            if (websiteElementImageMeta) websiteElementImageMeta.textContent = "Current image. Upload a replacement, then add a useful image description.";
            if (websiteElementRemoveImage) websiteElementRemoveImage.textContent = selectedImage.getAttribute("data-website-image-removed") === "true" ? "Restore image" : "Remove image";
        }
        websiteRevealTarget = summary?.closest("details") || (target.closest("#mobile-menu-toggle") ? preview.getElementById("mobile-menu") : null);
        reveal.classList.toggle("hidden", !websiteRevealTarget || Boolean(owner));
        if (websiteRevealTarget) reveal.textContent = websiteRevealTarget.tagName === "DETAILS"
            ? (websiteRevealTarget.open ? "Collapse in preview" : "Expand in preview")
            : (websiteRevealTarget.classList.contains("hidden") ? "Show menu in preview" : "Hide menu in preview");
        websiteSelection = [];
        websiteSelectionOwner = owner;
        websiteElementOptions.replaceChildren();
        websiteElementStatus.textContent = "";
        managed.classList.toggle("hidden", !owner);
        apply.classList.toggle("hidden", Boolean(owner));
        if (owner) {
            document.getElementById("website-element-context").textContent = `This content is managed in ${owner.label}, not Website Editor.`;
            managed.textContent = `Open ${owner.label}`;
        } else {
            const shared = Boolean(target.closest("#site-header, footer"));
            const scope = shared ? "*" : websitePreviewPath;
            if (websiteEditorPage.value !== scope) {
                websiteEditorPage.value = scope;
                state.websiteCopyDraft[scope] ||= {};
                if (!websitePageBaselines.has(scope)) websitePageBaselines.set(scope, new Map());
                websiteBaselines = websitePageBaselines.get(scope);
            }
            const group = target.closest("a, button, h1, h2, h3, h4, h5, h6, p, label, li, figcaption, summary") || target;
            const candidates = collectWebsiteCandidates(preview, scope).filter(item => item.element === group || group.contains(item.element));
            const saved = state.content?.pages?.[scope] || {};
            candidates.forEach((item, index) => {
                if (!websiteBaselines.has(item.key)) websiteBaselines.set(item.key, saved[item.key] ?? item.value);
                const label = document.createElement("label");
                label.className = "website-element-field";
                const caption = document.createElement("span");
                caption.textContent = item.kind === "text" ? `Text${candidates.filter(candidate => candidate.kind === "text").length > 1 ? ` ${index + 1}` : ""}`
                    : { href: "Link destination", src: "Image URL", alt: "Image description (alt text)", "aria-label": "Accessible label", placeholder: "Placeholder", title: "Tooltip", value: "Button label" }[item.attribute];
                const input = document.createElement("textarea");
                input.rows = item.kind === "text" ? 3 : 2;
                input.value = item.value;
                input.dataset.websiteAttribute = item.attribute || "text";
                input.id = `website-element-field-${index}`;
                label.htmlFor = input.id;
                label.append(caption, input);
                websiteElementOptions.appendChild(label);
                websiteSelection.push({ item, input });
            });
            document.getElementById("website-element-context").textContent = `${websiteEditorPage.selectedOptions[0].textContent} · Changes apply to a private page draft.`;
            apply.disabled = !websiteSelection.length;
            if (!websiteSelection.length) websiteElementStatus.textContent = "No editable text, image, or link here. Select the content itself. Layout, icons, form answers, and embedded provider content are not page content.";
            renderWebsiteEditorFields();
            syncWebsiteDraftState();
        }
        preview.querySelectorAll("[data-admin-copy-active]").forEach(node => node.removeAttribute("data-admin-copy-active"));
        target.setAttribute("data-admin-copy-active", "true");
        websiteElementDialog.showModal();
    };

    websiteElementImageFile?.addEventListener("change", async () => {
        const file = websiteElementImageFile.files?.[0];
        if (!file) return;
        const allowed = ["image/png", "image/jpeg", "image/webp"];
        if (!allowed.includes(file.type) || file.size > 15 * 1024 * 1024) {
            websiteElementImageStatus("Choose a PNG, JPG, or WebP image up to 15 MB.", true);
            clearWebsiteImageUpload();
            return;
        }
        const apply = document.getElementById("website-element-apply");
        apply.disabled = true;
        websiteElementStatus.textContent = "Optimizing image...";
        try {
            const optimized = await compressStudioImage(file, 1800);
            const blob = await (await fetch(optimized)).blob();
            websitePendingImage = { blob, fileName: file.name, dataUrl: optimized };
            websitePendingImageRemoval = false;
            if (websiteElementImagePreview) {
                websiteElementImagePreview.src = optimized;
                websiteElementImagePreview.alt = "";
            }
            if (websiteElementImageMeta) websiteElementImageMeta.textContent = `${file.name} · ${Math.max(1, Math.round(blob.size / 1024))} KB after optimization`;
            websiteElementImageStatus("Image ready for the page draft. Add its description, then apply.", false);
        } catch (error) {
            clearWebsiteImageUpload();
            websiteElementImageStatus(error.message || "The image could not be processed.", true);
        } finally {
            apply.disabled = false;
        }
    });

    const websiteElementImageStatus = (message, isError) => {
        websiteElementStatus.textContent = message;
        websiteElementStatus.dataset.error = String(Boolean(isError));
    };

    websiteElementRemoveImage?.addEventListener("click", () => {
        const image = websiteSelection.find(({ item }) => item.kind === "attribute" && item.attribute === "src")?.item.element;
        if (!image) return;
        websitePendingImageRemoval = image.getAttribute("data-website-image-removed") !== "true" && websitePendingImageRemoval !== true;
        siteApi.applyWebsiteAttribute(image, "data-website-image-removed", String(websitePendingImageRemoval));
        websiteElementRemoveImage.textContent = websitePendingImageRemoval ? "Restore image" : "Remove image";
        websiteElementImageStatus(websitePendingImageRemoval ? "Image will be removed when you apply this draft." : "Image will remain visible.", false);
    });

    document.getElementById("website-element-close")?.addEventListener("click", () => websiteElementDialog.close());
    document.getElementById("website-element-reveal")?.addEventListener("click", () => {
        if (!websiteRevealTarget) return;
        if (websiteRevealTarget.tagName === "DETAILS") websiteRevealTarget.open = !websiteRevealTarget.open;
        else {
            const hidden = websiteRevealTarget.classList.toggle("hidden");
            getEditorPreviewDocument().getElementById("mobile-menu-toggle")?.setAttribute("aria-expanded", String(!hidden));
        }
        websiteElementDialog.close();
        renderWebsiteEditorFields();
    });
    websiteElementDialog?.addEventListener("close", () => {
        clearWebsiteImageUpload();
        websiteEditorPreview.focus();
    });
    document.getElementById("website-element-manage")?.addEventListener("click", () => {
        if (!websiteSelectionOwner) return;
        websiteElementDialog.close();
        document.querySelector(`[data-admin-panel-target="${websiteSelectionOwner.panel}"]`).click();
    });
    document.getElementById("website-element-form")?.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (websiteSaving || websiteLoading || !websiteSelection.length) return;
        const apply = document.getElementById("website-element-apply");
        if (websitePendingImage) {
            if (!backend || typeof backend.uploadWebsiteAsset !== "function") {
                websiteElementImageStatus("Image uploads are unavailable. Reload the editor and try again.", true);
                return;
            }
            const altField = websiteSelection.find(({ item }) => item.kind === "attribute" && item.attribute === "alt")?.input;
            if (!altField || !altField.value.trim()) {
                websiteElementImageStatus("Add an image description before uploading.", true);
                altField?.focus();
                return;
            }
            apply.disabled = true;
            websiteElementImageStatus("Uploading image...", false);
            try {
                const url = await backend.uploadWebsiteAsset(websitePendingImage.blob, websitePendingImage.fileName);
                const sourceField = websiteSelection.find(({ item }) => item.kind === "attribute" && item.attribute === "src")?.input;
                if (!sourceField) throw new Error("The selected image source could not be updated.");
                sourceField.value = url;
                websitePendingImage = null;
            } catch (error) {
                websiteElementImageStatus(error.message || "The image could not be uploaded.", true);
                apply.disabled = false;
                return;
            }
        }
        for (const { item, input } of websiteSelection) {
            if (item.kind === "attribute" && !siteApi.validateWebsiteAttribute(item.attribute, input.value)) {
                websiteElementImageStatus("Enter a valid image or link URL. Use http(s), a site path, or (for links) #anchor, mailto:, or tel:. Encode spaces as %20.", true);
                input.focus();
                apply.disabled = false;
                return;
            }
        }
        const scope = websiteEditorPage.value;
        for (const { item, input } of websiteSelection) {
            if (input.value === websiteBaselines.get(item.key)) delete state.websiteCopyDraft[scope][item.key];
            else state.websiteCopyDraft[scope][item.key] = input.value;
            if (item.kind === "attribute") siteApi.applyWebsiteAttribute(item.element, item.attribute, input.value);
            else item.node.nodeValue = input.value;
        }
        if (websitePendingImageRemoval !== null) {
            const imageField = websiteSelection.find(({ item }) => item.kind === "attribute" && item.attribute === "src")?.item.element;
            if (imageField) {
                const key = `${getStableTextSelector(imageField)}::attr(data-website-image-removed)`;
                const value = String(websitePendingImageRemoval);
                state.websiteCopyDraft[scope][key] = value;
                siteApi.applyWebsiteAttribute(imageField, "data-website-image-removed", value);
            }
        }
        renderWebsiteEditorFields();
        syncWebsiteDraftState();
        websiteElementDialog.close();
        apply.disabled = false;
        setStatus(websiteEditorStatus, "Applied to the page draft. Publish page changes when you are ready.", "ok");
    });

    const syncWebsitePreviewMode = () => {
        document.querySelectorAll("[data-preview-mode]").forEach((button) => {
            button.setAttribute("aria-pressed", String(button.dataset.previewMode === websitePreviewMode));
        });
        const preview = getEditorPreviewDocument();
        if (preview?.body) {
            preview.body.setAttribute("data-admin-preview-mode", websitePreviewMode);
            preview.querySelectorAll("[data-admin-copy-active]").forEach((node) => node.removeAttribute("data-admin-copy-active"));
        }
        document.getElementById("website-editor-mode-help").textContent = websitePreviewMode === "edit"
            ? "Edit mode: click text, images, or links to edit, not navigate. Changes stay private until published."
            : "Navigate mode: follow internal links and expand menus or FAQs. External links and form submissions are blocked; use Open Page for the full website.";
    };

    const handleWebsitePreviewClick = (event) => {
        const preview = getEditorPreviewDocument();
        if (!(event.target instanceof preview.defaultView.Element)) return;
        if (websiteSaving || websiteLoading) {
            event.preventDefault();
            event.stopImmediatePropagation();
            return;
        }
        if (websitePreviewMode === "navigate") {
            const link = event.target.closest("a[href]");
            if (!link) {
                if (!event.target.closest("button, input[type=submit], input[type=button]") || event.target.closest("#mobile-menu-toggle")) return;
                event.preventDefault();
                event.stopImmediatePropagation();
                setStatus(websiteEditorStatus, "Interactive actions are disabled in preview. Use Open Page to use the full website.", "error");
                return;
            }
            event.preventDefault();
            event.stopImmediatePropagation();
            const destination = link.getAttribute("href");
            if (!siteApi.validateWebsiteAttribute("href", destination)) {
                setStatus(websiteEditorStatus, "This link has an invalid destination. Switch to Edit to correct it.", "error");
                return;
            }
            const url = new URL(destination, preview.baseURI);
            if (url.origin !== window.location.origin || /^\/admin(?:\/|$)/i.test(url.pathname)) {
                setStatus(websiteEditorStatus, "This destination cannot open inside the preview. Use Open Page to follow external, contact, or admin links.", "error");
                return;
            }
            if (url.pathname === preview.location.pathname && url.search === preview.location.search && url.hash) {
                preview.defaultView.location.hash = url.hash;
                return;
            }
            if (!Array.from(websiteEditorPage.options).some((option) => option.value === url.pathname)) {
                const option = document.createElement("option");
                option.value = url.pathname;
                option.textContent = url.pathname;
                websiteEditorPage.appendChild(option);
            }
            websiteEditorPage.value = url.pathname;
            websiteEditorSearch.value = "";
            websiteEditorStatus.classList.add("hidden");
            loadWebsiteEditorPage({ search: url.search, hash: url.hash });
            return;
        }
        event.preventDefault();
        event.stopImmediatePropagation();
        openWebsiteElement(event.target);
    };

    const loadWebsiteEditorPage = ({ search = "", hash = "" } = {}) => {
        if (!websiteEditorPage || !websiteEditorPreview) return;
        window.clearInterval(websitePreviewTimer);
        state.websiteCopyDraft[websiteEditorPage.value] ||= {};
        websiteLoading = true;
        const page = websiteEditorPage.value;
        if (!websitePageBaselines.has(page)) websitePageBaselines.set(page, new Map());
        websiteBaselines = websitePageBaselines.get(page);
        websiteEditorFields.replaceChildren();
        websiteEditorFields.textContent = "Loading editable page copy...";
        if (websiteEditorPreviewStatus) websiteEditorPreviewStatus.textContent = "Loading page...";
        const previewPath = websiteEditorPage.value === "*" ? "/" : websiteEditorPage.value;
        websitePreviewPath = previewPath;
        const parameters = new URLSearchParams(search);
        parameters.set("admin-preview", `${Date.now()}-${++websitePreviewRequest}`);
        websitePreviewSearch = `?${parameters}`;
        syncWebsiteDraftState();
        websiteEditorPreview.src = `${previewPath}${websitePreviewSearch}${hash}`;
        websitePreviewDeadline = Date.now() + 30000;
        websitePreviewTimer = window.setInterval(() => {
            const preview = getEditorPreviewDocument();
            if (preview?.body && preview.location.pathname === websitePreviewPath && preview.location.search === websitePreviewSearch && preview.readyState !== "loading") {
                finishWebsitePreview();
            } else if (Date.now() >= websitePreviewDeadline) {
                window.clearInterval(websitePreviewTimer);
                websiteEditorFields.textContent = "The selected page could not be loaded. Use Reload preview to retry.";
                websiteEditorPreviewStatus.textContent = "Preview unavailable.";
                setStatus(websiteEditorStatus, "The preview did not load the selected page within 30 seconds.", "error");
            }
        }, 100);
    };

    const finishWebsitePreview = () => {
        const preview = getEditorPreviewDocument();
        if (!websiteLoading || !preview?.body || preview.location.pathname !== websitePreviewPath || preview.location.search !== websitePreviewSearch) return;
        window.clearInterval(websitePreviewTimer);
        websiteLoading = false;
        preview.addEventListener("click", handleWebsitePreviewClick, true);
        preview.addEventListener("auxclick", handleWebsitePreviewClick, true);
        preview.addEventListener("submit", (event) => {
            event.preventDefault();
            event.stopImmediatePropagation();
            setStatus(websiteEditorStatus, "Form submissions are disabled in preview. Use Open Page to use the full website.", "error");
        }, true);
        preview.addEventListener("keydown", (event) => {
            if (websitePreviewMode === "edit" && event.key === "Enter" && event.target instanceof preview.defaultView.Element && !event.target.matches("input,textarea,select")) handleWebsitePreviewClick(event);
        }, true);
        const style = preview.createElement("style");
        style.textContent = "body[data-admin-preview-mode=edit] [data-admin-copy-active] { outline: 3px solid #38bdf8 !important; outline-offset: 3px; } body[data-admin-preview-mode=edit] :is(a,button,h1,h2,h3,p,label,img,summary):hover { outline: 2px dashed #38bdf8; outline-offset: 2px; cursor: crosshair; } body[data-admin-preview-mode=edit] img[data-website-image-removed='true'] { display: block; opacity: .22; }";
        preview.head.appendChild(style);
        syncWebsitePreviewMode();
        renderWebsiteEditorFields();
        syncWebsiteDraftState();
    };

    document.addEventListener("shield:content-updated", () => {
        if (!siteApi) return;
        state.content = siteApi.loadSiteContent();
        if (websiteEditorPreview && websiteEditorPreview.dataset.initialized === "true") renderWebsiteEditorFields();
    });

    const initializeWebsiteEditor = () => {
        if (!websiteEditorPage || !websiteEditorPreview || websiteEditorPreview.dataset.initialized === "true") return;
        const tipStorageKey = "shield-admin-website-editor-tip-hidden";
        try {
            if (localStorage.getItem(tipStorageKey) === "true") websiteEditorTip?.classList.add("hidden");
        } catch (error) {
            console.warn("Website editor tip preference could not be loaded.", error);
        }
        document.getElementById("website-editor-tip-dismiss")?.addEventListener("click", () => websiteEditorTip?.classList.add("hidden"));
        document.getElementById("website-editor-tip-never")?.addEventListener("click", () => {
            try {
                localStorage.setItem(tipStorageKey, "true");
                websiteEditorTip?.classList.add("hidden");
            } catch (error) {
                setStatus(websiteEditorStatus, "The tip could not be hidden permanently because browser storage is unavailable.", "error");
            }
        });
        websiteEditorPreview.dataset.initialized = "true";
        websiteEditorPreview.addEventListener("load", finishWebsitePreview);
        websiteEditorPage.addEventListener("change", loadWebsiteEditorPage);
        websiteEditorSearch?.addEventListener("input", renderWebsiteEditorFields);
        if (websiteEditorSave) {
            websiteEditorSave.addEventListener("click", async () => {
                const pagePath = websiteEditorPage.value;
                const draft = { ...(state.websiteCopyDraft[pagePath] || {}) };
                if (websiteSaving) return;
                if (!Object.keys(draft).length) {
                    setStatus(websiteEditorStatus, "No text changes to publish.", "error");
                    return;
                }
                websiteSaving = true;
                syncWebsiteDraftState();
                try {
                    await persistSiteContent((current) => ({
                        ...current,
                        pages: {
                            ...(current.pages || {}),
                            [pagePath]: { ...(current.pages?.[pagePath] || {}), ...draft }
                        }
                    }));
                    state.websiteCopyDraft[pagePath] = {};
                    websitePageBaselines.delete(pagePath);
                    loadWebsiteEditorPage();
                    setStatus(websiteEditorStatus, "Website copy published.", "ok");
                } catch (error) {
                    setStatus(websiteEditorStatus, error.message || "Unable to publish website copy.", "error");
                } finally {
                    websiteSaving = false;
                    syncWebsiteDraftState();
                }
            });
        }
        if (websiteEditorReset) {
            websiteEditorReset.addEventListener("click", () => {
                if (websiteSaving || !window.confirm("Discard unpublished changes on this page? Drafts on other pages will be kept.")) return;
                state.websiteCopyDraft[websiteEditorPage.value] = {};
                websitePageBaselines.delete(websiteEditorPage.value);
                loadWebsiteEditorPage();
                if (websiteEditorStatus) websiteEditorStatus.classList.add("hidden");
            });
        }
        document.getElementById("website-editor-reload").addEventListener("click", loadWebsiteEditorPage);
        document.querySelectorAll("[data-preview-mode]").forEach((button) => button.addEventListener("click", () => {
            websitePreviewMode = button.dataset.previewMode;
            syncWebsitePreviewMode();
        }));
        ["expand", "collapse"].forEach((action) => document.getElementById(`website-editor-${action}`).addEventListener("click", () => {
            websiteEditorFields.querySelectorAll("details").forEach((group) => { group.open = action === "expand"; });
        }));
        document.querySelectorAll("[data-preview-width]").forEach((button) => button.addEventListener("click", () => {
            websiteEditorPreview.dataset.width = button.dataset.previewWidth;
            document.querySelectorAll("[data-preview-width]").forEach((item) => item.setAttribute("aria-pressed", String(item === button)));
        }));
        loadWebsiteEditorPage();
    };

    const openWebsiteEditorPage = (page) => {
        if (websiteSaving) return;
        if (page) {
            websiteEditorPage.value = page;
            websiteEditorSearch.value = "";
        }
        if (page && websiteEditorPreview.dataset.initialized === "true") loadWebsiteEditorPage();
        else initializeWebsiteEditor();
    };

    const readAsDataUrl = (file) => {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ""));
            reader.onerror = () => reject(new Error("Image could not be processed."));
            reader.readAsDataURL(file);
        });
    };

    // Article images are stored inline, so shrink them before saving to keep published pages fast.
    const compressStudioImage = async (file, maxWidth) => compressDataUrl(await readAsDataUrl(file), maxWidth);
    const compressDataUrl = async (source, maxWidth) => {
        const image = await new Promise((resolve, reject) => {
            const node = new Image();
            node.onload = () => resolve(node);
            node.onerror = () => reject(new Error("Image could not be processed."));
            node.src = source;
        });
        const scale = Math.min(1, maxWidth / (image.naturalWidth || maxWidth));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Image processing is unavailable in this browser.");
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        let output = canvas.toDataURL("image/webp", 0.8);
        if (!output.startsWith("data:image/webp")) output = canvas.toDataURL("image/jpeg", 0.82);
        return output.length < source.length ? output : source;
    };

    const normalizeStudioLink = (value) => {
        let href = String(value || "").trim();
        if (!href) return "";
        href = href.replace(/^(?:https?:\/*)+(https?:\/\/)/i, "$1").replace(/^(https?):\/*(?=[^/])/i, "$1://");
        if (/^(mailto:|tel:|#)/i.test(href)) return href;
        if (href.startsWith("//")) href = "https:" + href;
        else if (!/^[a-z][a-z0-9+.-]*:/i.test(href) && !href.startsWith("/") && /^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:[/?#:]|$)/i.test(href)) href = "https://" + href;
        if (href.startsWith("/")) return href;
        try {
            const parsed = new URL(href);
            if (!["http:", "https:"].includes(parsed.protocol)) return "";
            if (/^(?:www\.)?shield-assurance\.com$/i.test(parsed.hostname)) return (parsed.pathname || "/") + parsed.search + parsed.hash;
            return parsed.href;
        } catch {
            return "";
        }
    };

    const repairStudioLinks = () => {
        if (!studioEditor) return false;
        let changed = false;
        studioEditor.querySelectorAll("a[href]").forEach((link) => {
            const raw = link.getAttribute("href");
            const href = normalizeStudioLink(raw);
            if (href && href !== raw) {
                link.setAttribute("href", href);
                changed = true;
            }
        });
        return changed;
    };

    const updateHeadshotPreview = (image, label) => {
        if (!headshotPreview || !headshotLabel) {
            return;
        }

        if (image) {
            headshotPreview.src = image;
            headshotPreview.classList.remove("hidden");
            headshotLabel.textContent = label || "Custom headshot ready.";
        } else {
            headshotPreview.src = "";
            headshotPreview.classList.add("hidden");
            headshotLabel.textContent = "No custom headshot selected.";
        }
    };

    const normalizePhoneLink = (phone) => {
        const digits = String(phone || "").replace(/[^\d+]/g, "");
        if (!digits) {
            throw new Error("Enter a valid agency phone number.");
        }
        if (!/^\+?1?\d{10}$/.test(digits)) {
            throw new Error("Enter a valid 10-digit agency phone number, optionally prefixed with +1.");
        }

        if (digits.startsWith("+")) {
            return digits;
        }

        if (digits.length === 10) {
            return `+1${digits}`;
        }

        return `+${digits}`;
    };

    const hydrateCompanyForm = () => {
        if (!state.content || !companyForm) {
            return;
        }

        companyForm.officePhone.value = state.content.company.officePhone || "";
        companyForm.supportEmail.value = state.content.company.supportEmail || "";
        companyForm.azLicense.value = state.content.company.azLicense || "";
        companyForm.mailingAddress.value = state.content.company.mailingAddress || "";
        companyForm.linkedinUrl.value = state.content.company.linkedinUrl === "#" ? "" : state.content.company.linkedinUrl || "";
        companyForm.facebookUrl.value = state.content.company.facebookUrl === "#" ? "" : state.content.company.facebookUrl || "";
        companyForm.instagramUrl.value = state.content.company.instagramUrl === "#" ? "" : state.content.company.instagramUrl || "";
        companyForm.threadsUrl.value = state.content.company.threadsUrl === "#" ? "" : state.content.company.threadsUrl || "";
        companyForm.googleBusinessUrl.value = state.content.company.googleBusinessUrl === "#" ? "" : state.content.company.googleBusinessUrl || "";
        companyForm.twitterUrl.value = state.content.company.twitterUrl === "#" ? "" : state.content.company.twitterUrl || "";
        companyDirty = false;
        syncCompanyDraftState();
    };

    let siteContentWrite = Promise.resolve();
    const persistSiteContent = (update) => {
        const save = async () => {
            const current = await backend.getSiteContent();
            if (!current || typeof current !== "object") throw new Error("Shared website content is unavailable. Nothing was published.");
            const next = update(current);
            await backend.saveSiteContent(next);
            state.content = siteApi.saveSiteContent(next);
            return state.content;
        };
        siteContentWrite = siteContentWrite.then(save, save);
        return siteContentWrite;
    };

    let companyDirty = false;
    let companySaving = false;
    let agentDirty = false;
    let agentSaving = false;
    let legalDirty = false;
    let legalSaving = false;
    const syncCompanyDraftState = () => {
        document.getElementById("company-draft-state").textContent = companySaving ? "Publishing shared company settings..." : companyDirty ? "Unpublished company changes." : "No unpublished changes.";
        document.getElementById("company-discard").disabled = companySaving || !companyDirty;
    };

    document.querySelectorAll("[data-agency-section-target]").forEach((button) => {
        button.addEventListener("click", () => {
            const target = button.dataset.agencySectionTarget;
            document.querySelectorAll("[data-agency-section]").forEach((section) => section.classList.toggle("hidden", section.dataset.agencySection !== target));
            document.querySelectorAll("[data-agency-section-target]").forEach((item) => item.setAttribute("aria-pressed", String(item === button)));
            document.getElementById("agency-main-card").classList.toggle("hidden", target === "legal");
            agentResetButton.classList.toggle("hidden", target !== "profiles");
            document.getElementById("agency-section-heading").textContent = target === "profiles" ? "Public agency profiles" : "Contact & social";
            document.getElementById("agency-section-description").textContent = target === "profiles"
                ? "Publish the people visitors see on the agency page. This does not grant dashboard access."
                : "Shared contact, licensing, address, and social links. These take precedence over Website Editor copy.";
        });
    });

    companyForm?.addEventListener("input", () => {
        companyDirty = true;
        companyStatus.classList.add("hidden");
        syncCompanyDraftState();
    });
    document.getElementById("company-discard")?.addEventListener("click", () => {
        if (companySaving || !window.confirm("Discard unpublished company settings?")) return;
        hydrateCompanyForm();
        companyStatus.classList.add("hidden");
    });
    agentForm?.addEventListener("input", () => { agentDirty = true; });
    legalDocumentForm?.addEventListener("input", (event) => {
        if (event.target === legalDocumentForm.elements.slug || event.target.id === "legal-pdf-upload" || event.target.id === "legal-import-reviewed") return;
        legalDirty = true;
        legalDocumentStatus.classList.add("hidden");
        document.getElementById("legal-draft-state").textContent = "Unpublished legal document changes.";
    });
    window.addEventListener("beforeunload", (event) => {
        const websiteDirty = Object.values(state.websiteCopyDraft).some((draft) => Object.keys(draft).length);
        if (companyDirty || agentDirty || legalDirty || websiteDirty || companySaving || agentSaving || legalSaving || websiteSaving || window.ShieldLegalEditor?.isBusy()) {
            event.preventDefault();
            event.returnValue = "";
        }
    });

    const getLegalDocumentBySlug = (slug) => {
        return (Array.isArray(state.legalDocuments) ? state.legalDocuments : []).find((document) => document.slug === slug) || null;
    };

    const hydrateLegalDocumentForm = () => {
        if (!legalDocumentForm) {
            return;
        }

        const fields = legalDocumentForm.elements;
        const slug = fields.slug.value || "terms-of-use";
        const legalDocument = getLegalDocumentBySlug(slug);
        if (!legalDocument) {
            ["title", "effectiveDate", "lastRevised", "pdfUrl", "contentHtml"].forEach((key) => { fields[key].value = ""; });
            fields.title.value = slug === "privacy-policy" ? "Privacy Policy" : "Terms of Use";
            legalDirty = false;
            document.getElementById("legal-draft-state").textContent = "Not published yet. Import a PDF or add approved content.";
            window.ShieldLegalEditor?.reset();
            return;
        }

        fields.title.value = legalDocument.title || "";
        fields.effectiveDate.value = legalDocument.effectiveDate || "";
        fields.lastRevised.value = legalDocument.lastRevised || "";
        fields.pdfUrl.value = legalDocument.pdfUrl || "";
        fields.contentHtml.value = legalDocument.contentHtml || "";
        legalDirty = false;
        document.getElementById("legal-draft-state").textContent = "No unpublished changes.";
        window.ShieldLegalEditor?.reset();
    };

    const hydrateStudio = () => {
        const article = state.article;
        if (!article) return;
        if (studioTitle) studioTitle.value = article.title || "";
        if (studioSlug) studioSlug.value = article.slug || "";
        syncStudioSlug();
        if (studioCategory) studioCategory.value = article.category || "Home Insurance";
        if (studioContentType) studioContentType.value = article.content_type || "Guide";
        if (studioExcerpt) studioExcerpt.value = article.excerpt || "";
        if (studioAuthor) studioAuthor.value = article.author_name || "";
        if (studioAuthorCredentials) studioAuthorCredentials.value = article.author_credentials || "";
        if (studioReviewer) studioReviewer.value = article.reviewer_name || "";
        if (studioReviewerCredentials) studioReviewerCredentials.value = article.reviewer_credentials || "";
        if (studioPublishedAt) studioPublishedAt.value = article.published_at ? article.published_at.slice(0, 10) : "";
        if (studioRelatedService) studioRelatedService.value = article.related_service_url || "";
        if (studioCategory) studioCategory.value = article.category || studioCategory.value;
        if (studioCoverAlt) studioCoverAlt.value = article.cover_image_alt || "";
        if (studioOgTitle) studioOgTitle.value = article.og_title || "";
        if (studioOgDescription) studioOgDescription.value = article.og_description || "";
        if (studioSources) studioSources.value = Array.isArray(article.sources) ? article.sources.join("\n") : "";
        if (studioEditor) {
            studioEditor.innerHTML = article.content_html || article.contentHtml || "";
            normalizeStudioEditor();
        }
        if (studioCoverImage) delete studioCoverImage.dataset.value;
        if (article.cover_image_url && studioCoverImage && studioCoverPreview) {
            studioCoverImage.src = article.cover_image_url;
            studioCoverPreview.classList.remove("hidden");
        } else {
            if (studioCoverImage) {
                studioCoverImage.src = "";
                delete studioCoverImage.dataset.value;
            }
            studioCoverPreview?.classList.add("hidden");
        }
        updateStudioStateNote();
        studioDirty = repairStudioLinks();
        resetStudioHistory();
    };

    const optimizeStudioImages = async (article) => {
        const large = (src) => /^data:image\//.test(src || "") && src.length > 400 * 1024;
        const coverSource = studioCoverImage?.dataset.value || article?.cover_image_url;
        let optimized = false;
        if (large(coverSource) && !studioCoverPreview?.classList.contains("hidden")) {
            const smaller = await compressDataUrl(coverSource, 1600);
            if (state.article !== article) return;
            if (smaller.length < coverSource.length && studioCoverImage) {
                studioCoverImage.src = smaller;
                studioCoverImage.dataset.value = smaller;
                optimized = true;
            }
        }
        for (const img of Array.from(studioEditor?.querySelectorAll("img") || [])) {
            const src = img.getAttribute("src");
            if (!large(src)) continue;
            const smaller = await compressDataUrl(src, 1200);
            if (state.article !== article) return;
            if (smaller.length < src.length) { img.setAttribute("src", smaller); optimized = true; }
        }
        if (optimized && state.article === article) {
            studioEditor.dispatchEvent(new Event("input", { bubbles: true }));
            markStudioChanged();
            setStatus(studioStatus, "Images were optimized for faster loading. Save or publish to apply.", "ok");
        }
    };

    const clearStudioForm = () => {
        state.article = null;
        studioValidationShown = false;
        studioDirty = false;
        studioForm?.reset();
        const reviewNote = document.getElementById("studio-review-note");
        if (reviewNote) reviewNote.value = "";
        syncStudioCategory();
        updateStudioStateNote();
        if (studioEditor) {
            studioEditor.innerHTML = "";
            normalizeStudioEditor();
            resetStudioHistory();
        }
        [studioTitle, studioEditor].forEach((field) => setStudioFieldInvalid(field, false));
        if (studioCoverImage) {
            studioCoverImage.src = "";
            delete studioCoverImage.dataset.value;
        }
        studioCoverPreview?.classList.add("hidden");
        setStudioEditorTab("write");
        studioStatus?.classList.add("hidden");
    };

    const studioServiceLabel = (url) => {
        const option = Array.from(studioRelatedService?.options || []).find((item) => item.value === url);
        return url && option ? option.textContent : "General";
    };

    const formatStudioDate = (value) => (value ? new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "");

    const renderArticleLibrary = () => {
        if (!studioArticleLibrary) return;
        studioArticleLibrary.replaceChildren();

        const articles = state.articles || [];
        if (!articles.length) {
            const empty = document.createElement("p");
            empty.className = "px-4 py-10 text-center text-sm text-slate-500";
            empty.textContent = state.articleSearch
                ? "No articles match your search."
                : { draft: "No drafts yet. Start with New Article.", review: isAdmin() ? "Nothing is waiting for review." : "Nothing submitted for review.", published: "Nothing is published yet.", archived: "No archived articles." }[state.articleTab];
            studioArticleLibrary.appendChild(empty);
        }

        const draftTab = state.articleTab === "draft" || state.articleTab === "review";
        articles.forEach((article) => {
            const row = document.createElement("div");
            row.className = "content-record";
            const info = document.createElement("div");
            info.className = "min-w-0 flex-1";
            const editHref = `#/articles/${encodeURIComponent(article.id)}/edit`;
            const canOpen = draftTab && can("articles.view");
            const title = document.createElement(canOpen ? "a" : "p");
            if (canOpen) title.href = editHref;
            title.className = `content-record-title${canOpen ? " hover:text-shieldBlue" : ""}`;
            title.textContent = article.title || "Untitled article";
            const metaParts = [studioServiceLabel(article.related_service_url)];
            if (draftTab) {
                const who = article.author?.full_name || article.author?.email;
                if (can("articles.review") && who) metaParts.push(`By ${who}`);
                const assignee = article.assignee?.full_name || article.assignee?.email;
                if (assignee) metaParts.push(`Assigned to ${assignee}`);
                if (article.article_id) metaParts.push("Revising a live article");
                if (article.workflow_status === "changes_requested") metaParts.push("Changes requested");
            }
            if (article.updated_at) metaParts.push(`Updated ${formatStudioDate(article.updated_at)}`);
            const meta = document.createElement("p");
            meta.className = "content-record-meta";
            meta.textContent = metaParts.join(" \u00b7 ");
            const badge = document.createElement("span");
            badge.className = "content-badge";
            badge.dataset.status = article.workflow_status || article.status;
            badge.textContent = { draft: "Draft", changes_requested: "Changes requested", in_review: "In review", published: "Published", archived: "Archived" }[badge.dataset.status] || "Draft";
            const excerpt = document.createElement("p");
            excerpt.className = "content-record-excerpt";
            excerpt.textContent = article.excerpt || "No summary added yet.";
            info.append(badge, title, excerpt, meta);
            if (article.workflow_status === "changes_requested" && article.review_notes) {
                const note = document.createElement("p");
                note.className = "content-review-note";
                note.textContent = `Review notes: ${article.review_notes}`;
                info.appendChild(note);
            }

            const actions = document.createElement("div");
            actions.className = "content-record-actions";
            const actionClass = "rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50";
            const addAction = (label, action, extraClass = "") => {
                const button = document.createElement("button");
                button.type = "button";
                button.className = `${actionClass} ${extraClass}`.trim();
                button.textContent = label;
                button.setAttribute("data-studio-action", action);
                button.setAttribute("data-article-id", article.id);
                button.setAttribute("data-article-title", article.title || "Untitled article");
                actions.appendChild(button);
            };
            const addLink = (label, href, external = false) => {
                const link = document.createElement("a");
                link.href = href;
                link.className = actionClass;
                link.textContent = label;
                if (external) {
                    link.target = "_blank";
                    link.rel = "noopener noreferrer";
                }
                actions.appendChild(link);
            };
            if (state.articleTab === "draft") {
                if (can("articles.edit")) addLink("Edit", editHref);
                else addLink("View draft", editHref);
                if (can("articles.review")) addAction("Assign", "assign-draft");
                if (can("articles.delete")) addAction("Delete", "delete-draft", "text-rose-700");
            } else if (state.articleTab === "review") {
                if (can("articles.review")) {
                    addLink("Review", editHref);
                    addAction("Assign", "assign-draft");
                } else {
                    addLink(can("articles.publish") ? "Review for publication" : "View draft", editHref);
                    if (can("articles.submit") && [article.author_id, article.assigned_to].includes(state.profile?.id)) addAction("Withdraw to edit", "withdraw");
                }
            } else if (state.articleTab === "published") {
                if (can("articles.edit")) addAction("Edit", "revise");
                addLink("View live", `/articles/${encodeURIComponent(article.slug)}/`, true);
                if (can("articles.review")) addAction("Assign", "assign-article");
                if (can("articles.publish")) addAction("Unpublish", "unpublish");
            } else {
                if (can("articles.edit")) addAction("Edit draft", "revise");
                if (can("articles.publish")) addAction("Republish", "restore");
                if (can("articles.delete")) addAction("Delete", "delete-article", "text-rose-700");
            }
            row.append(info, actions);
            studioArticleLibrary.appendChild(row);
        });

        const totalPages = Math.max(1, Math.ceil(state.articleTotal / state.articlePageSize));
        const first = state.articleTotal ? (state.articlePage - 1) * state.articlePageSize + 1 : 0;
        const last = Math.min(state.articlePage * state.articlePageSize, state.articleTotal);
        if (studioLibraryPageLabel) studioLibraryPageLabel.textContent = `${first}-${last} of ${state.articleTotal} articles · Page ${state.articlePage} of ${totalPages}`;
        if (studioLibraryPrevious) studioLibraryPrevious.disabled = state.articlePage <= 1;
        if (studioLibraryNext) studioLibraryNext.disabled = state.articlePage >= totalPages;
    };

    let articleLibraryRequest = 0;
    let articleCountsRequest = 0;

    const refreshArticleCounts = async () => {
        if (!backend || typeof backend.countArticleBuckets !== "function") return;
        const request = ++articleCountsRequest;
        const status = document.getElementById("studio-counts-status");
        try {
            const counts = await backend.countArticleBuckets();
            if (request !== articleCountsRequest) return;
            document.querySelectorAll("[data-tab-count]").forEach((node) => {
                const key = node.getAttribute("data-tab-count");
                node.textContent = String(counts[key]);
                node.classList.toggle("is-alert", key === "review" && can("articles.review") && counts.review > 0);
            });
            status?.classList.add("hidden");
        } catch (error) {
            if (request !== articleCountsRequest) return;
            document.querySelectorAll("[data-tab-count]").forEach((node) => {
                node.textContent = "--";
                node.classList.remove("is-alert");
            });
            if (status) {
                status.textContent = error.message || "Unable to load article totals. Refresh to retry.";
                status.dataset.state = "error";
                status.classList.remove("hidden");
            }
        }
    };

    const loadArticleLibrary = async () => {
        if (!backend || typeof backend.listDrafts !== "function") return;
        const request = ++articleLibraryRequest;
        const queue = {
            draft: ["Draft articles", "Private drafts and requested revisions."],
            review: ["Review queue", "Submissions awaiting an editorial decision."],
            published: ["Published guides", "Live articles currently available to visitors."],
            archived: ["Archived guides", "Offline articles you can revise or restore."]
        }[state.articleTab];
        document.getElementById("studio-library-heading").textContent = queue[0];
        document.getElementById("studio-library-description").textContent = queue[1];
        studioArticleLibrary.setAttribute("aria-busy", "true");
        studioArticleLibrary.inert = true;
        studioLibraryPrevious.disabled = true;
        studioLibraryNext.disabled = true;
        document.getElementById("studio-library-refresh").disabled = true;
        if (studioLibraryStatus) delete studioLibraryStatus.dataset.state;
        if (studioLibraryStatus) studioLibraryStatus.textContent = "Loading articles...";
        void refreshArticleCounts();
        try {
            const paging = { search: state.articleSearch, page: state.articlePage, pageSize: state.articlePageSize };
            const result = state.articleTab === "draft"
                ? await backend.listDrafts({ ...paging, workflow: ["draft", "changes_requested"] })
                : state.articleTab === "review"
                    ? await backend.listDrafts({ ...paging, workflow: ["in_review"] })
                    : await backend.listArticles({ ...paging, status: state.articleTab });
            if (request !== articleLibraryRequest) return;
            state.articles = result.articles || [];
            state.articleTotal = Number(result.total || 0);
            const totalPages = Math.max(1, Math.ceil(state.articleTotal / state.articlePageSize));
            if (state.articlePage > totalPages) {
                state.articlePage = totalPages;
                await loadArticleLibrary();
                return;
            }
            renderArticleLibrary();
            if (studioLibraryStatus) studioLibraryStatus.textContent = state.flash || "Connected to shared article records.";
            state.flash = "";
        } catch (error) {
            if (request !== articleLibraryRequest) return;
            state.articles = [];
            state.articleTotal = 0;
            renderArticleLibrary();
            studioArticleLibrary.textContent = "Article records could not be loaded. Refresh to retry.";
            if (studioLibraryStatus) {
                studioLibraryStatus.dataset.state = "error";
                studioLibraryStatus.textContent = error.message || "Unable to load the shared article library.";
            }
        } finally {
            if (request === articleLibraryRequest) {
                studioArticleLibrary.setAttribute("aria-busy", "false");
                studioArticleLibrary.inert = false;
                document.getElementById("studio-library-refresh").disabled = false;
            }
        }
    };

    const openStudioArticle = async (draftId, isCurrent = () => true) => {
        if (!backend || typeof backend.getDraft !== "function") return false;
        try {
            const draft = await backend.getDraft(draftId);
            if (!isCurrent()) return false;
            if (!draft) return false;
            state.article = draft;
            hydrateStudio();
            return true;
        } catch (error) {
            if (!isCurrent()) return false;
            setStatus(studioStatus, error.message || "Unable to load this article.", "error");
            return false;
        }
    };

    const readStudioImage = (file) => {
        if (!file || !file.type.startsWith("image/") || file.size > 15 * 1024 * 1024) {
            setStatus(studioStatus, "Choose a PNG, JPG, or WebP image up to 15MB.", "error");
            return;
        }
        compressStudioImage(file, 1600).then((dataUrl) => {
            if (!studioCoverImage || !studioCoverPreview) return;
            studioCoverImage.src = dataUrl;
            studioCoverPreview.classList.remove("hidden");
            studioCoverImage.dataset.value = dataUrl;
            markStudioChanged();
        }).catch((error) => setStatus(studioStatus, error.message, "error"));
    };

    const studioPlaceholderTexts = [
        "Enter an important coverage consideration here.",
        "Enter a practical takeaway.", "Enter a second policy consideration.",
        "Enter a reader question", "Enter a clear, accurate answer.",
        "Enter coverage", "Enter the practical protection", "Enter the relevant limitation or option",
        "Enter a verified statistic", "Add the source in the article references.", "Add image caption..."
    ];
    const findStudioPlaceholders = () => {
        if (!studioEditor) return [];
        return Array.from(studioEditor.querySelectorAll("p, li, h3, td, span, small, figcaption"))
            .filter((element) => studioPlaceholderTexts.includes(element.textContent.trim()));
    };

    const getStudioChecklist = () => {
        const summary = (studioExcerpt?.value || "").trim();
        const hasCover = Boolean((studioCoverImage?.dataset.value || state.article?.cover_image_url) && !studioCoverPreview?.classList.contains("hidden"));
        const placeholders = findStudioPlaceholders();
        const items = [
            { label: studioTitle?.value.trim() ? "Title entered" : "Add an article title", level: studioTitle?.value.trim() ? "ok" : "error" },
            { label: studioHasContent() ? "Article content written" : "Write the article content", level: studioHasContent() ? "ok" : "error" },
            { label: summary.length >= 40 ? "Summary written" : "Add a summary of at least 40 characters (shown on the article card)", level: summary.length >= 40 ? "ok" : "warn" },
            { label: studioRelatedService?.value ? "Services button selected" : "Article library only (no Services button assigned)", level: "ok" },
            { label: placeholders.length ? `Replace this example text in the article: "${placeholders[0].textContent.trim()}". Write your own text there, or remove that block if you don't need it.` : "No example text left to replace", level: placeholders.length ? "warn" : "ok", target: placeholders[0] }
        ];
        if (hasCover) {
            const alt = Boolean((studioCoverAlt?.value || "").trim());
            items.push({ label: alt ? "Cover image has alt text" : "Add alt text for the cover image", level: alt ? "ok" : "warn" });
        }
        return items;
    };

    const renderStudioChecklist = () => {
        if (!studioChecklist) return;
        const icons = { ok: "\u2713", warn: "!", error: "\u2715" };
        const tones = { ok: "bg-emerald-100 text-emerald-700", warn: "bg-amber-100 text-amber-700", error: "bg-rose-100 text-rose-700" };
        const heading = document.createElement("p");
        heading.className = "text-xs font-bold uppercase tracking-[0.2em] text-slate-500";
        heading.textContent = "Before you publish";
        const list = document.createElement("ul");
        list.className = "mt-3 space-y-2";
        getStudioChecklist().forEach((item) => {
            const entry = document.createElement("li");
            entry.className = "flex items-start gap-3 text-sm text-slate-700";
            const icon = document.createElement("span");
            icon.className = `grid h-5 w-5 shrink-0 place-content-center rounded-full text-xs font-bold ${tones[item.level]}`;
            icon.textContent = icons[item.level];
            const text = document.createElement("span");
            text.textContent = item.label;
            entry.append(icon, text);
            if (item.target) {
                const locate = document.createElement("button");
                locate.type = "button";
                locate.className = "shrink-0 font-semibold text-sky-700 underline";
                locate.textContent = "Find text";
                locate.addEventListener("click", () => {
                    studioPreview?.classList.add("hidden");
                    item.target.scrollIntoView({ behavior: "smooth", block: "center" });
                    studioEditor.focus();
                    selectStudioContents(item.target);
                });
                entry.appendChild(locate);
            }
            list.appendChild(entry);
        });
        studioChecklist.replaceChildren(heading, list);
    };

    const renderStudioPreview = () => {
        if (!studioPreview || !studioEditor || !studioTitle) return;
        renderStudioChecklist();
        const content = studioContentHtml();
        studioPreview.innerHTML = `<p class="text-xs font-bold uppercase tracking-[0.2em] text-sky-600">Live Preview</p><h2 class="display-font mt-2 text-3xl font-bold text-slate-900">${escapeHtml(studioTitle.value.trim() || "Untitled Article")}</h2><p class="mt-2 text-sm font-semibold text-slate-500">${escapeHtml(studioServiceLabel(studioRelatedService?.value || ""))}</p><div id="studio-preview-body" class="studio-preview-body mt-6 max-w-none text-slate-700">${content || "<p class='text-slate-400'>Nothing written yet.</p>"}</div>`;
    };

    const saveStudioArticle = async (action) => {
        if (!studioTitle || !studioEditor || studioSaving) return;
        if (action === "final" && !can("articles.edit") && (can("articles.publish") || can("articles.submit")) && state.article?.id) {
            const publish = can("articles.publish");
            if (!window.confirm(publish ? "Publish the saved version of this article to the live website?" : "Submit the saved version of this article for review?")) return;
            studioSaving = true;
            studioPublishButton.disabled = true;
            try {
                if (publish) await backend.publishDraft(state.article.id);
                else await backend.submitDraft(state.article.id);
                state.flash = publish ? "Published. The saved article is now live on the website." : "Submitted for review.";
                studioNavigate(publish ? "#/articles/published" : "#/articles/review");
            } catch (error) { setStatus(studioStatus, error.message, "error"); }
            finally { studioSaving = false; studioPublishButton.disabled = false; }
            return;
        }
        if (!can("articles.edit") || (action === "final" && !can("articles.publish") && !can("articles.submit"))) {
            setStatus(studioStatus, "Your account cannot perform this article action.", "error");
            return;
        }
        repairStudioLinks();
        const finalizing = action === "final";
        const admin = can("articles.publish");
        const title = studioTitle.value.trim();
        const contentHtml = studioContentHtml();
        syncStudioSlug();
        const slug = studioSlug?.value || slugifyTitle(title);
        const titleProblem = !title ? "Article Title" : !slug ? "Article Title (use letters or numbers)" : "";
        const requiredFields = [
            { field: studioTitle, label: titleProblem, missing: Boolean(titleProblem) },
            { field: studioEditor, label: "Article Content", missing: !contentHtml }
        ];
        const missingFields = requiredFields.filter((item) => item.missing);
        requiredFields.forEach((item) => setStudioFieldInvalid(item.field, item.missing));
        studioValidationShown = true;
        if (missingFields.length) {
            setStatus(studioStatus, `Please complete: ${missingFields.map((item) => item.label).join(", ")}.`, "error");
            missingFields[0].field?.focus();
            missingFields[0].field?.scrollIntoView({ behavior: "smooth", block: "center" });
            return;
        }
        if (!backend || typeof backend.saveDraft !== "function") {
            setStatus(studioStatus, "Article saving is not configured. Refresh the page and try again.", "error");
            return;
        }
        const outstanding = getStudioChecklist().filter((item) => item.level === "warn");
        const verb = admin ? "publishing" : "submitting";
        if (finalizing && outstanding.length && !window.confirm(`Before ${verb}:\n\n- ${outstanding.map((item) => item.label).join("\n- ")}\n\nContinue anyway?`)) return;
        const isNew = !state.article?.id;
        studioSaving = true;
        if (finalizing) studioForm.inert = true;
        [studioSaveDraftButton, studioPublishButton].forEach((button) => { if (button) button.disabled = true; });
        setStatus(studioStatus, finalizing ? (admin ? "Publishing..." : "Submitting...") : "Saving draft...", "pending");
        try {
            if (studioAutosave?.pending && !(await studioAutosave.flush())) throw new Error("Save could not be confirmed. Your browser recovery copy is retained.");
            const article = state.article;
            await optimizeStudioImages(article);
            if (state.article !== article) throw new Error("The article changed while saving. Please save it again.");
            if (finalizing && admin && studioRelatedService?.value) {
                let page = 1, total = 0;
                do {
                    const result = await backend.listArticles({ status: "published", page, pageSize: 50 });
                    const conflict = result.articles.find(article => article.related_service_url === studioRelatedService.value && article.id !== state.article?.article_id);
                    if (conflict) throw new Error(`"${conflict.title}" already uses this Services button. Edit that article and choose "None - article library only", then publish its changes before assigning this article.`);
                    total = result.total;
                    page++;
                } while ((page - 1) * 50 < total);
            }
            if (!studioAutosave) throw new Error("Automatic draft saving is unavailable. Reopen this article before saving.");
            studioAutosave.change();
            if (!(await studioAutosave.flush())) throw new Error("The cloud draft save failed. Check the autosave message; your recovery copy has been retained.");
            const draft = state.article;
            if (isNew && draft?.id) {
                studioCurrentHash = `#/articles/${draft.id}/edit`;
                window.history.replaceState(null, "", studioCurrentHash);
            }

            if (finalizing) {
                if (admin) {
                    await backend.publishDraft(draft.id);
                    state.flash = "Published. The article is now live on the website.";
                    studioNavigate("#/articles/published");
                } else {
                    await backend.submitDraft(draft.id);
                    state.flash = "Submitted for review. The admin has been notified.";
                    studioNavigate("#/articles/review");
                }
                return;
            }

            updateStudioStateNote();
            await loadArticleLibrary();
            setStatus(studioStatus, "Draft saved. It is not visible on the website.", "ok");
        } catch (error) {
            const message = String(error.message || "");
            const duplicate = error.code === "23505" || /duplicate key|unique constraint/i.test(message);
            const serviceConflict = duplicate && /articles_one_published_service_destination|related_service_url/i.test(message);
            const slugConflict = duplicate && /slug/i.test(message);
            if (slugConflict) setStudioFieldInvalid(studioTitle, true);
            const explanation = serviceConflict
                ? "This Services button is already assigned to a published article. Remove that article's assignment and publish the change before assigning this one."
                : slugConflict
                ? `The article address "${slug}" is already in use. For a new article, use a more distinct title. To change the existing article, open it from Published and choose Edit.`
                : duplicate
                ? "This save conflicts with an existing article or draft. Open the existing item from the article library to edit it. Details: " + message
                : message || "Unable to save the article.";
            setStatus(studioStatus, explanation, "error");
        } finally {
            studioSaving = false;
            studioForm.inert = false;
            [studioSaveDraftButton, studioPublishButton].forEach((button) => { if (button) button.disabled = false; });
        }
    };

    const studioTabBySegment = { drafts: "draft", review: "review", published: "published", archived: "archived" };
    const studioSegmentByTab = { draft: "drafts", review: "review", published: "published", archived: "archived" };

    const parseStudioRoute = () => {
        const match = window.location.hash.match(/^#\/articles(?:\/([^/?#]+))?(?:\/(edit))?/);
        if (!match) return null;
        const segment = match[1] || "drafts";
        if (studioTabBySegment[segment]) return { view: "list", tab: studioTabBySegment[segment] };
        if (segment === "new") return { view: "editor", id: null };
        if (match[2] === "edit") return { view: "editor", id: decodeURIComponent(segment) };
        return { view: "list", tab: "draft" };
    };

    const studioEditorIsOpen = () => Boolean(studioEditorView && !studioEditorView.classList.contains("hidden"));

    const syncStudioBarHeight = () => {
        if (studioActionBar && studioEditorView) studioEditorView.style.setProperty("--studio-bar-h", `${studioActionBar.offsetHeight}px`);
    };

    const setStudioEditorTab = (name) => {
        document.querySelectorAll("[data-studio-pane]").forEach((pane) => pane.classList.toggle("hidden", pane.getAttribute("data-studio-pane") !== name));
        document.querySelectorAll("[data-studio-editor-tab]").forEach((button) => {
            const active = button.getAttribute("data-studio-editor-tab") === name;
            button.classList.toggle("is-active", active);
            button.setAttribute("aria-selected", String(active));
        });
        if (name === "preview") renderStudioPreview();
        const panel = document.querySelector('[data-admin-panel="article-studio"]');
        if (panel) panel.scrollTop = 0;
    };

    const showStudioList = () => {
        studioListView?.classList.remove("hidden");
        studioEditorView?.classList.add("hidden");
        renderStudioRecoveries();
        document.querySelectorAll("[data-studio-tab]").forEach((button) => {
            const tab = button.getAttribute("data-studio-tab");
            const active = tab === state.articleTab;
            button.id = `studio-queue-${tab}`;
            button.setAttribute("aria-controls", "studio-library-panel");
            if (active) document.getElementById("studio-library-panel").setAttribute("aria-labelledby", button.id);
            button.classList.toggle("is-active", active);
            button.setAttribute("aria-selected", String(active));
            button.tabIndex = active ? 0 : -1;
        });
    };

    const showStudioEditor = () => {
        studioListView?.classList.add("hidden");
        studioEditorView?.classList.remove("hidden");
        syncStudioBarHeight();
    };

    const applyStudioRoute = async () => {
        if (!state.profile) return;
        if (studioSaving) {
            window.history.replaceState(null, "", studioCurrentHash);
            return;
        }
        const request = ++studioRouteRequest;
        let route = parseStudioRoute();
        if (!route) return;
        if (!can("articles.view")) return;
        if (studioAutosave?.pending && !(await studioAutosave.flush()) && !window.confirm("Cloud saving failed. Your browser recovery copy is retained if browser storage is available. Leave the editor?")) {
            window.history.replaceState(null, "", studioCurrentHash || "#/articles/drafts");
            return;
        }
        if (request !== studioRouteRequest) return;
        studioAutosave?.stop();
        studioAutosave = null;
        studioDirty = false;
        studioCurrentHash = window.location.hash;
        setActiveAdminPanel("article-studio");

        if (route.view === "list") {
            state.articleTab = route.tab;
            state.articlePage = 1;
            showStudioList();
            await loadArticleLibrary();
            return;
        }

        clearStudioForm();
        studioForm.inert = false;
        showStudioEditor();
        setStudioEditorTab("write");
        if (!route.id) {
            if (!can("articles.edit")) {
                showStudioList();
                setStatus(studioLibraryStatus, "Your account can view articles but cannot create or edit drafts.", "error");
                return;
            }
            const recovery = selectedStudioRecovery || studioRecoveryCopies().find(copy => !copy.draft.id);
            selectedStudioRecovery = null;
            if (can("articles.edit")) startStudioAutosave();
            if (recovery && window.confirm(`Restore the browser recovery copy of "${recovery.draft.title || "Untitled article"}"?`)) restoreStudioRecovery(recovery, false);
            studioTitle?.focus();
            return;
        }
        studioForm.inert = true;
        const opened = await openStudioArticle(route.id, () => request === studioRouteRequest);
        if (request !== studioRouteRequest) return;
        studioForm.inert = false;
        if (!opened) {
            if (selectedStudioRecovery && window.confirm("The saved draft is unavailable. Recover the browser copy as a separate draft?")) {
                const recovery = selectedStudioRecovery;
                selectedStudioRecovery = null;
                restoreStudioRecovery(recovery, true);
                return;
            }
            if (studioLibraryStatus) studioLibraryStatus.textContent = "That article could not be found.";
            window.location.hash = `#/articles/${studioSegmentByTab[state.articleTab] || "drafts"}`;
            return;
        }
        if (can("articles.edit") && !can("articles.review") && !can("articles.publish") && state.article?.workflow_status === "in_review") {
            state.flash = "This article is in review. Withdraw it from the In Review tab if you want to keep editing.";
            window.location.hash = "#/articles/review";
            return;
        }
        const recovery = selectedStudioRecovery || studioRecoveryCopies().find(copy => copy.draft.id === route.id);
        selectedStudioRecovery = null;
        if (can("articles.edit")) startStudioAutosave();
        if (can("articles.edit") && recovery && window.confirm(`Restore the browser recovery copy of "${recovery.draft.title || "Untitled article"}"? If the saved draft has changed, recovery will create a separate copy.`)) {
            restoreStudioRecovery(recovery, recovery.draft.expectedUpdatedAt !== state.article?.updated_at);
        }
    };

    const studioNavigate = (hash) => {
        if (window.location.hash === hash) void applyStudioRoute();
        else window.location.hash = hash;
    };

    const upsertLegalDocumentState = (document) => {
        const next = Array.isArray(state.legalDocuments) ? state.legalDocuments.slice() : [];
        const index = next.findIndex((item) => item.slug === document.slug);
        if (index >= 0) {
            next[index] = document;
        } else {
            next.push(document);
        }
        state.legalDocuments = next;
    };

    const hideCropModal = () => {
        if (!cropModal) {
            return;
        }

        cropModal.classList.add("hidden");
        cropModal.classList.remove("flex");
    };

    const showCropModal = () => {
        if (!cropModal) {
            return;
        }

        cropModal.classList.remove("hidden");
        cropModal.classList.add("flex");
    };

    const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

    const getCropHandles = (box) => {
        return {
            nw: { x: box.x, y: box.y },
            ne: { x: box.x + box.w, y: box.y },
            se: { x: box.x + box.w, y: box.y + box.h },
            sw: { x: box.x, y: box.y + box.h }
        };
    };

    const ensureCropBox = () => {
        if (!(cropCanvas instanceof HTMLCanvasElement)) {
            return;
        }

        if (!cropState.cropBox) {
            const margin = Math.round(cropCanvas.width * 0.15);
            const size = cropCanvas.width - margin * 2;
            cropState.cropBox = {
                x: margin,
                y: margin,
                w: size,
                h: size
            };
        }
    };

    const drawCropPreview = () => {
        if (!(cropCanvas instanceof HTMLCanvasElement) || !cropState.image) {
            return;
        }

        const ctx = cropCanvas.getContext("2d");
        if (!ctx) {
            return;
        }

        const targetW = cropCanvas.width;
        const targetH = cropCanvas.height;
        const imgW = cropState.image.naturalWidth;
        const imgH = cropState.image.naturalHeight;

        ctx.clearRect(0, 0, targetW, targetH);
        ctx.fillStyle = "#f8fafc";
        ctx.fillRect(0, 0, targetW, targetH);

        if (!imgW || !imgH) {
            return;
        }

        const baseScale = Math.max(targetW / imgW, targetH / imgH);
        const scale = baseScale * cropState.zoom;
        const drawW = imgW * scale;
        const drawH = imgH * scale;

        const maxX = Math.max(0, (drawW - targetW) / 2);
        const maxY = Math.max(0, (drawH - targetH) / 2);
        const shiftX = ((cropState.panX - 50) / 50) * maxX;
        const shiftY = ((cropState.panY - 50) / 50) * maxY;

        const x = (targetW - drawW) / 2 - shiftX;
        const y = (targetH - drawH) / 2 - shiftY;
        ctx.drawImage(cropState.image, x, y, drawW, drawH);

        cropState.renderFrame = {
            x,
            y,
            w: drawW,
            h: drawH,
            scale
        };

        if (cropState.mode === "border") {
            ensureCropBox();
            if (!cropState.cropBox) {
                return;
            }

            const box = cropState.cropBox;
            ctx.save();
            ctx.fillStyle = "rgba(15, 23, 42, 0.45)";
            ctx.fillRect(0, 0, targetW, targetH);
            ctx.clearRect(box.x, box.y, box.w, box.h);

            ctx.strokeStyle = "#0ea5e9";
            ctx.lineWidth = 3;
            ctx.strokeRect(box.x, box.y, box.w, box.h);

            const handles = Object.values(getCropHandles(box));
            ctx.fillStyle = "#ffffff";
            ctx.strokeStyle = "#0ea5e9";
            ctx.lineWidth = 2;
            handles.forEach((handle) => {
                const size = 10;
                ctx.fillRect(handle.x - size / 2, handle.y - size / 2, size, size);
                ctx.strokeRect(handle.x - size / 2, handle.y - size / 2, size, size);
            });

            ctx.restore();
        }
    };

    const getCanvasPoint = (event) => {
        if (!(cropCanvas instanceof HTMLCanvasElement)) {
            return null;
        }

        const rect = cropCanvas.getBoundingClientRect();
        if (!rect.width || !rect.height) {
            return null;
        }

        const scaleX = cropCanvas.width / rect.width;
        const scaleY = cropCanvas.height / rect.height;
        return {
            x: (event.clientX - rect.left) * scaleX,
            y: (event.clientY - rect.top) * scaleY
        };
    };

    const getHitRegion = (point) => {
        if (!cropState.cropBox) {
            return null;
        }

        const box = cropState.cropBox;
        const handles = getCropHandles(box);
        const radius = 14;

        const handleMatch = Object.entries(handles).find(([, h]) => {
            const dx = point.x - h.x;
            const dy = point.y - h.y;
            return Math.hypot(dx, dy) <= radius;
        });
        if (handleMatch) {
            return { type: "handle", handle: handleMatch[0] };
        }

        if (point.x >= box.x && point.x <= box.x + box.w && point.y >= box.y && point.y <= box.y + box.h) {
            return { type: "move" };
        }

        return null;
    };

    const loadCropImage = (dataUrl, label) => {
        return new Promise((resolve, reject) => {
            const image = new Image();
            image.onload = () => {
                cropState.image = image;
                cropState.sourceDataUrl = dataUrl;
                cropState.fileLabel = label || "Headshot";
                cropState.mode = "fit";
                cropState.zoom = 1;
                cropState.panX = 50;
                cropState.panY = 50;
                cropState.cropBox = null;
                cropState.drag = null;

                if (cropZoom) {
                    cropZoom.value = "1";
                }
                if (cropPanX) {
                    cropPanX.value = "50";
                }
                if (cropPanY) {
                    cropPanY.value = "50";
                }
                if (cropStyleFit instanceof HTMLInputElement) {
                    cropStyleFit.checked = true;
                }
                if (cropStyleBorder instanceof HTMLInputElement) {
                    cropStyleBorder.checked = false;
                }

                drawCropPreview();
                showCropModal();
                resolve();
            };
            image.onerror = () => reject(new Error("Image could not be loaded for cropping."));
            image.src = dataUrl;
        });
    };

    const processHeadshotFile = async (file) => {
        if (!file) {
            return;
        }

        const dataUrl = await readAsDataUrl(file);
        await loadCropImage(dataUrl, file.name);
    };

    const clearAgentForm = () => {
        if (!agentForm) {
            return;
        }

        agentForm.reset();
        const idInput = agentForm.querySelector("#agent-id");
        if (idInput) {
            idInput.value = "";
        }
        state.imageDataUrl = "";
        agentDirty = false;
        document.getElementById("agent-editor-heading").textContent = "New public profile";
        updateHeadshotPreview("", "");
    };

    const renderAgents = () => {
        const agents = state.content && Array.isArray(state.content.agents) ? state.content.agents : [];
        document.getElementById("agency-profile-count").textContent = String(agents.length);
        if (!agentList) {
            return;
        }

        if (agents.length === 0) {
            agentList.innerHTML = "<p class=\"rounded-xl border border-dashed border-slate-300 bg-white px-4 py-3 text-sm text-slate-500\">No published agents yet.</p>";
            return;
        }

        agentList.innerHTML = agents
            .map((agent) => {
                const image = agent.image || siteApi.createPlaceholderImage(agent.name);
                const roleLabel = agent.roleLabel || "Team Member";
                const isLeadership = String(agent.id || "") === "leadership";
                return `
                    <article class="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-start sm:justify-between">
                        <div class="flex gap-3">
                            <img src="${image}" alt="${escapeHtml(agent.name)}" class="h-16 w-16 rounded-xl border border-slate-200 object-cover">
                            <div>
                                <p class="font-bold text-slate-900">${escapeHtml(agent.name)}</p>
                                <p class="text-[11px] font-bold uppercase tracking-[0.2em] text-sky-600">${escapeHtml(roleLabel)}</p>
                                <p class="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">${escapeHtml(agent.title)}</p>
                            </div>
                        </div>
                        <div class="flex gap-2">
                            <button type="button" data-agent-edit="${escapeHtml(agent.id)}" class="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">Edit</button>
                            ${isLeadership ? "" : `<button type=\"button\" data-agent-remove=\"${escapeHtml(agent.id)}\" class=\"rounded-lg border border-rose-300 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50\">Remove</button>`}
                        </div>
                    </article>`;
            })
            .join("");
    };

    const hydrateIntegrationForm = async () => {
        await operations.loadIntegrations();
    };

    const hydrateLegalDocumentsFromBackend = async () => {
        if (backend && backend.isConfigured && typeof backend.listLegalDocuments === "function") {
            state.legalDocuments = await backend.listLegalDocuments();
        } else if (siteApi) {
            state.legalDocuments = siteApi.loadLegalDocuments();
        } else {
            hydrateLegalDocumentForm();
            return;
        }
        hydrateLegalDocumentForm();
    };

    const formatDate = (iso) => {
        const value = new Date(iso);
        if (Number.isNaN(value.getTime())) {
            return "-";
        }

        return value.toLocaleString();
    };

    const loadLeads = () => window.ShieldLeads.refresh();

    const assignDialog = document.getElementById("assign-dialog");
    const assignForm = document.getElementById("assign-form");
    const assignUser = document.getElementById("assign-user");
    const assignNote = document.getElementById("assign-note");
    const assignStatus = document.getElementById("assign-status");
    const assignSubmit = document.getElementById("assign-submit");
    let assignTarget = null;

    const openAssignDialog = async (target) => {
        if (!assignDialog || !backend) return;
        assignTarget = target;
        document.getElementById("assign-article-title").textContent = `"${target.title}"`;
        assignNote.value = "";
        assignStatus.classList.add("hidden");
        assignUser.replaceChildren();
        assignSubmit.disabled = true;
        try {
            const people = await backend.listArticleAssignees();
            people.forEach((person) => {
                const option = document.createElement("option");
                option.value = person.id;
                option.textContent = `${person.full_name || person.email} (${person.role_title || "Team member"})`;
                assignUser.appendChild(option);
            });
            if (people.length) assignSubmit.disabled = false;
            else setStatus(assignStatus, "No active account can edit articles. Give a team member Create and edit drafts access first.", "error");
        } catch (error) {
            setStatus(assignStatus, error.message || "Unable to load the team.", "error");
        }
        assignDialog.showModal();
    };

    document.getElementById("assign-cancel")?.addEventListener("click", () => assignDialog?.close());
    assignForm?.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (!assignTarget || !assignUser.value) return;
        assignSubmit.disabled = true;
        try {
            const note = assignNote.value.trim();
            if (assignTarget.kind === "draft") await backend.assignDraft(assignTarget.id, assignUser.value, note);
            else await backend.reviseArticle(assignTarget.id, assignUser.value, note);
            assignDialog.close();
            state.flash = "Assigned. They have been notified.";
            await loadArticleLibrary();
        } catch (error) {
            setStatus(assignStatus, error.message || "Unable to assign this article.", "error");
        } finally {
            assignSubmit.disabled = false;
        }
    });

    const notifBell = document.getElementById("notif-bell");
    const notifPanel = document.getElementById("notif-panel");
    const notifList = document.getElementById("notif-list");
    const notifBadge = document.getElementById("notif-badge");
    const notifState = { items: [], timer: null };

    const renderNotifications = () => {
        const unread = notifState.items.filter((item) => !item.read_at).length;
        if (notifBadge) {
            notifBadge.textContent = unread > 9 ? "9+" : String(unread);
            notifBadge.classList.toggle("hidden", unread === 0);
        }
        if (!notifList) return;
        notifList.replaceChildren();
        if (!notifState.items.length) {
            const empty = document.createElement("p");
            empty.className = "px-4 py-6 text-center text-sm text-slate-500";
            empty.textContent = "You are all caught up.";
            notifList.appendChild(empty);
            return;
        }
        notifState.items.forEach((item) => {
            const entry = document.createElement("button");
            entry.type = "button";
            entry.className = `block w-full border-b border-slate-100 px-4 py-3 text-left hover:bg-slate-50 ${item.read_at ? "" : "bg-sky-50"}`;
            entry.setAttribute("data-notif-id", item.id);
            entry.setAttribute("data-notif-link", item.link || "");
            const title = document.createElement("span");
            title.className = "block text-sm font-semibold text-slate-900";
            title.textContent = item.title;
            const body = document.createElement("span");
            body.className = "mt-0.5 block text-xs text-slate-600";
            body.textContent = item.body;
            const when = document.createElement("span");
            when.className = "mt-1 block text-[11px] text-slate-400";
            when.textContent = new Date(item.created_at).toLocaleString();
            entry.append(title, body, when);
            notifList.appendChild(entry);
        });
    };

    const loadNotifications = async () => {
        if (!backend || typeof backend.listNotifications !== "function" || !state.profile) return;
        try {
            notifState.items = await backend.listNotifications({ limit: 20 });
            renderNotifications();
        } catch (_) {
            // Alerts are best-effort; the dashboard keeps working without them.
        }
    };

    const startNotificationPolling = () => {
        void loadNotifications();
        window.clearInterval(notifState.timer);
        notifState.timer = window.setInterval(loadNotifications, 45000);
    };

    notifBell?.addEventListener("click", () => {
        const open = notifPanel.classList.toggle("hidden") === false;
        notifBell.setAttribute("aria-expanded", String(open));
        if (open) void loadNotifications();
    });
    document.addEventListener("click", (event) => {
        if (!notifPanel || notifPanel.classList.contains("hidden")) return;
        if (event.target instanceof Node && (notifPanel.contains(event.target) || notifBell.contains(event.target))) return;
        notifPanel.classList.add("hidden");
        notifBell.setAttribute("aria-expanded", "false");
    });
    window.addEventListener("focus", () => { void loadNotifications(); });
    document.getElementById("notif-mark-all")?.addEventListener("click", async () => {
        try {
            await backend.markNotificationsRead(null);
        } finally {
            void loadNotifications();
        }
    });
    notifList?.addEventListener("click", async (event) => {
        const entry = event.target instanceof Element ? event.target.closest("[data-notif-id]") : null;
        if (!entry) return;
        const link = entry.getAttribute("data-notif-link") || "";
        try {
            await backend.markNotificationsRead([entry.getAttribute("data-notif-id")]);
        } catch (_) {
            // Marking as read is cosmetic.
        }
        notifPanel.classList.add("hidden");
        void loadNotifications();
        if (link.startsWith("#/")) studioNavigate(link);
    });

    const operations = window.ShieldOperations.create({ backend, getProfile: () => state.profile, setStatus });
    const loadTeam = () => operations.loadTeam();

    const resourceForm = document.getElementById("resource-form");
    const resourceStatus = document.getElementById("resource-status");
    const resourceList = document.getElementById("resource-list");
    const resourceTypeLabels = { tool: "Tool", guide: "Guide", partner: "Partner" };
    let resourceRows = [];
    let resourceRequest = 0;
    let resourcesLoaded = false;
    let resourceSaving = false;
    let resourceDirty = false;
    const resourceEditor = document.getElementById("resource-editor");
    const resourceSearch = document.getElementById("resource-search");
    const resourceFilterType = document.getElementById("resource-filter-type");
    const resourceFilterVisibility = document.getElementById("resource-filter-visibility");

    const resourceLink = (value) => {
        const text = String(value || "").trim();
        if (!text || /[\\\u0000-\u0020]/.test(text)) return null;
        if (text.startsWith("/") && !text.startsWith("//")) return text;
        if (!/^https?:\/\//i.test(text)) return null;
        try {
            const url = new URL(text);
            return ["http:", "https:"].includes(url.protocol) ? url.href : null;
        } catch {
            return null;
        }
    };

    const renderResourcePreview = () => {
        const preview = document.getElementById("resource-preview");
        preview.replaceChildren();
        const type = document.createElement("span");
        type.className = "content-badge";
        type.textContent = resourceTypeLabels[document.getElementById("resource-type").value];
        const title = document.createElement("h3");
        title.textContent = document.getElementById("resource-title").value.trim() || "Resource title";
        const description = document.createElement("p");
        description.textContent = document.getElementById("resource-description").value.trim() || "Add a short description to help visitors choose the right resource.";
        const link = resourceLink(document.getElementById("resource-url").value);
        const target = document.createElement(link ? "a" : "span");
        target.textContent = link ? "Open resource" : "Enter a valid link to preview";
        if (link) {
            target.href = link;
            target.target = "_blank";
            target.rel = "noopener noreferrer";
        }
        const visibility = document.createElement("small");
        visibility.textContent = document.getElementById("resource-published").checked ? "Will be publicly listed after saving" : "Will remain hidden after saving";
        preview.append(type, title, description, target, visibility);
    };

    const closeResourceEditor = () => {
        resourceEditor.classList.add("hidden");
        document.getElementById("resource-new").focus();
    };

    const openResourceEditor = (editing = false) => {
        resourceDirty = false;
        document.getElementById("resource-editor-heading").textContent = editing ? "Edit resource" : "Add resource";
        resourceEditor.classList.remove("hidden");
        renderResourcePreview();
        resourceEditor.scrollIntoView({ behavior: "smooth", block: "start" });
        document.getElementById("resource-title").focus({ preventScroll: true });
    };

    const resetResourceForm = () => {
        resourceForm?.reset();
        document.getElementById("resource-id").value = "";
        document.getElementById("resource-icon").value = "link";
        document.getElementById("resource-order").value = "0";
        document.getElementById("resource-published").checked = true;
        document.getElementById("resource-submit").textContent = "Add resource";
        document.getElementById("resource-cancel").classList.add("hidden");
        document.getElementById("resource-editor-heading").textContent = "Add resource";
        resourceDirty = false;
        renderResourcePreview();
    };

    const renderResources = () => {
        if (!resourceList) return;
        resourceList.replaceChildren();
        const search = resourceSearch.value.trim().toLowerCase();
        const type = resourceFilterType.value;
        const visibility = resourceFilterVisibility.value;
        const filtered = resourceRows.filter((item) =>
            (!type || item.type === type)
            && (!visibility || Boolean(item.published) === (visibility === "published"))
            && (!search || [item.title, item.description, item.url].some((value) => String(value || "").toLowerCase().includes(search)))
        );
        document.getElementById("resource-results-label").textContent = `${filtered.length} of ${resourceRows.length} resources`;
        if (filtered.length === 0) {
            const empty = document.createElement("p");
            empty.className = "px-4 py-6 text-center text-sm text-slate-500";
            empty.textContent = resourceRows.length ? "No resources match your filters." : "No resources yet. Use Add resource to create your first entry.";
            resourceList.appendChild(empty);
            return;
        }
        filtered.forEach((item) => {
            const row = document.createElement("div");
            row.className = "content-record";
            const info = document.createElement("div");
            info.className = "min-w-0 flex-1";
            const badge = document.createElement("span");
            badge.className = "content-badge";
            badge.dataset.status = item.published ? "published" : "hidden";
            badge.textContent = item.published ? "Published" : "Hidden";
            const title = document.createElement("p");
            title.className = "content-record-title";
            title.textContent = item.title;
            const description = document.createElement("p");
            description.className = "content-record-excerpt";
            description.textContent = item.description || "No description added.";
            const meta = document.createElement("p");
            meta.className = "content-record-meta";
            meta.textContent = `${resourceTypeLabels[item.type] || item.type} \u00b7 order ${item.sort_order} \u00b7 ${item.url}`;
            info.append(badge, title, description, meta);
            const controls = document.createElement("div");
            controls.className = "content-record-actions";
            const href = resourceLink(item.url);
            if (href) {
                const link = document.createElement("a");
                link.className = "dashboard-button";
                link.href = href;
                link.target = "_blank";
                link.rel = "noopener noreferrer";
                link.textContent = "Open link";
                controls.appendChild(link);
            }
            [["Edit", "edit"], ["Delete", "delete"]].forEach(([label, action]) => {
                const button = document.createElement("button");
                button.type = "button";
                button.className = "rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50";
                button.textContent = label;
                button.setAttribute("data-resource-action", action);
                button.setAttribute("data-resource-id", item.id);
                controls.appendChild(button);
            });
            row.append(info, controls);
            resourceList.appendChild(row);
        });
    };

    const loadResources = async () => {
        if (!backend || !can("resources.view") || typeof backend.listResources !== "function") return;
        const request = ++resourceRequest;
        resourcesLoaded = false;
        resourceList.inert = true;
        resourceList.setAttribute("aria-busy", "true");
        document.getElementById("resource-refresh").disabled = true;
        document.getElementById("resource-results-label").textContent = "Loading shared resources...";
        try {
            const rows = await backend.listResources();
            if (request !== resourceRequest) return;
            resourceRows = rows;
            resourcesLoaded = true;
            const published = resourceRows.filter((row) => row.published).length;
            document.getElementById("resource-count-all").textContent = String(resourceRows.length);
            document.getElementById("resource-count-published").textContent = String(published);
            document.getElementById("resource-count-hidden").textContent = String(resourceRows.length - published);
            renderResources();
        } catch (error) {
            if (request !== resourceRequest) return;
            resourceRows = [];
            resourceList.textContent = "Resource records could not be loaded. Refresh to retry.";
            document.getElementById("resource-results-label").textContent = "Catalog unavailable";
            ["all", "published", "hidden"].forEach((key) => { document.getElementById(`resource-count-${key}`).textContent = "--"; });
            setStatus(resourceStatus, error.message || "Unable to load resources.", "error");
        } finally {
            if (request === resourceRequest) {
                resourceList.inert = false;
                resourceList.setAttribute("aria-busy", "false");
                document.getElementById("resource-refresh").disabled = false;
            }
        }
    };

    [resourceSearch, resourceFilterType, resourceFilterVisibility].forEach((input) => {
        input?.addEventListener(input === resourceSearch ? "input" : "change", () => { if (resourcesLoaded) renderResources(); });
    });
    document.getElementById("resource-clear-filters")?.addEventListener("click", () => {
        [resourceSearch, resourceFilterType, resourceFilterVisibility].forEach((input) => { input.value = ""; });
        if (resourcesLoaded) renderResources();
    });
    document.getElementById("resource-refresh")?.addEventListener("click", () => {
        resourceStatus.classList.add("hidden");
        void loadResources();
    });
    document.getElementById("resource-new")?.addEventListener("click", () => {
        if (resourceSaving) return;
        if (resourceDirty && !window.confirm("Discard the resource editor's unsaved changes?")) return;
        resetResourceForm();
        openResourceEditor();
    });
    document.getElementById("resource-editor-close")?.addEventListener("click", () => {
        if (resourceSaving) return;
        if (!resourceDirty || window.confirm("Close the resource editor and discard unsaved changes?")) {
            resetResourceForm();
            closeResourceEditor();
        }
    });
    ["input", "change"].forEach((type) => resourceForm?.addEventListener(type, () => {
        resourceDirty = true;
        renderResourcePreview();
    }));

    resourceForm?.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (resourceSaving) return;
        const url = document.getElementById("resource-url").value.trim();
        if (!resourceLink(url)) {
            setStatus(resourceStatus, "Enter a valid http:// or https:// link, or a site path beginning with a single /. Encode spaces as %20.", "error");
            return;
        }
        const icon = document.getElementById("resource-icon").value.trim().toLowerCase() || "link";
        if (!/^[a-z0-9-]+$/.test(icon)) {
            setStatus(resourceStatus, "Icon names use lowercase letters, numbers, and dashes (for example: calculator).", "error");
            return;
        }
        const submit = document.getElementById("resource-submit");
        submit.disabled = true;
        resourceSaving = true;
        resourceForm.inert = true;
        document.getElementById("resource-new").disabled = true;
        document.getElementById("resource-editor-close").disabled = true;
        try {
            await backend.saveResource({
                id: document.getElementById("resource-id").value || null,
                type: document.getElementById("resource-type").value,
                title: document.getElementById("resource-title").value,
                url,
                icon,
                description: document.getElementById("resource-description").value,
                sort_order: document.getElementById("resource-order").value,
                published: document.getElementById("resource-published").checked
            });
            resetResourceForm();
            closeResourceEditor();
            setStatus(resourceStatus, "Resource saved.", "ok");
            await loadResources();
        } catch (error) {
            setStatus(resourceStatus, error.message || "Unable to save the resource.", "error");
        } finally {
            submit.disabled = false;
            resourceSaving = false;
            resourceForm.inert = false;
            document.getElementById("resource-new").disabled = false;
            document.getElementById("resource-editor-close").disabled = false;
        }
    });

    document.getElementById("resource-cancel")?.addEventListener("click", () => {
        if (resourceSaving) return;
        if (!resourceDirty || window.confirm("Cancel editing and discard unsaved changes?")) {
            resetResourceForm();
            closeResourceEditor();
        }
    });

    resourceList?.addEventListener("click", async (event) => {
        if (resourceSaving) return;
        const button = event.target instanceof Element ? event.target.closest("[data-resource-action]") : null;
        if (!button) return;
        const item = resourceRows.find((row) => row.id === button.getAttribute("data-resource-id"));
        if (!item) return;
        if (button.getAttribute("data-resource-action") === "edit") {
            if (resourceDirty && !window.confirm("Replace the resource editor's unsaved changes?")) return;
            document.getElementById("resource-id").value = item.id;
            document.getElementById("resource-type").value = item.type;
            document.getElementById("resource-title").value = item.title;
            document.getElementById("resource-url").value = item.url;
            document.getElementById("resource-icon").value = item.icon;
            document.getElementById("resource-description").value = item.description;
            document.getElementById("resource-order").value = item.sort_order;
            document.getElementById("resource-published").checked = item.published;
            document.getElementById("resource-submit").textContent = "Save changes";
            document.getElementById("resource-cancel").classList.remove("hidden");
            openResourceEditor(true);
            return;
        }
        if (!window.confirm(`Delete "${item.title}"?`)) return;
        button.disabled = true;
        try {
            await backend.deleteResource(item.id);
            if (document.getElementById("resource-id").value === item.id) {
                resetResourceForm();
                closeResourceEditor();
            }
            setStatus(resourceStatus, "Resource deleted.", "ok");
            await loadResources();
        } catch (error) {
            setStatus(resourceStatus, error.message || "Unable to delete the resource.", "error");
        } finally {
            button.disabled = false;
        }
    });

    const passwordForm = document.getElementById("admin-password-form");
    const passwordStatus = document.getElementById("admin-password-status");
    passwordForm?.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (passwordForm.inert) return;
        const password = document.getElementById("admin-new-password").value;
        if (password !== document.getElementById("admin-confirm-password").value) {
            setStatus(passwordStatus, "The two passwords do not match.", "error");
            return;
        }
        if (password.length < 8) {
            setStatus(passwordStatus, "Use at least 8 characters.", "error");
            return;
        }
        try {
            passwordForm.inert = true;
            await backend.setPassword(password);
            passwordForm.reset();
            passwordStatus.classList.add("hidden");
            await ensureAuthState();
        } catch (error) {
            setStatus(passwordStatus, error.message || "Unable to save the password.", "error");
        } finally {
            passwordForm.inert = false;
        }
    });

    document.getElementById("admin-forgot-password")?.addEventListener("click", async () => {
        const email = (loginForm?.email.value || "").trim();
        if (!email) {
            setStatus(loginStatus, "Enter your email above first, then ask for the reset link.", "error");
            return;
        }
        try {
            document.getElementById("admin-forgot-password").disabled = true;
            await backend.sendPasswordReset(email);
            setStatus(loginStatus, "If this email has active access, a reset email will be requested. Check spam; contact the owner if it does not arrive.", "ok");
        } catch (error) {
            setStatus(loginStatus, error.message || "Unable to send the reset link.", "error");
        } finally {
            document.getElementById("admin-forgot-password").disabled = false;
        }
    });

    const hydrateFromBackend = async () => {
        if (!backend || !siteApi) {
            return;
        }

        const content = await backend.getSiteContent();
        if (content) {
            state.content = siteApi.saveSiteContent(content);
        }

        if (can("articles.view") && typeof backend.listArticles === "function") {
            await loadArticleLibrary();
        }

        hydrateCompanyForm();
        renderAgents();
        if (can("integrations.view")) await hydrateIntegrationForm();
        if (can("legal.view")) await hydrateLegalDocumentsFromBackend();
        if (can("leads.view")) await loadLeads();
        clearStudioForm();
    };

    const setAccountNotice = (message) => {
        const notice = document.getElementById("account-access-notice");
        notice.textContent = message;
        notice.classList.toggle("hidden", !message);
    };
    let accessRefreshPending = false;
    let accessRefreshTimer;
    const refreshAccountAccess = async () => {
        if (!state.profile || accessRefreshPending) return;
        accessRefreshPending = true;
        try {
            const profile = await backend.getMyProfile();
            if (!profile?.active) {
                studioAutosave?.stop();
                await backend.signOut();
                state.profile = null;
                window.ShieldCurrentProfile = null;
                setView("login");
                setStatus(loginStatus, "Your dashboard access has been suspended. Contact the owner.", "error");
                return;
            }
            const grants = value => JSON.stringify([value.id, value.is_owner, [...(value.permissions || [])].sort()]);
            if (grants(profile) !== grants(state.profile)) {
                studioAutosave?.stop();
                window.location.reload();
            }
        } catch (error) {
            setAccountNotice(`Account access could not be refreshed: ${error.message}. Retry by refreshing this page.`);
        } finally { accessRefreshPending = false; }
    };
    window.addEventListener("focus", refreshAccountAccess);
    const crmSignInNotices = {
        "no-access": "Your CRM email has no active website admin access. Sign in here or ask the owner for access.",
        expired: "The CRM sign-in expired. Open Website admin from the CRM again or sign in here.",
        busy: "Too many CRM sign-ins. Wait a few minutes or sign in here.",
        unavailable: "CRM sign-in is unavailable right now. Sign in here."
    };
    const takeCrmSignInNotice = () => {
        const params = new URLSearchParams(window.location.search);
        const notice = crmSignInNotices[params.get("sso")] || "";
        if (params.has("sso")) {
            params.delete("sso");
            window.history.replaceState(null, "", `${window.location.pathname}${params.toString() ? `?${params}` : ""}${window.location.hash}`);
        }
        return notice;
    };
    const ensureAuthState = async () => {
        const crmNotice = takeCrmSignInNotice();
        if (!backend || !backend.isConfigured) {
            setView("missing");
            return;
        }

        try {
            await backend.initializeAccountAuth();
        } catch (error) {
            setView("login");
            setStatus(loginStatus, error.message, "error");
            return;
        }
        const user = await backend.getSessionUser();
        if (!user) {
            setView("login");
            if (crmNotice) setStatus(loginStatus, crmNotice, "error");
            return;
        }
        if (backend.getPendingAuthType()) {
            setView("password");
            document.querySelector("#admin-password-panel h2").textContent = backend.getPendingAuthType() === "invite" ? "Create your password" : "Set a new password";
            return;
        }

        let profile = null;
        try {
            profile = await backend.getMyProfile();
        } catch (error) {
            await backend.signOut();
            setView("login");
            setStatus(loginStatus, error.message || "Team access is not set up yet. Ask the owner to apply the account-access migration.", "error");
            return;
        }
        if (!profile || !profile.active) {
            await backend.signOut();
            setView("login");
            setStatus(loginStatus, "This account does not have dashboard access. Ask an admin to invite you.", "error");
            return;
        }
        state.profile = profile;
        window.ShieldCurrentProfile = profile;
        document.body.dataset.role = profile.role;
        setView("shell");
        accessUI.apply();
        window.clearInterval(accessRefreshTimer);
        accessRefreshTimer = window.setInterval(refreshAccountAccess, 45000);
        try { await backend.recordDashboardVisit(); }
        catch (error) { setAccountNotice(`Your sign-in worked, but dashboard activity could not be recorded: ${error.message}`); }
        startNotificationPolling();

        const firstPanel = adminPanelButtons.find((button) => window.ShieldAccess.canPanel(profile, button.dataset.adminPanelTarget))?.dataset.adminPanelTarget;
        setActiveAdminPanel(firstPanel || "access-empty");
        if (can("analytics.view")) void window.ShieldDashboard.refresh();
        await hydrateFromBackend();
        if (firstPanel === "article-studio") {
            if (parseStudioRoute()) await applyStudioRoute();
            else studioNavigate("#/articles/drafts");
        }
        if (firstPanel === "website-editor") initializeWebsiteEditor();
        if (!can("agency.view") && can("legal.view")) document.querySelector('[data-agency-section-target="legal"]').click();
        accessUI.apply();
    };

    if (adminPanelButtons.length > 0) {
        adminPanelButtons.forEach((button) => {
            button.addEventListener("click", async () => {
                if (studioSaving || websiteSaving) return;
                const next = button.getAttribute("data-admin-panel-target") || "overview";
                if (!window.ShieldAccess.canPanel(state.profile, next)) return;
                if (next === "article-studio") {
                    studioNavigate(`#/articles/${studioSegmentByTab[state.articleTab] || "drafts"}`);
                    return;
                }
                if (studioAutosave?.pending && !(await studioAutosave.flush()) && !window.confirm("Cloud saving failed. Leave the editor with a browser recovery copy?")) return;
                studioAutosave?.stop();
                studioAutosave = null;
                studioDirty = false;
                if (window.location.hash.startsWith("#/articles")) window.history.replaceState(null, "", window.location.pathname + window.location.search);
                setActiveAdminPanel(next);
                if (next === "leads-pipeline") await loadLeads();
                if (next === "team") {
                    void loadTeam();
                }
                if (next === "resources") {
                    void loadResources();
                }
                if (next === "website-editor") {
                    openWebsiteEditorPage(button.dataset.websitePage);
                }
            });
        });
        setActiveAdminPanel("overview");
    }


    if (loginForm) {
        loginForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            try {
                await backend.signIn(loginForm.email.value.trim(), loginForm.password.value);
                loginForm.reset();
                await ensureAuthState();
            } catch (error) {
                setStatus(loginStatus, error.message || "Login failed.", "error");
            }
        });
    }

    if (logoutButton) {
        logoutButton.addEventListener("click", async (event) => {
            if (event) {
                event.preventDefault();
            }
            try {
                if (studioAutosave?.pending && !(await studioAutosave.flush()) && !window.confirm("Cloud saving failed. Sign out anyway? Browser recovery is available only in this browser under this account.")) return;
                studioAutosave?.stop();
                await backend.signOut();
                window.location.assign("/");
            } catch (error) {
                setStatus(studioStatus, error.message || "Unable to sign out.", "error");
            }
        });
    }

    if (analyticsResetButton) {
        analyticsResetButton.addEventListener("click", () => {
            if (!window.confirm("Reset local analytics for this browser?")) {
                return;
            }

            siteApi.resetAnalytics();
        });
    }

    if (companyForm) {
        companyForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            if (companySaving) return;
            companySaving = true;
            companyForm.inert = true;
            syncCompanyDraftState();
            try {
                const company = {
                    officePhone: companyForm.officePhone.value.trim(),
                    officePhoneLink: normalizePhoneLink(companyForm.officePhone.value),
                    supportEmail: companyForm.supportEmail.value.trim(),
                    azLicense: companyForm.azLicense.value.trim(),
                    mailingAddress: companyForm.mailingAddress.value.trim(),
                    linkedinUrl: companyForm.linkedinUrl.value.trim() || "#",
                    facebookUrl: companyForm.facebookUrl.value.trim() || "#",
                    instagramUrl: companyForm.instagramUrl.value.trim() || "#",
                    threadsUrl: companyForm.threadsUrl.value.trim() || "#",
                    googleBusinessUrl: companyForm.googleBusinessUrl.value.trim() || "#",
                    twitterUrl: companyForm.twitterUrl.value.trim() || "#"
                };
                if (!company.azLicense || !company.mailingAddress) {
                    throw new Error("Enter the agency license and mailing address before publishing.");
                }
                for (const [key, value] of Object.entries(company)) {
                    if (!key.endsWith("Url") || value === "#") continue;
                    const url = new URL(value);
                    if (!["http:", "https:"].includes(url.protocol)) throw new Error("Social and business links must use http:// or https://.");
                }
                await persistSiteContent((current) => ({ ...current, company: { ...current.company, ...company } }));
                hydrateCompanyForm();
                setStatus(companyStatus, "Company settings published site-wide. Other visitors receive them on their next page load.", "ok");
            } catch (error) {
                setStatus(companyStatus, error.message || "Unable to save company settings.", "error");
            } finally {
                companySaving = false;
                companyForm.inert = false;
                syncCompanyDraftState();
            }
        });
    }

    if (legalDocumentForm) {
        let selectedLegalSlug = legalDocumentForm.elements.slug.value;
        legalDocumentForm.addEventListener("change", (event) => {
            if (event.target === legalDocumentForm.elements.slug) {
                if (legalSaving || window.ShieldLegalEditor?.isBusy() || (legalDirty && !window.confirm("Discard unpublished changes to this legal document?"))) {
                    legalDocumentForm.elements.slug.value = selectedLegalSlug;
                    return;
                }
                selectedLegalSlug = legalDocumentForm.elements.slug.value;
                hydrateLegalDocumentForm();
                legalDocumentStatus.classList.add("hidden");
            }
        });

        window.ShieldLegalEditor.initialize({
            form: legalDocumentForm, backend, setStatus, status: legalDocumentStatus,
            onDirty: () => {
                legalDirty = true;
                document.getElementById("legal-draft-state").textContent = "Unpublished legal document changes.";
            },
            onPublished: (policy) => {
                if (policy) upsertLegalDocumentState(policy);
                hydrateLegalDocumentForm();
            }
        });

        hydrateLegalDocumentForm();
    }

    if (studioForm && studioEditor) {
        studioForm.addEventListener("submit", (event) => event.preventDefault());
        document.execCommand("defaultParagraphSeparator", false, "p");
        normalizeStudioEditor();
        resetStudioHistory();
        studioEditor.addEventListener("input", queueStudioHistory);
        studioEditor.addEventListener("beforeinput", (event) => {
            if (event.inputType === "historyUndo" || event.inputType === "historyRedo") {
                event.preventDefault();
                moveStudioHistory(event.inputType === "historyUndo" ? -1 : 1);
            } else {
                recordStudioHistory();
            }
        });
        studioForm.addEventListener("keydown", (event) => {
            if (!(event.ctrlKey || event.metaKey) || event.altKey || event.isComposing) return;
            if (!(event.target instanceof Element) || !event.target.closest("#studio-editor-content, #studio-toolbar")) return;
            const key = event.key.toLowerCase();
            if (key !== "z" && key !== "y") return;
            event.preventDefault();
            moveStudioHistory(key === "y" || event.shiftKey ? 1 : -1);
        });
        [studioTitle, studioEditor].forEach((field) => {
            field?.addEventListener("input", () => {
                if (field === studioTitle) {
                    syncStudioSlug();
                } else {
                    if (!studioEditor.querySelector(":scope > *") && studioEditor.textContent) document.execCommand("formatBlock", false, "p");
                    normalizeStudioEditor();
                }
                if (!studioValidationShown) return;
                const titleOk = Boolean(studioTitle.value.trim() && studioSlug.value);
                const contentOk = studioHasContent();
                setStudioFieldInvalid(studioTitle, !titleOk);
                setStudioFieldInvalid(studioEditor, !contentOk);
                if (titleOk && contentOk) studioStatus?.classList.add("hidden");
            });
        });
        studioRelatedService?.addEventListener("change", () => {
            syncStudioCategory();
        });
        syncStudioCategory();
        let articleSearchTimer = null;
        studioArticleLibrary?.addEventListener("click", async (event) => {
            const button = event.target instanceof Element ? event.target.closest("[data-studio-action]") : null;
            if (!button || !backend) return;
            const id = button.getAttribute("data-article-id");
            const title = button.getAttribute("data-article-title") || "this article";
            const action = button.getAttribute("data-studio-action");
            if (action === "assign-draft" || action === "assign-article") {
                void openAssignDialog({ kind: action === "assign-draft" ? "draft" : "article", id, title });
                return;
            }
            const prompts = {
                unpublish: "Unpublish this article? It goes offline and moves to Archived.",
                "delete-draft": "Delete this draft permanently? This cannot be undone.",
                "delete-article": "Delete this article permanently? This cannot be undone.",
                restore: "Republish this archived article? It will become publicly visible. Use Edit draft instead to review it privately.",
                withdraw: "Withdraw this submission so you can keep editing it?"
            };
            if (prompts[action] && !window.confirm(prompts[action])) return;
            button.disabled = true;
            try {
                if (action === "revise") {
                    const result = await backend.reviseArticle(id);
                    studioNavigate(`#/articles/${result.draft_id}/edit`);
                    return;
                }
                if (action === "delete-draft") await backend.deleteDraft(id);
                else if (action === "delete-article") await backend.deleteArticle(id);
                else if (action === "withdraw") await backend.withdrawDraft(id);
                else if (action === "unpublish") await backend.setArticleStatus(id, "archived");
                else if (action === "restore") await backend.setArticleStatus(id, "published");
                await loadArticleLibrary();
            } catch (error) {
                button.disabled = false;
                if (studioLibraryStatus) studioLibraryStatus.textContent = error.message || "That action could not be completed.";
            }
        });
        studioNewArticleButton?.addEventListener("click", () => studioNavigate("#/articles/new"));
        document.querySelectorAll("[data-studio-tab]").forEach((button) => {
            button.addEventListener("click", () => studioNavigate(`#/articles/${studioSegmentByTab[button.getAttribute("data-studio-tab")]}`));
        });
        document.getElementById("studio-list-tabs")?.addEventListener("keydown", (event) => {
            if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
            const buttons = Array.from(document.querySelectorAll("[data-studio-tab]"));
            const index = buttons.indexOf(document.activeElement);
            if (index < 0) return;
            event.preventDefault();
            const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : (index + (event.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length;
            buttons[next].focus();
            buttons[next].click();
        });
        document.querySelectorAll("[data-studio-editor-tab]").forEach((button) => {
            button.addEventListener("click", () => setStudioEditorTab(button.getAttribute("data-studio-editor-tab")));
        });
        document.getElementById("studio-back")?.addEventListener("click", () => {
            studioNavigate(`#/articles/${state.article?.workflow_status === "in_review" ? "review" : "drafts"}`);
        });
        document.getElementById("studio-request-changes")?.addEventListener("click", async () => {
            const noteField = document.getElementById("studio-review-note");
            const note = (noteField?.value || "").trim();
            if (!state.article?.id || !backend) return;
            if (studioDirty) {
                setStatus(studioStatus, "Save your edits first (Save Draft), then request changes.", "error");
                return;
            }
            if (!note) {
                setStatus(studioStatus, "Write a note telling the writer what to change.", "error");
                noteField?.focus();
                return;
            }
            const button = document.getElementById("studio-request-changes");
            button.disabled = true;
            try {
                await backend.requestChanges(state.article.id, note);
                state.flash = "Sent back to the writer. They have been notified.";
                studioNavigate("#/articles/review");
            } catch (error) {
                setStatus(studioStatus, error.message || "Unable to send the article back.", "error");
            } finally {
                button.disabled = false;
            }
        });
        window.addEventListener("hashchange", () => { void applyStudioRoute(); });
        const studioGuide = document.getElementById("studio-guide");
        const guideOpeners = Array.from(document.querySelectorAll("[data-studio-guide-open]"));
        const setStudioGuide = (open, opener) => {
            if (!studioGuide) return;
            studioGuide.classList.toggle("hidden", !open);
            guideOpeners.forEach((button) => button.setAttribute("aria-expanded", String(open)));
            if (open) {
                studioGuide.dataset.opener = guideOpeners.indexOf(opener);
                studioGuide.focus();
            } else {
                guideOpeners[Number(studioGuide.dataset.opener)]?.focus();
            }
        };
        guideOpeners.forEach((button) => button.addEventListener("click", () => setStudioGuide(studioGuide?.classList.contains("hidden"), button)));
        studioGuide?.querySelector("[data-studio-guide-close]")?.addEventListener("click", () => setStudioGuide(false));
        studioGuide?.addEventListener("keydown", (event) => { if (event.key === "Escape") setStudioGuide(false); });
        // Admin uses hash routing, so scroll within the panel instead of changing the URL hash.
        studioGuide?.querySelectorAll(".studio-guide-toc a").forEach((link) => link.addEventListener("click", (event) => {
            event.preventDefault();
            studioGuide.querySelector(link.getAttribute("href"))?.scrollIntoView({ behavior: "smooth", block: "start" });
        }));
        window.addEventListener("resize", syncStudioBarHeight);
        window.addEventListener("beforeunload", (event) => {
            if (studioDirty && studioEditorIsOpen() && !studioAutosave?.localSaved) {
                event.preventDefault();
                event.returnValue = "";
            }
        });
        ["input", "change"].forEach((type) => studioForm.addEventListener(type, markStudioChanged));
        window.addEventListener("online", () => { if (studioAutosave?.pending) void studioAutosave.flush(); });
        document.addEventListener("visibilitychange", () => {
            if (document.visibilityState === "hidden" && studioAutosave?.pending) void studioAutosave.flush();
        });
        studioLibrarySearch?.addEventListener("input", () => {
            window.clearTimeout(articleSearchTimer);
            ++articleLibraryRequest;
            studioArticleLibrary.inert = true;
            studioLibraryPrevious.disabled = true;
            studioLibraryNext.disabled = true;
            articleSearchTimer = window.setTimeout(() => {
                state.articleSearch = studioLibrarySearch.value.trim();
                state.articlePage = 1;
                loadArticleLibrary();
            }, 250);
        });
        document.getElementById("studio-library-refresh")?.addEventListener("click", () => {
            window.clearTimeout(articleSearchTimer);
            state.articleSearch = studioLibrarySearch.value.trim();
            state.articlePage = 1;
            void loadArticleLibrary();
        });
        studioLibraryPrevious?.addEventListener("click", () => {
            if (state.articlePage <= 1) return;
            state.articlePage -= 1;
            loadArticleLibrary();
        });
        studioLibraryNext?.addEventListener("click", () => {
            const totalPages = Math.max(1, Math.ceil(state.articleTotal / state.articlePageSize));
            if (state.articlePage >= totalPages) return;
            state.articlePage += 1;
            loadArticleLibrary();
        });
        const studioToolbar = document.getElementById("studio-toolbar");
        const refreshStudioToolbar = () => {
            const selection = window.getSelection();
            if (!selection || !selection.rangeCount || !studioEditor.contains(selection.anchorNode) || !studioEditor.contains(selection.focusNode)) return;
            studioSavedRange = selection.getRangeAt(0).cloneRange();
            if (studioHistory[studioHistoryIndex]?.html === studioEditor.innerHTML) {
                studioHistory[studioHistoryIndex].selection = captureStudioSelection();
            }
            const block = String(document.queryCommandValue("formatBlock") || "").toLowerCase().replace(/[<>]/g, "");
            studioToolbar?.querySelectorAll(".studio-tool[data-cmd]").forEach((button) => {
                const { cmd, val } = button.dataset;
                let active = false;
                if (cmd === "formatBlock") active = block === String(val).toLowerCase();
                else if (["bold", "italic", "underline", "strikeThrough", "justifyLeft", "justifyCenter", "justifyRight", "insertUnorderedList", "insertOrderedList"].includes(cmd)) active = document.queryCommandState(cmd);
                button.classList.toggle("is-active", active);
                button.setAttribute("aria-pressed", String(active));
            });
        };
        document.addEventListener("selectionchange", refreshStudioToolbar);
        // Keeps the editor selection when a toolbar button is pressed.
        studioToolbar?.addEventListener("mousedown", (event) => {
            if (event.target instanceof Element && event.target.closest("button")) event.preventDefault();
        });
        studioToolbar?.addEventListener("click", (event) => {
            const button = event.target instanceof Element ? event.target.closest("button") : null;
            if (button && !["undo", "redo"].includes(button.dataset.cmd)) recordStudioHistory();
        }, true);
        document.querySelectorAll(".studio-tool[data-cmd]").forEach((button) => {
            button.addEventListener("click", () => {
                if (button.dataset.cmd === "undo" || button.dataset.cmd === "redo") {
                    moveStudioHistory(button.dataset.cmd === "undo" ? -1 : 1);
                    refreshStudioToolbar();
                    return;
                }
                restoreStudioRange();
                const selection = window.getSelection();
                const closestBlock = (node) => (node && (node.nodeType === 1 ? node : node.parentElement))?.closest("p, li, h2, h3, blockquote");
                // Chrome resets the caret to the start of a freshly made list item; remember where it was in the text.
                let caretOffset = null;
                if (selection.rangeCount && selection.isCollapsed && closestBlock(selection.anchorNode)) {
                    const measure = document.createRange();
                    measure.selectNodeContents(closestBlock(selection.anchorNode));
                    measure.setEnd(selection.anchorNode, selection.anchorOffset);
                    caretOffset = measure.toString().length;
                }
                document.execCommand(button.dataset.cmd, false, button.dataset.val || null);
                const wrapped = Array.from(studioEditor.querySelectorAll("p > ul, p > ol")).filter((list) => list.parentElement.childNodes.length === 1);
                wrapped.forEach((list) => list.parentElement.replaceWith(list));
                const landed = caretOffset !== null && selection.rangeCount ? closestBlock(selection.anchorNode) : null;
                if (landed && /^(insertUnorderedList|insertOrderedList)$/.test(button.dataset.cmd)) {
                    const walker = document.createTreeWalker(landed, NodeFilter.SHOW_TEXT);
                    let remaining = caretOffset;
                    let textNode = walker.nextNode();
                    while (textNode && remaining > textNode.length) {
                        remaining -= textNode.length;
                        textNode = walker.nextNode();
                    }
                    if (textNode) {
                        const range = document.createRange();
                        range.setStart(textNode, remaining);
                        range.collapse(true);
                        selection.removeAllRanges();
                        selection.addRange(range);
                    }
                }
                normalizeStudioEditor();
                studioEditor.dispatchEvent(new Event("input", { bubbles: true }));
                refreshStudioToolbar();
            });
        });
        document.getElementById("btn-clear-format")?.addEventListener("click", () => {
            restoreStudioRange();
            document.execCommand("removeFormat");
            document.execCommand("formatBlock", false, "p");
            studioEditor.dispatchEvent(new Event("input", { bubbles: true }));
            refreshStudioToolbar();
        });
        const applyStudioColor = (command, value) => {
            restoreStudioRange();
            const selection = window.getSelection();
            if (!selection.rangeCount || selection.isCollapsed || !studioEditor.contains(selection.getRangeAt(0).commonAncestorContainer)) {
                setStatus(studioStatus, "Select the text you want to format first.", "error");
                return;
            }
            const useCss = document.queryCommandState("styleWithCSS");
            let applied;
            try {
                document.execCommand("styleWithCSS", false, true);
                applied = document.execCommand(command, false, value);
            } finally {
                document.execCommand("styleWithCSS", false, useCss);
            }
            if (!applied) {
                setStatus(studioStatus, "The browser could not apply this formatting. Select the text and try again.", "error");
                return;
            }
            studioEditor.dispatchEvent(new Event("input", { bubbles: true }));
            studioStatus?.classList.add("hidden");
            refreshStudioToolbar();
        };
        document.getElementById("btn-text-color")?.addEventListener("click", () => applyStudioColor("foreColor", document.getElementById("studio-text-color").value));
        document.getElementById("btn-highlight")?.addEventListener("click", () => applyStudioColor("hiliteColor", document.getElementById("studio-highlight-color").value));
        document.getElementById("btn-remove-highlight")?.addEventListener("click", () => applyStudioColor("hiliteColor", "transparent"));
        document.getElementById("btn-link")?.addEventListener("click", () => {
            restoreStudioRange();
            const selection = window.getSelection();
            if (!selection.rangeCount || selection.isCollapsed) {
                setStatus(studioStatus, "Select the text you want to link first.", "error");
                return;
            }
            const linkRange = selection.getRangeAt(0).cloneRange();
            const address = window.prompt("Paste the link address (e.g. https://roc.az.gov/... or /get-a-quote/)", "");
            if (!address) return;
            const href = normalizeStudioLink(address);
            if (!href) {
                setStatus(studioStatus, "That link address isn't valid. Paste a full web address, a site page like /services/, or an email/phone link.", "error");
                return;
            }
            studioEditor.focus();
            selection.removeAllRanges();
            selection.addRange(linkRange);
            document.execCommand("createLink", false, href);
            markStudioChanged();
            studioStatus?.classList.add("hidden");
        });
        studioToolbar?.querySelectorAll("[data-table-action]").forEach((button) => button.addEventListener("click", () => {
            restoreStudioRange();
            const selection = window.getSelection();
            const node = selection?.anchorNode;
            const cell = node && (node.nodeType === 1 ? node : node.parentElement)?.closest("th, td");
            if (!cell || !studioEditor.contains(cell) || !cell.contains(selection.focusNode)) {
                setStatus(studioStatus, "Place the cursor inside a single table cell first.", "error");
                return;
            }
            const table = cell.closest("table");
            const action = button.dataset.tableAction;
            const rows = Array.from(table.rows);
            if (action !== "table-delete" && (table.querySelector("table") || rows.some((row) =>
                row.cells.length !== rows[0].cells.length || Array.from(row.cells).some((item) => item.colSpan !== 1 || item.rowSpan !== 1)))) {
                setStatus(studioStatus, "This table has merged cells, nested tables, or uneven rows. Use a regular table with the same number of cells in each row to add or delete rows and columns.", "error");
                return;
            }
            const copy = table.cloneNode(true);
            let rowIndex = cell.parentElement.rowIndex;
            let columnIndex = cell.cellIndex;
            const row = copy.rows[rowIndex];
            const makeCell = (tagName) => {
                const fresh = document.createElement(tagName);
                fresh.innerHTML = "<br>";
                return fresh;
            };
            const removeTable = action === "table-delete" || (action === "row-delete" && rows.length === 1)
                || (action === "column-delete" && row.cells.length === 1);
            if (!removeTable) {
                if (action === "row-before" || action === "row-after") {
                    const fresh = document.createElement("tr");
                    const belowHeader = action === "row-after" && row.parentElement.tagName === "THEAD";
                    Array.from(row.cells).forEach((item) => fresh.appendChild(makeCell(belowHeader ? "td" : item.tagName)));
                    if (belowHeader) {
                        const body = copy.tBodies[0] || copy.appendChild(document.createElement("tbody"));
                        body.prepend(fresh);
                    } else if (action === "row-before") row.before(fresh);
                    else row.after(fresh);
                    rowIndex = fresh.rowIndex;
                } else if (action === "row-delete") {
                    row.remove();
                    rowIndex = Math.min(rowIndex, copy.rows.length - 1);
                    copy.querySelectorAll("thead, tbody, tfoot").forEach((section) => { if (!section.rows.length) section.remove(); });
                } else {
                    Array.from(copy.rows).forEach((item) => {
                        const current = item.cells[columnIndex];
                        if (action === "column-delete") current.remove();
                        else if (action === "column-before") current.before(makeCell(current.tagName));
                        else current.after(makeCell(current.tagName));
                    });
                    if (action === "column-after") columnIndex += 1;
                    columnIndex = Math.min(columnIndex, copy.rows[rowIndex].cells.length - 1);
                }
            }
            const container = table.parentElement.classList.contains("studio-table-wrap") ? table.parentElement : table;
            const tableIndex = Array.from(studioEditor.querySelectorAll("table")).indexOf(table);
            let html = "<p><br></p>";
            if (!removeTable && container !== table) {
                const wrapper = container.cloneNode(false);
                wrapper.appendChild(copy);
                html = wrapper.outerHTML;
            } else if (!removeTable) {
                html = copy.outerHTML;
            }
            // Replace the entire table so resizing remains one editor action.
            const range = document.createRange();
            range.selectNode(container);
            selection.removeAllRanges();
            selection.addRange(range);
            if (!document.execCommand("insertHTML", false, html)) {
                setStatus(studioStatus, "The browser could not update this table. Please try again.", "error");
                return;
            }
            normalizeStudioEditor();
            if (!removeTable) {
                const updated = studioEditor.querySelectorAll("table")[tableIndex];
                selectStudioContents(updated.rows[rowIndex].cells[columnIndex]);
            } else {
                studioEditor.focus();
            }
            studioEditor.dispatchEvent(new Event("input", { bubbles: true }));
            studioStatus?.classList.add("hidden");
            refreshStudioToolbar();
        }));
        document.getElementById("btn-remove-block")?.addEventListener("click", () => {
            restoreStudioRange();
            const node = getStudioTopLevelNode();
            if (!node || !(node instanceof Element) || /^(P|H2|H3)$/.test(node.tagName)) {
                setStatus(studioStatus, "Place the cursor inside a block (callout, table, list, image) to remove it.", "error");
                return;
            }
            node.remove();
            normalizeStudioEditor();
            studioEditor.dispatchEvent(new Event("input", { bubbles: true }));
        });
        document.getElementById("btn-insert-callout")?.addEventListener("click", () => insertStudioBlock("<blockquote class=\"studio-callout\"><strong>Advisor Insight</strong><p>Enter an important coverage consideration here.</p></blockquote>", "p"));
        document.getElementById("btn-block-takeaways")?.addEventListener("click", () => insertStudioBlock("<section class=\"studio-takeaways\"><h3>Key Takeaways</h3><ul><li>Enter a practical takeaway.</li><li>Enter a second policy consideration.</li></ul></section>", "li"));
        document.getElementById("btn-block-faq")?.addEventListener("click", () => insertStudioBlock("<section class=\"studio-faq\"><h3>Enter a reader question</h3><p>Enter a clear, accurate answer.</p></section>", "h3"));
        document.getElementById("btn-block-table")?.addEventListener("click", () => insertStudioBlock("<div class=\"studio-table-wrap\"><table><thead><tr><th>Coverage</th><th>What It Addresses</th><th>Important Consideration</th></tr></thead><tbody><tr><td>Enter coverage</td><td>Enter the practical protection</td><td>Enter the relevant limitation or option</td></tr></tbody></table></div>", "th"));
        document.getElementById("btn-block-stat")?.addEventListener("click", () => insertStudioBlock("<aside class=\"studio-stat\"><strong>Key Stat</strong><span>Enter a verified statistic</span><small>Add the source in the article references.</small></aside>", "span"));
        document.getElementById("btn-block-cta")?.addEventListener("click", () => insertStudioBlock("<aside class=\"studio-cta\"><h3>Review Your Coverage</h3><p>Talk with Shield Assurance about your Arizona insurance needs.</p><p><a href=\"/get-a-quote/\">Get a quote</a></p></aside>", "h3"));
        document.getElementById("btn-insert-inline-img")?.addEventListener("click", () => {
            const input = document.createElement("input");
            input.type = "file";
            input.accept = "image/*";
            input.addEventListener("change", () => {
                const file = input.files?.[0];
                if (!file) return;
                compressStudioImage(file, 1200).then((dataUrl) => {
                    const alt = (window.prompt("Describe this image for visitors who can't see it (alt text):", "") || "").trim();
                    restoreStudioRange();
                    insertStudioBlock(`<figure class="studio-inline-figure"><img src="${dataUrl}" alt="${escapeHtml(alt || "Article image")}"><figcaption>Add image caption...</figcaption></figure>`, "figcaption");
                }).catch((error) => setStatus(studioStatus, error.message, "error"));
            });
            input.click();
        });
        studioEditor.addEventListener("paste", (event) => {
            event.preventDefault();
            const text = (event.clipboardData || window.clipboardData).getData("text/plain");
            const html = text.split(/\r?\n{2,}/).filter((part) => part.trim()).map((part) => `<p>${escapeHtml(part.trim()).replace(/\r?\n/g, "<br>")}</p>`).join("");
            if (html) document.execCommand("insertHTML", false, html);
        });
        studioEditor.addEventListener("click", (event) => {
            if (event.target !== studioEditor) return;
            normalizeStudioEditor();
            const selection = window.getSelection();
            if (selection.rangeCount && studioEditor.contains(selection.getRangeAt(0).commonAncestorContainer)) return;
            const last = studioEditor.lastElementChild;
            selectStudioContents(last);
            window.getSelection().collapseToEnd();
        });
        studioCoverDropzone?.addEventListener("click", () => studioCoverInput?.click());
        studioCoverDropzone?.addEventListener("dragover", (event) => { event.preventDefault(); studioCoverDropzone.classList.add("border-shieldBlue"); });
        studioCoverDropzone?.addEventListener("drop", (event) => { event.preventDefault(); studioCoverDropzone.classList.remove("border-shieldBlue"); readStudioImage(event.dataTransfer.files[0]); });
        studioCoverInput?.addEventListener("change", () => readStudioImage(studioCoverInput.files?.[0]));
        document.getElementById("btn-remove-cover")?.addEventListener("click", () => { studioCoverImage.src = ""; studioCoverImage.dataset.value = ""; studioCoverPreview.classList.add("hidden"); markStudioChanged(); });
        document.getElementById("btn-save-draft")?.addEventListener("click", () => saveStudioArticle("draft"));
        document.getElementById("btn-publish-article")?.addEventListener("click", () => saveStudioArticle("final"));
        hydrateStudio();
    }

    if (headshotDropzone && headshotInput) {
        headshotDropzone.addEventListener("click", () => {
            headshotInput.click();
        });

        headshotDropzone.addEventListener("dragover", (event) => {
            event.preventDefault();
            headshotDropzone.classList.add("border-shieldBlue", "bg-sky-50");
        });

        headshotDropzone.addEventListener("dragleave", () => {
            headshotDropzone.classList.remove("border-shieldBlue", "bg-sky-50");
        });

        headshotDropzone.addEventListener("drop", async (event) => {
            event.preventDefault();
            headshotDropzone.classList.remove("border-shieldBlue", "bg-sky-50");
            const file = event.dataTransfer && event.dataTransfer.files ? event.dataTransfer.files[0] : null;
            await processHeadshotFile(file);
        });

        headshotInput.addEventListener("change", async () => {
            const file = headshotInput.files && headshotInput.files[0];
            await processHeadshotFile(file);
        });
    }

    if (removeHeadshotButton && headshotInput) {
        removeHeadshotButton.addEventListener("click", () => {
            state.imageDataUrl = "";
            agentDirty = true;
            headshotInput.value = "";
            updateHeadshotPreview("", "");
        });
    }

    if (cropZoom) {
        cropZoom.addEventListener("input", () => {
            cropState.zoom = Number(cropZoom.value) || 1;
            drawCropPreview();
        });
    }

    if (cropPanX) {
        cropPanX.addEventListener("input", () => {
            cropState.panX = Number(cropPanX.value) || 50;
            drawCropPreview();
        });
    }

    if (cropPanY) {
        cropPanY.addEventListener("input", () => {
            cropState.panY = Number(cropPanY.value) || 50;
            drawCropPreview();
        });
    }

    if (cropStyleFit) {
        cropStyleFit.addEventListener("change", () => {
            if (!(cropStyleFit instanceof HTMLInputElement) || !cropStyleFit.checked) {
                return;
            }

            cropState.mode = "fit";
            drawCropPreview();
        });
    }

    if (cropStyleBorder) {
        cropStyleBorder.addEventListener("change", () => {
            if (!(cropStyleBorder instanceof HTMLInputElement) || !cropStyleBorder.checked) {
                return;
            }

            cropState.mode = "border";
            ensureCropBox();
            drawCropPreview();
        });
    }

    if (cropCanvas) {
        cropCanvas.addEventListener("mousedown", (event) => {
            if (cropState.mode !== "border") {
                return;
            }

            const point = getCanvasPoint(event);
            if (!point) {
                return;
            }

            const hit = getHitRegion(point);
            if (!hit) {
                return;
            }

            cropState.drag = {
                type: hit.type,
                handle: hit.handle || "",
                startX: point.x,
                startY: point.y,
                box: cropState.cropBox ? { ...cropState.cropBox } : null
            };
            event.preventDefault();
        });

        cropCanvas.addEventListener("mousemove", (event) => {
            if (cropState.mode !== "border" || !cropState.drag || !cropState.cropBox || !cropState.drag.box) {
                return;
            }

            const point = getCanvasPoint(event);
            if (!point) {
                return;
            }

            const dx = point.x - cropState.drag.startX;
            const dy = point.y - cropState.drag.startY;
            const minSize = 60;
            const bounds = {
                w: cropCanvas.width,
                h: cropCanvas.height
            };

            const start = cropState.drag.box;
            let next = { ...cropState.cropBox };

            if (cropState.drag.type === "move") {
                next.x = clamp(start.x + dx, 0, bounds.w - start.w);
                next.y = clamp(start.y + dy, 0, bounds.h - start.h);
                next.w = start.w;
                next.h = start.h;
            } else {
                let left = start.x;
                let top = start.y;
                let right = start.x + start.w;
                let bottom = start.y + start.h;

                if (cropState.drag.handle.includes("n")) {
                    top = clamp(start.y + dy, 0, bottom - minSize);
                }
                if (cropState.drag.handle.includes("s")) {
                    bottom = clamp(start.y + start.h + dy, top + minSize, bounds.h);
                }
                if (cropState.drag.handle.includes("w")) {
                    left = clamp(start.x + dx, 0, right - minSize);
                }
                if (cropState.drag.handle.includes("e")) {
                    right = clamp(start.x + start.w + dx, left + minSize, bounds.w);
                }

                next = {
                    x: left,
                    y: top,
                    w: right - left,
                    h: bottom - top
                };
            }

            cropState.cropBox = next;
            drawCropPreview();
        });

        const clearDrag = () => {
            cropState.drag = null;
        };
        cropCanvas.addEventListener("mouseup", clearDrag);
        cropCanvas.addEventListener("mouseleave", clearDrag);
    }

    if (cropApply && cropCanvas) {
        cropApply.addEventListener("click", () => {
            if (!cropState.image || !cropState.renderFrame) {
                setStatus(agentStatus, "No image is loaded for crop export.", "error");
                return;
            }

            const frame = cropState.renderFrame;
            const target = cropState.mode === "border" && cropState.cropBox
                ? cropState.cropBox
                : { x: 0, y: 0, w: cropCanvas.width, h: cropCanvas.height };

            const srcX = clamp((target.x - frame.x) / frame.scale, 0, cropState.image.naturalWidth);
            const srcY = clamp((target.y - frame.y) / frame.scale, 0, cropState.image.naturalHeight);
            const srcW = clamp(target.w / frame.scale, 1, cropState.image.naturalWidth - srcX);
            const srcH = clamp(target.h / frame.scale, 1, cropState.image.naturalHeight - srcY);

            // Keep native crop resolution to preserve zoom detail; only downscale oversized exports.
            let outW = Math.max(1, Math.round(srcW));
            let outH = Math.max(1, Math.round(srcH));
            const maxOutput = 4096;
            if (outW > maxOutput || outH > maxOutput) {
                const ratio = Math.min(maxOutput / outW, maxOutput / outH);
                outW = Math.max(1, Math.round(outW * ratio));
                outH = Math.max(1, Math.round(outH * ratio));
            }

            const outputCanvas = document.createElement("canvas");
            outputCanvas.width = outW;
            outputCanvas.height = outH;
            const outputCtx = outputCanvas.getContext("2d");
            if (!outputCtx) {
                setStatus(agentStatus, "Could not process cropped image.", "error");
                return;
            }

            outputCtx.imageSmoothingEnabled = true;
            outputCtx.imageSmoothingQuality = "high";
            outputCtx.drawImage(cropState.image, srcX, srcY, srcW, srcH, 0, 0, outW, outH);

            state.imageDataUrl = outputCanvas.toDataURL("image/png");
            agentDirty = true;
            updateHeadshotPreview(state.imageDataUrl, `${cropState.fileLabel || "Headshot"} cropped and ready to publish.`);
            hideCropModal();
        });
    }

    if (cropCancel) {
        cropCancel.addEventListener("click", () => {
            hideCropModal();
        });
    }

    if (cropClose) {
        cropClose.addEventListener("click", () => {
            hideCropModal();
        });
    }

    if (cropModal) {
        cropModal.addEventListener("click", (event) => {
            if (event.target === cropModal) {
                hideCropModal();
            }
        });
    }

    if (cropImageButton) {
        cropImageButton.addEventListener("click", async () => {
            if (!state.imageDataUrl) {
                setStatus(agentStatus, "Upload a headshot first, then crop and zoom.", "error");
                return;
            }

            try {
                await loadCropImage(state.imageDataUrl, "Current headshot");
            } catch (error) {
                setStatus(agentStatus, error.message || "Could not open crop editor.", "error");
            }
        });
    }

    if (headshotPreviewWrap) {
        headshotPreviewWrap.addEventListener("click", async () => {
            if (!state.imageDataUrl) {
                return;
            }

            try {
                await loadCropImage(state.imageDataUrl, "Current headshot");
            } catch (error) {
                setStatus(agentStatus, error.message || "Could not open crop editor.", "error");
            }
        });
    }

    const upsertAgent = async () => {
        const idField = agentForm.querySelector("#agent-id");
        const agentId = (idField && idField.value) || `agent-${Date.now()}`;
        const agent = {
            id: agentId,
            name: agentForm.name.value.trim(),
            title: agentForm.title.value.trim(),
            roleLabel: agentForm.roleLabel.value.trim() || "Team Member",
            bio: agentForm.bio.value.trim(),
            image: state.imageDataUrl || ""
        };

        await persistSiteContent((current) => {
            const agents = [...(current.agents || [])];
            const index = agents.findIndex((row) => row.id === agentId);
            if (index >= 0) agents[index] = agent;
            else agents.push(agent);
            return { ...current, agents };
        });
    };

    if (agentForm) {
        agentForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            if (agentSaving) return;
            agentSaving = true;
            agentForm.inert = true;
            agentResetButton.disabled = true;
            agentList.inert = true;
            try {
                await upsertAgent();
                clearAgentForm();
                renderAgents();
                setStatus(agentStatus, "Agent profile published.", "ok");
            } catch (error) {
                setStatus(agentStatus, error.message || "Unable to publish agent.", "error");
            } finally {
                agentSaving = false;
                agentForm.inert = false;
                agentResetButton.disabled = false;
                agentList.inert = false;
            }
        });
    }

    if (agentResetButton) {
        agentResetButton.addEventListener("click", () => {
            if (agentSaving || (agentDirty && !window.confirm("Discard unpublished profile changes?"))) return;
            clearAgentForm();
            agentForm.scrollIntoView({ behavior: "smooth", block: "start" });
            agentForm.name.focus();
        });
    }

    if (agentList && agentForm) {
        agentList.addEventListener("click", async (event) => {
            const target = event.target instanceof Element ? event.target.closest("[data-agent-edit], [data-agent-remove]") : null;
            if (!(target instanceof HTMLElement)) {
                return;
            }
            if (agentSaving) return;

            const editId = target.getAttribute("data-agent-edit");
            if (editId) {
                if (agentDirty && !window.confirm("Discard unpublished profile changes and edit this profile?")) return;
                const agent = state.content.agents.find((entry) => entry.id === editId);
                if (!agent) {
                    return;
                }

                const idField = agentForm.querySelector("#agent-id");
                if (idField) {
                    idField.value = agent.id;
                }
                agentForm.name.value = agent.name;
                agentForm.title.value = agent.title;
                agentForm.roleLabel.value = agent.roleLabel || "Team Member";
                agentForm.bio.value = agent.bio;
                state.imageDataUrl = agent.image || "";
                agentDirty = false;
                document.getElementById("agent-editor-heading").textContent = "Edit public profile";
                updateHeadshotPreview(agent.image || siteApi.createPlaceholderImage(agent.name), agent.image ? "Current headshot loaded." : "Using placeholder image.");
                agentForm.scrollIntoView({ behavior: "smooth", block: "start" });
                agentForm.name.focus();
                return;
            }

            const removeId = target.getAttribute("data-agent-remove");
            if (!removeId) {
                return;
            }

            if (removeId === "leadership") {
                return;
            }

            if (!window.confirm("Remove this public profile from the website?")) return;
            agentSaving = true;
            agentList.inert = true;
            agentForm.inert = true;
            agentResetButton.disabled = true;
            try {
                await persistSiteContent((current) => ({ ...current, agents: (current.agents || []).filter((entry) => entry.id !== removeId) }));
                if (agentForm.querySelector("#agent-id").value === removeId) clearAgentForm();
                renderAgents();
                setStatus(agentStatus, "Public profile removed.", "ok");
            } catch (error) {
                setStatus(agentStatus, error.message || "Unable to remove the public profile.", "error");
            } finally {
                agentSaving = false;
                agentList.inert = false;
                agentForm.inert = false;
                agentResetButton.disabled = false;
            }
        });
    }

    if (window.lucide) {
        window.lucide.createIcons();
    }

    ensureAuthState();
});
