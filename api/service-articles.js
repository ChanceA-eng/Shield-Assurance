import { publishedArticles } from "../lib/article-pages.js";
import serviceLinks from "../articles/service-links.js";

export default async function handler(req, res) {
    if (!["GET", "HEAD"].includes(req.method)) return res.status(405).end();
    try {
        const destinations = serviceLinks.destinations(await publishedArticles("", "slug,related_service_url"));
        res.setHeader("Cache-Control", "public, max-age=0, s-maxage=60, stale-while-revalidate=600");
        return res.status(200).json({ destinations });
    } catch (error) {
        res.setHeader("Cache-Control", "no-store");
        console.error("Service article destinations failed.", error.message);
        return res.status(503).json({ error: "Article destinations are temporarily unavailable." });
    }
}
