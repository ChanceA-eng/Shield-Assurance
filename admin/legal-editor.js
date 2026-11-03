(function () {
    let instance;
    let pdfLibrary;
    const loadPdfLibrary = async () => {
        if (!pdfLibrary) {
            pdfLibrary = import("https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs").then((library) => {
                library.GlobalWorkerOptions.workerSrc = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs";
                return library;
            }).catch((error) => { pdfLibrary = null; throw error; });
        }
        return pdfLibrary;
    };

    const initialize = ({ form, backend, onDirty, onPublished, setStatus, status }) => {
        const upload = document.getElementById("legal-pdf-upload");
        const preview = document.getElementById("legal-document-preview");
        const importState = document.getElementById("legal-import-state");
        const review = document.getElementById("legal-import-reviewed");
        let source = null;
        let busy = false;
        let previewPath = "";
        let previewTimer;
        const read = () => Object.fromEntries(["slug", "title", "effectiveDate", "lastRevised", "pdfUrl", "contentHtml"].map((key) => [key, form.elements[key].value.trim()]));
        const refreshPreview = () => {
            const policy = read();
            const path = `/${policy.slug}/`;
            if (previewPath !== path) {
                previewPath = path;
                preview.src = `${path}?admin-preview=legal&legal-editor-preview=1`;
                return;
            }
            const frame = preview.contentWindow;
            if (!frame?.ShieldLegalContent) return;
            try {
                frame.ShieldLegalContent.render(frame.document, policy, frame);
            } catch (error) {
                setStatus(status, error.message || "The legal preview could not be formatted.", "error");
            }
        };
        preview.addEventListener("load", () => {
            const doc = preview.contentDocument;
            if (!doc?.getElementById("legal-body")) {
                setStatus(status, "The legal preview could not load. Reload the dashboard to retry.", "error");
                return;
            }
            doc.addEventListener("click", (event) => {
                if (event.target.closest("a")) event.preventDefault();
            }, true);
            refreshPreview();
        });
        const reset = () => {
            source = null;
            upload.value = "";
            review.checked = false;
            review.required = false;
            document.getElementById("legal-import-review").classList.add("hidden");
            importState.textContent = "Import a text-based PDF up to 10 MB / 100 pages. The original stays on your device; visitors can print or save the styled page as a PDF.";
            refreshPreview();
        };
        form.addEventListener("input", (event) => {
            if (event.target === upload || event.target === review) return;
            if (source) review.checked = false;
            window.clearTimeout(previewTimer);
            previewTimer = window.setTimeout(refreshPreview, 200);
        });
        upload.addEventListener("change", async () => {
            const file = upload.files[0];
            if (!file || busy) return;
            if (!window.confirm("Replace this document's draft body with text from this PDF? Nothing is published until you review and publish.")) {
                upload.value = "";
                return;
            }
            busy = true;
            form.inert = true;
            const previousImportState = importState.textContent;
            try {
                const library = await loadPdfLibrary();
                const result = await window.ShieldLegalContent.extractPdf(file, library, (page, total) => {
                    importState.textContent = `Reading page ${page} of ${total}...`;
                });
                form.elements.contentHtml.value = result.html;
                form.elements.pdfUrl.value = "";
                source = file;
                review.checked = false;
                review.required = true;
                document.getElementById("legal-import-review").classList.remove("hidden");
                importState.textContent = `${file.name} \u00b7 ${result.pages} pages imported. Review all text, headings, lists, and dates. Only formatted content is published; the source PDF is not uploaded.`;
                onDirty();
                refreshPreview();
                setStatus(status, "PDF imported into a private draft. Text extraction can change reading order or line breaks; compare every section with the original before publishing.", "ok");
            } catch (error) {
                importState.textContent = previousImportState;
                setStatus(status, error.message || "Unable to import this PDF. Try a text-based PDF export.", "error");
            } finally {
                upload.value = "";
                busy = false;
                form.inert = false;
            }
        });
        document.getElementById("legal-discard").addEventListener("click", () => {
            if (busy || !window.confirm("Discard unpublished legal document changes?")) return;
            onPublished(null);
        });
        form.addEventListener("submit", async (event) => {
            event.preventDefault();
            if (busy) return;
            const policy = read();
            if (!policy.title || !policy.contentHtml || (source && !review.checked)) {
                setStatus(status, "Enter a title and body, and confirm review of the imported PDF before publishing.", "error");
                return;
            }
            let committed = false;
            busy = true;
            form.inert = true;
            try {
                policy.contentHtml = window.ShieldLegalContent.normalize(policy.contentHtml);
                if (!policy.contentHtml.replace(/<[^>]*>/g, "").trim()) throw new Error("The document body must contain readable legal text after formatting.");
                await backend.saveLegalDocument(policy);
                committed = true;
                onPublished(policy);
                reset();
                setStatus(status, "Legal document published with the website's standard formatting.", "ok");
            } catch (error) {
                let message = committed ? `The document was published, but the editor could not refresh: ${error.message}. Reload the dashboard.` : error.message || "Unable to publish legal document.";
                setStatus(status, message, "error");
            } finally {
                busy = false;
                form.inert = false;
            }
        });
        instance = { reset, refreshPreview, isBusy: () => busy };
        reset();
        return instance;
    };
    window.ShieldLegalEditor = { initialize, reset: () => instance?.reset(), isBusy: () => Boolean(instance?.isBusy()) };
})();
