document.addEventListener("DOMContentLoaded", async () => {
    document.getElementById("legal-print").addEventListener("click", () => window.print());
    if (window.parent !== window && new URLSearchParams(window.location.search).has("legal-editor-preview")) return;
    const status = document.getElementById("legal-status");
    try {
        const slug = document.body.dataset.legalSlug;
        const policy = await window.ShieldBackend.getLegalDocument(slug);
        if (!policy?.contentHtml) {
            status.textContent = "This document has not been published yet. Please contact Shield Assurance with any questions.";
            return;
        }
        policy.title ||= slug === "privacy-policy" ? "Privacy Policy" : "Terms of Use";
        window.ShieldLegalContent.render(document, policy);
        document.title = `${policy.title} | Shield Assurance`;
    } catch (error) {
        console.warn("Legal document could not be loaded.", error);
        status.textContent = "The document could not be loaded right now. Please try again later.";
    }
});
