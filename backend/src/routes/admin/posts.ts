import express from "express";
import { execute, fetchAll, fetchOne } from "../../db";
import {
  ensurePreviewTokensTable,
  ensureScheduledPostColumn,
} from "../../db/migrations";
import { verifyToken } from "../../middleware/authMiddleware";
import { AdminPostListRow, CountRow } from "../../types/db";
import { formatJstIso } from "../../utils/scheduledPosts";
import { createTags } from "../../utils/tagList";

const router = express.Router();

router.get("/", verifyToken, async (req, res) => {
  const page = parseInt(req.query.page as string, 10) || 1;
  const limit = parseInt(req.query.limit as string, 10) || 20;
  const offset = (page - 1) * limit;
  try {
    await ensureScheduledPostColumn();
    // 記事一覧を取得する
    const sql = `
      SELECT
        a.ID,
        b.NAME AS CATEGORY,
        a.TITLE,
        STRFTIME('%Y/%m/%d', a.CREATE_DATE) AS CREATE_DATE,
        STRFTIME('%Y/%m/%d', a.UPDATE_DATE) AS UPDATE_DATE,
        CASE a.STATUS
          WHEN 'released' THEN TRUE
          ELSE FALSE
        END AS STATUS,
        a.STATUS AS RAW_STATUS,
        a.SCHEDULED_AT AS SCHEDULED_AT
      FROM
        POSTS a
      LEFT JOIN CATEGORIES b
        ON a.CATEGORY_ID = b.ID
      ORDER BY
        a.UPDATE_DATE DESC
      LIMIT
        ?
      OFFSET
        ?
    `;
    const posts = await fetchAll<AdminPostListRow>(sql, [limit, offset]);

    // 総記事数を取得
    const countResult = await fetchOne<CountRow>(
      "SELECT COUNT(*) AS COUNTA FROM POSTS"
    );
    const totalPages = Math.ceil((countResult?.COUNTA ?? 0) / limit);

    res.status(200).json({ posts, totalPages });
  } catch (error) {
    console.error("管理記事一覧取得エラー:", error);
    res.status(500).json({ error: "記事の取得に失敗しました" });
  }
});

router.put("/:id", verifyToken, async (req, res) => {
  const id = String(req.params.id);
  const { isPublished } = req.body;

  if (typeof isPublished !== "boolean") {
    return res.status(400).json({ error: "Boolean型以外が渡されました" });
  }

  try {
    await ensureScheduledPostColumn();
    await ensurePreviewTokensTable();

    const status = isPublished ? "released" : "draft";
    const sql = `
      UPDATE
        POSTS
      SET
        STATUS = ?,
        SCHEDULED_AT = NULL,
        UPDATE_DATE = CURRENT_TIMESTAMP
      WHERE
        ID = ?
    `;

    await execute(sql, [status, id]);

    if (status === "released") {
      await execute(
        `
        UPDATE POST_PREVIEW_TOKENS
        SET REVOKED_AT = ?
        WHERE POST_ID = ? AND REVOKED_AT IS NULL
        `,
        [formatJstIso(), id]
      );
      await createTags();
    }

    res.status(200).json({ message: "更新成功", id, status, scheduled_at: null });
  } catch (error) {
    console.error("ステータス更新エラー:", error);
    res.status(500).json({ error: "ステータス更新失敗" });
  }
});

export default router;
