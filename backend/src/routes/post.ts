import express from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { readFile } from "fs/promises";
import path from "path";
import { execute, fetchAll } from "../db";
import {
  ensureAccessAnalyticsTables,
  ensurePostExcerptColumn,
} from "../db/migrations";
import {
  detectDeviceType,
  isBotUserAgent,
  jstTimestamp,
  referrerHost,
  visitorHash,
} from "../utils/accessAnalytics";
import { PublicPostDetailRow } from "../types/db";
import { isErrnoException } from "../utils/errors";

const router = express.Router();

// アクセス制限: 同一IPからの大量リクエストはログ記録の対象外にする
const accessLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 100,
  validate: { trustProxy: false },
  keyGenerator: (req) => ipKeyGenerator(req.ip || ""),
  handler: (_req, res, next) => {
    res.locals.skipAccessLog = true;
    next();
  },
  skip: (req) => isBotUserAgent(req.headers["user-agent"] || ""),
});

router.get(
  "/:id",
  accessLimiter,
  async (req: express.Request, res: express.Response) => {
    const id = String(req.params.id).trim();
    const filePath = path.resolve(`/app/posts/${id}`, `${id}.md`);
    const sql = `
    SELECT
      a.TITLE,
      b.NAME AS CATEGORY_NAME,
      c.TAGS_NAME,
      COALESCE(NULLIF(TRIM(a.EXCERPT), ''), a.MAIN_TEXT) AS EXCERPT,
      STRFTIME('%Y/%m/%d', a.UPDATE_DATE) AS UPDATE_DATE
    FROM (
      SELECT * FROM POSTS WHERE ID = ? AND STATUS = 'released'
    ) a
    LEFT JOIN CATEGORIES b 
      ON a.CATEGORY_ID = b.ID
    LEFT JOIN (
      SELECT
        d.POST_ID,
        GROUP_CONCAT(e.NAME, ',') AS TAGS_NAME
      FROM 
        POST_TAGS d
      LEFT JOIN TAGS e 
        ON d.TAG_ID = e.ID
      GROUP BY 
        d.POST_ID
    ) c 
      ON a.ID = c.POST_ID
  `;

    try {
      await ensurePostExcerptColumn();
      await ensureAccessAnalyticsTables();

      const postMetaData = await fetchAll<PublicPostDetailRow>(sql, [id]);

      if (!postMetaData || postMetaData.length === 0) {
        return res.status(404).json({ error: "記事が見つかりません（DB）" });
      }

      const content = await readFile(filePath, "utf8");

      const post = postMetaData[0];

      // 問題なく取得できたら、アクセスログを記録する。
      // ボットとレート制限超過分は計測対象外。生IPアドレスは保存せず、
      // UU判定用のハッシュだけを残す。
      const userAgent = req.headers["user-agent"] || "";
      if (!res.locals.skipAccessLog && !isBotUserAgent(userAgent)) {
        const accessSql = `
          INSERT INTO ACCESS_LOGS_DAILY (
            POST_ID, USER_AGENT, IP_ADDRESS,
            REFERRER_HOST, DEVICE_TYPE, VISITOR_HASH, ACCESSED_DATE
          ) VALUES (
            ?, ?, NULL, ?, ?, ?, ?
          )
        `;
        await execute(accessSql, [
          id,
          userAgent,
          referrerHost(req.headers.referer),
          detectDeviceType(userAgent),
          visitorHash(req.ip || "", userAgent),
          jstTimestamp(),
        ]);
      }

      res.set("Cache-Control", "no-store");
      return res.json({
        title: post.TITLE,
        category: post.CATEGORY_NAME,
        tags: post.TAGS_NAME ? post.TAGS_NAME.split(",") : [],
        excerpt: post.EXCERPT,
        updateDate: post.UPDATE_DATE,
        content,
      });
    } catch (err) {
      console.error("記事取得エラー:", err);
      if (isErrnoException(err) && err.code === "ENOENT") {
        return res
          .status(404)
          .json({ error: "記事ファイルが見つかりません。" });
      }
      return res.status(500).json({ error: "記事の取得に失敗しました。" });
    }
  }
);

export default router;
