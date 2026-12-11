import express from "express";
import { fetchAll, SqlParam } from "../db";
import { ensurePostExcerptColumn } from "../db/migrations";
import { RelationPostRow } from "../types/db";

const router = express.Router();

router.get("/", async (req: express.Request, res: express.Response) => {
  const id = req.query.id as string | undefined;

  try {
    await ensurePostExcerptColumn();

    const postId = id?.trim();
    const sql = `
      SELECT
        a.ID AS id,
        a.TITLE AS title,
        COALESCE(NULLIF(TRIM(a.EXCERPT), ''), a.MAIN_TEXT) AS main_text,
        c.NAME AS category_name
      FROM
        POSTS a
      JOIN CATEGORIES c
        ON a.CATEGORY_ID = c.ID
      WHERE
        a.STATUS = 'released'
        AND a.CATEGORY_ID = (SELECT CATEGORY_ID FROM POSTS WHERE ID = ?)
        AND a.ID != ?
      ORDER BY
        COALESCE(
          (
            SELECT
              SUM(at.ACCESS_COUNT)
            FROM
              ACCESS_TOTALS at
            WHERE
              at.POST_ID = a.ID
              AND at.ACCESS_DATE >= DATE('now', '-7 days')
          ),
          0
        ) ASC,
        a.UPDATE_DATE DESC
      LIMIT 4
    `;
    const params: SqlParam[] = [postId, postId];
    const relationPosts = await fetchAll<RelationPostRow>(sql, params);
    res.set("Cache-Control", "public, max-age=60");
    res.json(relationPosts);
  } catch (error) {
    console.error("DB SELECT error:", error);
    res.status(500).json({ error: "関連記事のデータ取得に失敗しました" });
  }
});

export default router;
