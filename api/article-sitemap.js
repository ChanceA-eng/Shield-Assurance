import { publishedArticles, renderSitemap } from "../lib/article-pages.js";

export default async function handler(req, res) {
    if (!["GET", "HEAD"].includes(req.method)) return res.status(405).end();
    try {
        res.setHeader("Content-Type", "application/xml; charset=utf-8");
        res.setHeader("Cache-Control", "public, max-age=0, s-maxage=300, stale-while-revalidate=3600");
        return res.status(200).send(await renderSitemap(await publishedArticles("", "slug,published_at,updated_at,noindex")));
    } catch (error) {
        console.error("Article sitemap request failed.", error.message);
        res.setHeader("Cache-Control", "no-store");
        return res.status(503).send("The sitemap is temporarily unavailable.");
    }
}
