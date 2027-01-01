import express from "express";
import fs from "fs/promises";
import path from "path";
import { execute, fetchAll } from "../../db";
import {
  ensurePreviewTokensTable,
  ensureScheduledPostColumn,
} from "../../db/migrations";
import { verifyToken } from "../../middleware/authMiddleware";
import { DraftListRow } from "../../types/db";
import { getPostDirPath } from "../../utils/postFiles";

const router = express.Router();

// 下書き・予約投稿記事一覧取得API
router.get("/", verifyToken, async (_req, res) => {
  try {
    await ensureScheduledPostColumn();
    const sql = `
      SELECT
        ID,
        TITLE,
        STATUS,
        SCHEDULED_AT,
        STRFTIME('%Y/%m/%d', UPDATE_DATE) AS UPDATE_DATE
      FROM
        POSTS
      WHERE
        STATUS IN ('draft', 'scheduled')
      ORDER BY
        CASE WHEN STATUS = 'scheduled' THEN 0 ELSE 1 END ASC,
        CASE WHEN STATUS = 'scheduled' THEN SCHEDULED_AT ELSE NULL END ASC,
        UPDATE_DATE DESC,
        ID DESC
    `;
    const rows = await fetchAll<DraftListRow>(sql);
    res.json(rows);
  } catch (error) {
    console.error("下書き記事取得エラー:", error);
    res.status(500).json({ error: "下書き記事の取得に失敗しました" });
  }
});

// 下書き記事削除API
router.delete("/:id", verifyToken, async (req, res) => {
  const id = String(req.params.id);
  try {
    await ensurePreviewTokensTable();
    // プレビュートークンを削除
    await execute("DELETE FROM POST_PREVIEW_TOKENS WHERE POST_ID = ?", [id]);

    // DB(POST_TAGS)から削除
    await execute("DELETE FROM POST_TAGS WHERE POST_ID = ?", [id]);

    // DB(POSTS)から削除
    await execute("DELETE FROM POSTS WHERE ID = ?", [id]);

    // ファイルシステムの削除処理（ファイル不存在でもエラーにしない）
    const markdownPath = path.join(getPostDirPath(id), `${id}.md`);
    try {
      await fs.rm(markdownPath, { recursive: true, force: true });
      console.log(`ファイル削除成功: ${markdownPath}`);
    } catch (err) {
      console.warn(`ファイル削除失敗: ${markdownPath}`, err);
    }

    res.json({ message: "削除成功" });
  } catch (error) {
    console.error("削除エラー:", error);
    res.status(500).json({ error: "削除に失敗しました" });
  }
});

export default router;
