import { validSlug, publishedArticles, renderArticle } from "../lib/article-pages.js";
import serviceLinks from "../articles/service-links.js";

export default async function handler(req, res) {
    if (!["GET", "HEAD"].includes(req.method)) return res.status(405).end();
    const slug = String(req.query?.slug || "");
    if (!validSlug(slug)) return res.status(404).send("Guide not found.");
    res.setHeader("Cache-Control", "no-store");
    try {
        if (req.query?.legacy === "1") {
            const service = Object.keys(serviceLinks.services).find(key => serviceLinks.services[key] === slug);
            const destination = service && serviceLinks.destinations(await publishedArticles("", "slug,related_service_url"))[service];
            if (destination) {
                res.setHeader("Location", destination);
                return res.status(302).end();
            }
            res.setHeader("X-Robots-Tag", "noindex");
            return res.status(410).send("This guide has been removed. Visit /resources/ for current articles.");
        }
        const [article] = await publishedArticles(slug);
        if (!article) {
            res.setHeader("X-Robots-Tag", "noindex");
            return res.status(404).send("This guide is not published.");
        }
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.setHeader("Cache-Control", "public, max-age=0, s-maxage=60, stale-while-revalidate=600");
        return res.status(200).send(await renderArticle(article));
    } catch (error) {
        console.error("Published article request failed.", error.message);
        res.setHeader("X-Robots-Tag", "noindex");
        return res.status(503).send("This guide is temporarily unavailable. Please try again later.");
    }
}
