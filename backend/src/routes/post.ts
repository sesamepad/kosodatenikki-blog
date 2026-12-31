import express from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { readFile } from "fs/promises";
import path from "path";
import { execute, fetchAll } from "../db";
import {
  ensureAnalyticsSchema,
  ensurePostExcerptColumn,
} from "../db/migrations";
import { PublicPostDetailRow } from "../types/db";
import {
  createVisitorHash,
  detectDeviceType,
  getJstDateString,
  isBotUserAgent,
  normalizeReferrerHost,
} from "../utils/analytics";
import { isErrnoException } from "../utils/errors";
import { resolvePostOgImageUrl } from "../utils/ogpImage";
import { getAdjacentPosts } from "../utils/postNavigation";
import { getPostsBaseDir } from "../utils/ssrHtml";

const router = express.Router();

// レート制限超過時は記事自体は返却しつつアクセス計測のみスキップする
const accessLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 100,
  validate: { trustProxy: false },
  keyGenerator: (req) => ipKeyGenerator(req.ip || ""),
  handler: (_req, res, next) => {
    res.locals.skipAccessLogging = true;
    next();
  },
  skip: (req) => {
    const ua = req.headers["user-agent"] || "";
    return isBotUserAgent(ua);
  },
});

router.get(
  "/:id",
  accessLimiter,
  async (req: express.Request, res: express.Response) => {
    const id = String(req.params.id).trim();
    const filePath = path.resolve(getPostsBaseDir(), id, `${id}.md`);
    const sql = `
    SELECT
      a.TITLE,
      b.NAME AS CATEGORY_NAME,
      c.TAGS_NAME,
      COALESCE(NULLIF(TRIM(a.EXCERPT), ''), a.MAIN_TEXT) AS EXCERPT,
      STRFTIME('%Y/%m/%d', a.UPDATE_DATE) AS UPDATE_DATE,
      COALESCE(a.UPDATE_DATE, a.CREATE_DATE) AS UPDATE_DATE_RAW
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

      const postMetaData = await fetchAll<PublicPostDetailRow>(sql, [id]);

      if (!postMetaData || postMetaData.length === 0) {
        return res.status(404).json({ error: "記事が見つかりません（DB）" });
      }

      const content = await readFile(filePath, "utf8");
      const post = postMetaData[0];

      // ボットおよびレート制限超過を除外してアクセスログを記録（生IP・生UAは保存しない）
      const userAgent =
        typeof req.headers["user-agent"] === "string"
          ? req.headers["user-agent"]
          : "";
      const shouldSkipLogging =
        Boolean(res.locals.skipAccessLogging) || isBotUserAgent(userAgent);

      if (!shouldSkipLogging) {
        try {
          await ensureAnalyticsSchema();
          const accessDate = getJstDateString();
          const visitorHash = createVisitorHash(
            req.ip || "",
            userAgent,
            accessDate
          );

          const pageReferrerHeader = req.headers["x-page-referrer"];
          const rawReferrer =
            typeof pageReferrerHeader === "string"
              ? pageReferrerHeader
              : typeof req.headers.referer === "string"
                ? req.headers.referer
                : undefined;

          const referrerHost = normalizeReferrerHost(rawReferrer);
          const deviceType = detectDeviceType(userAgent);

          const accessSql = `
            INSERT INTO ACCESS_LOGS_DAILY (
              POST_ID,
              USER_AGENT,
              IP_ADDRESS,
              ACCESS_DATE,
              VISITOR_HASH,
              REFERRER_HOST,
              DEVICE_TYPE
            ) VALUES (
              ?, NULL, NULL, ?, ?, ?, ?
            )
          `;
          await execute(accessSql, [
            id,
            accessDate,
            visitorHash,
            referrerHost,
            deviceType,
          ]);
        } catch (logErr) {
          console.error("アクセスログ記録エラー:", logErr);
        }
      }

      const postIdNum = Number(id);
      const [adjacentPosts, ogImageInfo] = await Promise.all([
        getAdjacentPosts(postIdNum),
        resolvePostOgImageUrl({
          postId: postIdNum,
          title: post.TITLE,
          categoryName: post.CATEGORY_NAME,
          updateDate: post.UPDATE_DATE_RAW,
        }),
      ]);

      res.set("Cache-Control", "no-store");
      return res.json({
        title: post.TITLE,
        category: post.CATEGORY_NAME,
        tags: post.TAGS_NAME ? post.TAGS_NAME.split(",") : [],
        excerpt: post.EXCERPT,
        updateDate: post.UPDATE_DATE,
        content,
        adjacentPosts,
        hasCoverImage: ogImageInfo.hasCoverImage,
        ogImageUrl: ogImageInfo.ogImageUrl,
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
