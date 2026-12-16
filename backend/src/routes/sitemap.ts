import express from "express";
import { fetchAll } from "../db";

const router = express.Router();

type SitemapPostRow = {
  ID: number;
  CATEGORY_NAME: string | null;
  LASTMOD: string | null;
};

type SitemapNameRow = {
  NAME: string;
};

function getSiteUrl(): string {
  return (
    process.env.FRONTEND_URL?.trim().replace(/\/+$/, "") ||
    "https://kosodatenikki.jp"
  );
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function buildUrlEntry(params: {
  loc: string;
  lastmod?: string | null;
  changefreq?: string;
  priority?: string;
}): string {
  const parts = [`    <loc>${escapeXml(params.loc)}</loc>`];
  if (params.lastmod) {
    parts.push(`    <lastmod>${escapeXml(params.lastmod)}</lastmod>`);
  }
  if (params.changefreq) {
    parts.push(`    <changefreq>${escapeXml(params.changefreq)}</changefreq>`);
  }
  if (params.priority) {
    parts.push(`    <priority>${escapeXml(params.priority)}</priority>`);
  }
  return `  <url>\n${parts.join("\n")}\n  </url>`;
}

router.get("/", async (_req, res) => {
  try {
    const siteUrl = getSiteUrl();

    const posts = await fetchAll<SitemapPostRow>(`
      SELECT
        p.ID,
        c.NAME AS CATEGORY_NAME,
        STRFTIME('%Y-%m-%d', COALESCE(p.UPDATE_DATE, p.CREATE_DATE)) AS LASTMOD
      FROM
        POSTS p
      LEFT JOIN CATEGORIES c
        ON p.CATEGORY_ID = c.ID
      WHERE
        p.STATUS = 'released'
      ORDER BY
        p.UPDATE_DATE DESC, p.ID DESC
    `);

    const categories = await fetchAll<SitemapNameRow>(`
      SELECT DISTINCT c.NAME
      FROM CATEGORIES c
      JOIN POSTS p
        ON p.CATEGORY_ID = c.ID
      WHERE p.STATUS = 'released'
      ORDER BY c.ID ASC
    `);

    const tags = await fetchAll<SitemapNameRow>(`
      SELECT DISTINCT t.NAME
      FROM TAGS t
      JOIN POST_TAGS pt
        ON pt.TAG_ID = t.ID
      JOIN POSTS p
        ON p.ID = pt.POST_ID
      WHERE p.STATUS = 'released'
      ORDER BY t.ID ASC
    `);

    const latestPostDate = posts[0]?.LASTMOD ?? null;
    const entries: string[] = [
      buildUrlEntry({
        loc: `${siteUrl}/`,
        lastmod: latestPostDate,
        changefreq: "daily",
        priority: "1.0",
      }),
      buildUrlEntry({
        loc: `${siteUrl}/about`,
        changefreq: "monthly",
        priority: "0.5",
      }),
      buildUrlEntry({
        loc: `${siteUrl}/contact`,
        changefreq: "monthly",
        priority: "0.4",
      }),
      buildUrlEntry({
        loc: `${siteUrl}/privacy`,
        changefreq: "monthly",
        priority: "0.4",
      }),
    ];

    for (const post of posts) {
      const postPath = post.CATEGORY_NAME
        ? `/post/${encodeURIComponent(post.CATEGORY_NAME)}/${post.ID}`
        : `/post/${post.ID}`;
      entries.push(
        buildUrlEntry({
          loc: `${siteUrl}${postPath}`,
          lastmod: post.LASTMOD,
          changefreq: "weekly",
          priority: "0.8",
        })
      );
    }

    for (const category of categories) {
      entries.push(
        buildUrlEntry({
          loc: `${siteUrl}/category/${encodeURIComponent(category.NAME)}`,
          changefreq: "weekly",
          priority: "0.6",
        })
      );
    }

    for (const tag of tags) {
      entries.push(
        buildUrlEntry({
          loc: `${siteUrl}/tags/${encodeURIComponent(tag.NAME)}`,
          changefreq: "weekly",
          priority: "0.5",
        })
      );
    }

    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...entries,
      "</urlset>",
      "",
    ].join("\n");

    res.set("Content-Type", "application/xml; charset=utf-8");
    res.set("Cache-Control", "public, max-age=600");
    return res.status(200).send(xml);
  } catch (error) {
    console.error("sitemap.xml 生成エラー:", error);
    return res.status(500).type("text/plain").send("Failed to generate sitemap");
  }
});

export default router;
