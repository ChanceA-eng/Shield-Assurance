import { validSlug, publishedArticles, decodeImage, inlineImages } from "../lib/article-pages.js";

export default async function handler(req, res) {
    if (!["GET", "HEAD"].includes(req.method)) return res.status(405).end();
    const slug = String(req.query?.slug || "");
    const img = String(req.query?.img || "");
    if (!validSlug(slug) || !/^(cover|\d{1,3})$/.test(img)) return res.status(404).end();
    try {
        const [article] = await publishedArticles(slug, img === "cover" ? "slug,cover_image_url" : "slug,content_html");
        const image = article && decodeImage(img === "cover" ? article.cover_image_url : inlineImages(article.content_html)[Number(img)]);
        if (!image) {
            res.setHeader("Cache-Control", "no-store");
            return res.status(404).end();
        }
        res.setHeader("Content-Type", image.type);
        res.setHeader("Content-Length", String(image.body.length));
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Cache-Control", "public, max-age=60, s-maxage=60, stale-while-revalidate=600");
        return res.status(200).send(req.method === "HEAD" ? "" : image.body);
    } catch (error) {
        console.error("Article image request failed.", error.message);
        res.setHeader("Cache-Control", "no-store");
        return res.status(503).end();
    }
}
