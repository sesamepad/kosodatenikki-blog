import express from "express";
import { fetchAll } from "../db";
import { ensurePostExcerptColumn } from "../db/migrations";
import {
  buildRssFeedXml,
  RSS_FEED_LIMIT,
  type RssPostItem,
} from "../utils/rssFeed";

const router = express.Router();

type FeedPostRow = {
  ID: number;
  TITLE: string;
  CATEGORY_NAME: string | null;
  DESCRIPTION: string | null;
  CREATE_DATE: string | null;
  UPDATE_DATE: string | null;
};

/**
 * 公開記事（STATUS = 'released'）のみを最新公開日時順で直近 20 件配信する RSS 2.0 フィード。
 * 下書き・非公開・予約中（scheduled）記事は一切含めない。
 */
router.get("/", async (_req, res) => {
  try {
    await ensurePostExcerptColumn();

    const rows = await fetchAll<FeedPostRow>(
      `
      SELECT
        p.ID,
        p.TITLE,
        c.NAME AS CATEGORY_NAME,
        COALESCE(NULLIF(TRIM(p.EXCERPT), ''), p.MAIN_TEXT) AS DESCRIPTION,
        p.CREATE_DATE,
        COALESCE(p.UPDATE_DATE, p.CREATE_DATE) AS UPDATE_DATE
      FROM
        POSTS p
      LEFT JOIN CATEGORIES c
        ON p.CATEGORY_ID = c.ID
      WHERE
        p.STATUS = 'released'
      ORDER BY
        p.CREATE_DATE DESC, p.ID DESC
      LIMIT ?
      `,
      [RSS_FEED_LIMIT]
    );

    const items: RssPostItem[] = rows.map((row) => ({
      id: row.ID,
      title: row.TITLE,
      categoryName: row.CATEGORY_NAME,
      description: row.DESCRIPTION ?? "",
      createDate: row.CREATE_DATE,
      updateDate: row.UPDATE_DATE,
    }));

    const xml = buildRssFeedXml(items);

    res.set("Content-Type", "application/rss+xml; charset=utf-8");
    res.set("Cache-Control", "public, max-age=600");
    return res.status(200).send(xml);
  } catch (error) {
    console.error("RSS フィード生成エラー:", error);
    return res
      .status(500)
      .type("text/plain")
      .send("Failed to generate RSS feed");
  }
});

export default router;
