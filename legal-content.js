(function (root) {
    const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[character]);

    const normalize = (content, scope = root) => {
        if (!scope.marked || !scope.DOMPurify) throw new Error("Legal formatting tools are unavailable. Reload to retry.");
        const rendered = scope.marked.parse(String(content || ""));
        return scope.DOMPurify.sanitize(rendered.replace(/<(\/?)h1\b/gi, "<$1h2").replace(/<(\/?)h[56]\b/gi, "<$1h4"), {
            ALLOWED_TAGS: ["h2", "h3", "h4", "div", "p", "br", "ul", "ol", "li", "strong", "b", "em", "i", "a", "blockquote", "hr", "table", "thead", "tbody", "tr", "th", "td"],
            ALLOWED_ATTR: ["href", "start", "colspan", "rowspan"],
            ALLOW_DATA_ATTR: false,
            ALLOW_ARIA_ATTR: false
        });
    };

    const render = (document, policy, scope = root) => {
        const html = normalize(policy.contentHtml, scope);
        document.getElementById("legal-title").textContent = policy.title;
        const dates = [];
        if (policy.effectiveDate) dates.push(`Effective ${policy.effectiveDate}`);
        if (policy.lastRevised) dates.push(`Last revised ${policy.lastRevised}`);
        document.getElementById("legal-dates").textContent = dates.join(" \u00b7 ");
        const body = document.getElementById("legal-body");
        body.innerHTML = html;
        body.classList.remove("hidden");
        document.getElementById("legal-status")?.classList.add("hidden");
        document.getElementById("legal-print")?.classList.remove("hidden");
        const pdf = document.getElementById("legal-pdf");
        const hasPdf = /^https?:\/\/[^\s]+$/i.test(policy.pdfUrl || "");
        pdf.classList.toggle("hidden", !hasPdf);
        if (hasPdf) pdf.href = policy.pdfUrl;
        else pdf.removeAttribute("href");
    };

    const pdfPagesToHtml = (pages) => {
        const blocks = [];
        let paragraph = [];
        const flush = () => {
            if (paragraph.length) blocks.push(`<p>${escapeHtml(paragraph.join(" "))}</p>`);
            paragraph = [];
        };
        pages.forEach(({ items, styles = {} }) => {
            const lines = [];
            items.filter((item) => typeof item.str === "string" && item.str.trim()).forEach((item) => {
                if (!Array.isArray(item.transform) || item.transform.length < 6) throw new Error("The PDF text positions could not be read.");
                const size = Math.hypot(item.transform[2], item.transform[3]) || item.height || 12;
                const x = item.transform[4];
                const y = item.transform[5];
                let line = lines[lines.length - 1];
                if (!line || Math.abs(line.y - y) > Math.max(2, size * 0.3)) {
                    line = { y, size, parts: [], bold: false, end: x };
                    lines.push(line);
                }
                const separator = line.parts.length && x - line.end > size * 0.12 ? " " : "";
                line.parts.push(separator + item.str);
                line.end = x + (item.width || 0);
                line.size = Math.max(line.size, size);
                line.bold ||= /bold|black|demi/i.test(styles[item.fontName]?.fontFamily || item.fontName || "");
            });
            const sizes = lines.map((line) => line.size).sort((a, b) => a - b);
            const bodySize = sizes[Math.floor(sizes.length / 2)] || 12;
            let previous;
            lines.forEach((line) => {
                const text = line.parts.join("").replace(/\s+/g, " ").trim();
                if (!text) return;
                const heading = text.length <= 160 && (line.size > bodySize * 1.15 || (line.bold && text.length <= 100));
                const bullet = text.match(/^[\u2022\u25cf\u25aa*-]\s+(.+)$/);
                if (heading || bullet) {
                    flush();
                    blocks.push(heading ? `<h2>${escapeHtml(text)}</h2>` : `<ul><li>${escapeHtml(bullet[1])}</li></ul>`);
                } else {
                    if (previous && Math.abs(previous.y - line.y) > Math.max(previous.size, line.size) * 1.7) flush();
                    paragraph.push(text);
                }
                previous = line;
            });
            flush();
        });
        return blocks.join("\n").replace(/<\/ul>\n<ul>/g, "");
    };

    const extractPdf = async (file, pdfjs, onProgress = () => {}) => {
        if (!file || file.size > 10 * 1024 * 1024 || !/\.pdf$/i.test(file.name)) throw new Error("Choose a PDF file up to 10 MB.");
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (String.fromCharCode(...bytes.slice(0, 5)) !== "%PDF-") throw new Error("This file is not a valid PDF.");
        const task = pdfjs.getDocument({ data: bytes, isEvalSupported: false });
        let pdf;
        try {
            pdf = await task.promise;
            if (pdf.numPages > 100) throw new Error("Import up to 100 pages at a time.");
            const pages = [];
            for (let number = 1; number <= pdf.numPages; number++) {
                onProgress(number, pdf.numPages);
                const page = await pdf.getPage(number);
                const text = await page.getTextContent();
                if (!text.items.some((item) => typeof item.str === "string" && item.str.trim())) {
                    throw new Error(`Page ${number} has no selectable text. Scanned or mixed image-only PDFs need a text-based export; nothing was imported.`);
                }
                pages.push(text);
                page.cleanup();
            }
            const html = pdfPagesToHtml(pages);
            if (!html.trim()) throw new Error("No readable text was found. Export a text-based PDF and try again.");
            return { html, pages: pdf.numPages };
        } finally {
            await task.destroy();
        }
    };

    const api = { normalize, render, pdfPagesToHtml, extractPdf };
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    else root.ShieldLegalContent = api;
})(typeof window !== "undefined" ? window : globalThis);
