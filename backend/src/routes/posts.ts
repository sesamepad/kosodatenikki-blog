import express from "express";
import { fetchAll, fetchOne, SqlParam } from "../db";
import { ensurePostExcerptColumn } from "../db/migrations";
import { CountRow, PublicPostSummaryRow } from "../types/db";
import {
  MAX_SEARCH_QUERY_LENGTH,
  parseSearchTerms,
  searchReleasedPosts,
} from "../utils/postSearch";

const router = express.Router();

router.get("/", async (req: express.Request, res: express.Response) => {
  const tag = req.query.tag as string | undefined;
  const category = req.query.category as string | undefined;
  const rawQuery =
    typeof req.query.q === "string" ? req.query.q : undefined;
  const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
  const limit = 20;
  const offset = (page - 1) * limit;

  try {
    // キーワード検索（q パラメータ指定時）
    if (rawQuery !== undefined) {
      const parsed = parseSearchTerms(rawQuery);
      if (parsed.tooLong) {
        return res.status(400).json({
          error: `検索キーワードは${MAX_SEARCH_QUERY_LENGTH}文字以内で入力してください。`,
        });
      }

      const result = await searchReleasedPosts(rawQuery, page, limit);
      res.set("Cache-Control", "no-store");
      return res.json(result);
    }

    await ensurePostExcerptColumn();

    let filterJoins = "";
    const filterParams: SqlParam[] = [];

    if (tag) {
      filterJoins += `
        INNER JOIN POST_TAGS pt
          ON a.ID = pt.POST_ID
        INNER JOIN TAGS t
          ON pt.TAG_ID = t.ID
            AND t.NAME = ?
      `;
      filterParams.push(tag.trim());
    }

    if (category) {
      filterJoins += `
        INNER JOIN CATEGORIES cate
          ON a.CATEGORY_ID = cate.ID
            AND cate.NAME = ?
      `;
      filterParams.push(category.trim());
    }

    // 先にインデックスを活用して対象20件のみ絞り込み、タグ集約は20件分だけ実行する
    const sql = `
      WITH paged_posts AS (
        SELECT
          a.ID,
          a.CATEGORY_ID,
          a.TITLE,
          a.SLUG,
          a.MAIN_TEXT,
          a.EXCERPT,
          a.CREATE_DATE
        FROM
          POSTS a
        ${filterJoins}
        WHERE
          a.STATUS = 'released'
        ORDER BY
          a.CREATE_DATE DESC
        LIMIT ?
        OFFSET ?
      )
      SELECT
        p.ID,
        p.TITLE,
        p.SLUG,
        b.NAME AS CATEGORY_NAME,
        (
          SELECT
            GROUP_CONCAT(e.NAME, ',')
          FROM
            POST_TAGS d
          JOIN TAGS e
            ON d.TAG_ID = e.ID
          WHERE
            d.POST_ID = p.ID
        ) AS TAGS_NAME,
        COALESCE(NULLIF(TRIM(p.EXCERPT), ''), p.MAIN_TEXT) AS MAIN_TEXT,
        STRFTIME('%Y/%m/%d', p.CREATE_DATE) AS CREATE_DATE
      FROM
        paged_posts p
      LEFT JOIN CATEGORIES b
        ON p.CATEGORY_ID = b.ID
      ORDER BY
        p.CREATE_DATE DESC
    `;

    const posts = await fetchAll<PublicPostSummaryRow>(sql, [
      ...filterParams,
      limit,
      offset,
    ]);

    const countSql = `
      SELECT
        COUNT(*) AS COUNTA
      FROM
        POSTS a
      ${filterJoins}
      WHERE
        a.STATUS = 'released'
    `;

    const countResult = await fetchOne<CountRow>(countSql, filterParams);
    const totalPosts = countResult?.COUNTA ?? 0;

    // 公開記事が0件または存在しないカテゴリ指定時は 404 を返す（空カテゴリを200で残さない）
    if (category && category.trim().length > 0 && totalPosts === 0) {
      res.set("Cache-Control", "no-store");
      return res.status(404).json({
        error: "指定されたカテゴリは見つかりませんでした。",
        posts: [],
        totalPages: 0,
      });
    }

    const totalPages = Math.ceil(totalPosts / limit);

    res.set("Cache-Control", "public, max-age=60");
    res.json({ posts, totalPages });
  } catch (err) {
    console.error("DB SELECT error:", err);
    res.status(500).json({ error: "データの取得に失敗しました。" });
  }
});

export default router;
