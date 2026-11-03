import { readFile } from "node:fs/promises";
import path from "node:path";
import sanitizeHtml from "sanitize-html";

const origin = "https://www.shield-assurance.com";
export const validSlug = slug => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(slug || ""));
export const escapeHtml = value => String(value || "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[char]));
export const articleUrl = slug => `${origin}/articles/${slug}/`;

const articleFields = "slug,title,excerpt,category,content_html,published_at,updated_at,author_name,author_credentials,reviewer_name,reviewer_credentials,cover_image_url,cover_image_alt,related_service_url,og_title,og_description,noindex,sources";

// Accepts what writers commonly paste: duplicated schemes, bare domains, and absolute links to this site.
export function normalizeLink(value) {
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
}

const dataImagePattern = /^data:(image\/(?:png|jpeg|webp|gif));base64,([a-z0-9+/=\s]+)$/i;
const inlineDataImages = /(<img\b[^>]*?\bsrc=)(["'])(data:image\/[^"']*)\2/gi;

export function inlineImages(contentHtml) {
    return Array.from(String(contentHtml || "").matchAll(inlineDataImages), match => match[3]);
}

export function decodeImage(dataUrl) {
    const match = dataImagePattern.exec(String(dataUrl || ""));
    return match ? { type: match[1].toLowerCase().replace("image/jpg", "image/jpeg"), body: Buffer.from(match[2].replace(/\s+/g, ""), "base64") } : null;
}

const imageVersion = article => encodeURIComponent(String(article.updated_at || article.published_at || "1").replace(/[^0-9]/g, "").slice(0, 17) || "1");
const imageUrl = (article, image) => `/api/article-image?slug=${encodeURIComponent(article.slug)}&img=${image}&v=${imageVersion(article)}`;

// Embedded base64 images make the page several megabytes; serve them from a cacheable endpoint instead.
export function externalizeImages(article) {
    let index = 0;
    const content_html = String(article.content_html || "").replace(inlineDataImages, (_, prefix, quote) => `${prefix}${quote}${imageUrl(article, index++)}${quote}`);
    const cover = String(article.cover_image_url || "");
    return { ...article, content_html, cover_image_url: cover.startsWith("data:") ? (decodeImage(cover) ? imageUrl(article, "cover") : "") : (/^(https:\/\/|\/(?!\/))/i.test(cover) ? cover : "") };
}

export async function publishedArticles(slug, fields = articleFields) {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY
        || process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error("Article storage is not configured.");
    const rows = [];
    let offset = 0;
    do {
        const query = new URLSearchParams({
            select: fields, status: "eq.published", published_at: `lte.${new Date().toISOString()}`,
            order: "slug.asc", limit: slug ? "1" : "500", offset: String(offset)
        });
        if (slug) query.set("slug", `eq.${slug}`);
        const response = await fetch(`${url}/rest/v1/articles?${query}`, {
            headers: { apikey: key, ...(/^sb_secret_|^sb_publishable_/.test(key) ? {} : { Authorization: `Bearer ${key}` }) },
            signal: AbortSignal.timeout(10000)
        });
        if (!response.ok) throw new Error(`Article storage request failed (${response.status}).`);
        const page = await response.json();
        if (!Array.isArray(page)) throw new Error("Article storage returned an invalid result.");
        rows.push(...page);
        if (slug || page.length < 500) break;
        offset += 500;
    } while (true);
    return rows.filter(row => validSlug(row.slug));
}

export function cleanArticle(input) {
    const article = externalizeImages(input);
    return {
        ...article,
        canonical_url: articleUrl(article.slug),
        content_html: sanitizeHtml(article.content_html || "", {
            allowedTags: [...sanitizeHtml.defaults.allowedTags, "img"],
            allowedAttributes: {
                ...sanitizeHtml.defaults.allowedAttributes,
                "*": ["class", "style"], a: ["href", "title", "rel"], img: ["src", "alt", "width", "height", "loading", "decoding"]
            },
            allowedStyles: {
                "*": {
                    color: [/^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i, /^rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)$/i],
                    "background-color": [/^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i, /^rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)$/i, /^transparent$/],
                    "text-align": [/^(left|center|right)$/],
                    "text-decoration": [/^(underline|line-through)( (underline|line-through))?$/]
                }
            },
            allowedSchemes: ["https", "http", "mailto", "tel"],
            allowProtocolRelative: false,
            transformTags: {
                a: (tagName, attribs) => {
                    const href = normalizeLink(attribs.href);
                    const next = { ...attribs };
                    if (href) next.href = href; else delete next.href;
                    if (/^https?:/i.test(href)) next.rel = "noopener noreferrer";
                    return { tagName, attribs: next };
                },
                img: (tagName, attribs) => ({ tagName, attribs: { ...attribs, loading: "lazy", decoding: "async" } })
            }
        })
    };
}

export async function renderArticle(input) {
    const article = cleanArticle(input);
    let html = await readFile(path.join(process.cwd(), "articles", "index.html"), "utf8");
    const canonical = articleUrl(article.slug);
    const title = `${article.title} | Shield Assurance`;
    const description = article.og_description || article.excerpt || article.title;
    html = html.replace(/<title>[\s\S]*?<\/title>/, () => `<title>${escapeHtml(title)}</title>`)
        .replace(/(<meta name="description" content=")[^"]*"/, (_, prefix) => `${prefix}${escapeHtml(description)}"`)
        .replace(/(<meta name="robots" content=")[^"]*"/, (_, prefix) => `${prefix}${article.noindex ? "noindex,follow" : "index,follow"}"`)
        .replace(/(<link rel="canonical" href=")[^"]*"/, (_, prefix) => `${prefix}${canonical}"`);
    for (const [key, value] of Object.entries({ "og:title": title, "og:description": description, "og:url": canonical, "og:type": "article" })) {
        html = html.replace(new RegExp(`(<meta property="${key}" content=")[^"]*"`), (_, prefix) => `${prefix}${escapeHtml(value)}"`);
    }
    const setContent = (id, content) => {
        html = html.replace(new RegExp(`(<([a-z0-9]+)\\b[^>]*\\bid="${id}"[^>]*>)[\\s\\S]*?(<\\/\\2>)`), (_, opening, tag, closing) => opening + content + closing);
    };
    html = html.replace(/<section id="article-library"/, '<section id="article-library" class="hidden"')
        .replace(/(<article id="article-detail" class=")[^"]*"/, '$1mx-auto max-w-4xl"');
    setContent("article-title", escapeHtml(article.title));
    setContent("article-detail-category", escapeHtml(article.category));
    setContent("article-excerpt", escapeHtml(article.excerpt));
    const byline = [article.author_name && `By ${article.author_name}`, article.reviewer_name && `Reviewed by ${article.reviewer_name}`];
    if (article.updated_at || article.published_at) {
        const date = new Date(article.updated_at || article.published_at);
        if (!Number.isNaN(date.getTime())) byline.push(`Updated ${date.toLocaleDateString("en-US", { timeZone: "UTC", year: "numeric", month: "long", day: "numeric" })}`);
    }
    setContent("article-byline", escapeHtml(byline.filter(Boolean).join(" | ")));
    setContent("article-body", article.content_html);
    if (article.cover_image_url) {
        html = html.replace(/<img id="article-cover" class="([^"]*)" alt="">/, (_, classes) =>
            `<img id="article-cover" class="${classes.replace(/\bhidden\b\s*/, "")}" src="${escapeHtml(article.cover_image_url)}" alt="${escapeHtml(article.cover_image_alt || article.title)}" fetchpriority="high" decoding="async">`);
    }
    const sources = (Array.isArray(article.sources) ? article.sources : []).filter(source => {
        try { return ["https:", "http:"].includes(new URL(source).protocol); }
        catch { return false; }
    });
    setContent("article-source-list", sources.map(source => `<li><a href="${escapeHtml(source)}" rel="noopener noreferrer">${escapeHtml(new URL(source).hostname)}</a></li>`).join(""));
    if (sources.length) html = html.replace(/(<div id="article-sources" class=")[^"]*"/, '$1mt-8 rounded-xl border border-white/15 bg-slate-950/65 p-5"');
    const schema = {
        "@context": "https://schema.org", "@type": "Article", headline: article.title,
        description: article.excerpt, mainEntityOfPage: canonical,
        author: { "@type": !article.author_name || article.author_name === "Shield Assurance LLC" ? "Organization" : "Person", name: article.author_name || "Shield Assurance LLC" },
        publisher: { "@type": "Organization", name: "Shield Assurance LLC", url: origin },
        citation: sources,
        ...(article.published_at ? { datePublished: article.published_at } : {}),
        ...(article.updated_at ? { dateModified: article.updated_at } : {})
    };
    const safeJson = value => JSON.stringify(value).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
    html = html.replace("</head>", `<script type="application/ld+json">${safeJson(schema)}</script>\n<script type="application/json" id="published-article-data">${safeJson(article)}</script>\n</head>`);
    return html;
}

export async function renderSitemap(articles) {
    let xml = await readFile(path.join(process.cwd(), "sitemap.xml"), "utf8");
    const live = articles.filter(article => !article.noindex);
    xml = xml.replace(/<url>[\s\S]*?<\/url>/g, entry => entry.includes(`${origin}/guides/`) || entry.includes(`<loc>${origin}/articles/</loc>`) ? "" : entry);
    const entries = live.map(article => {
        const date = new Date(article.updated_at || article.published_at);
        const modified = Number.isNaN(date.getTime()) ? "" : `<lastmod>${date.toISOString()}</lastmod>`;
        return `<url><loc>${escapeHtml(articleUrl(article.slug))}</loc>${modified}</url>`;
    }).join("\n");
    if (!xml.includes(`<loc>${origin}/resources/</loc>`)) xml = xml.replace("</urlset>", `<url><loc>${origin}/resources/</loc></url>\n</urlset>`);
    return xml.replace("</urlset>", entries + "\n</urlset>");
}
