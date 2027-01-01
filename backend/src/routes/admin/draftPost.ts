import express from "express";
import * as fsSync from "fs";
import * as fs from "fs/promises";
import path from "path";
import removeMarkdown from "remove-markdown";
import { execute, fetchOne } from "../../db";
import {
  ensurePostExcerptColumn,
  ensurePreviewTokensTable,
  ensureScheduledPostColumn,
} from "../../db/migrations";
import { verifyToken } from "../../middleware/authMiddleware";
import { CategoryNameEnRow, EditPostRow } from "../../types/db";
import {
  getPostDirPath,
  getPostImageFilenames,
  truncateStringToBytes,
} from "../../utils/postFiles";
import {
  formatJstIso,
  parseJstDateTimeInput,
} from "../../utils/scheduledPosts";
import { createTags } from "../../utils/tagList";

const router = express.Router();
const MAX_EXCERPT_LENGTH = 120;

router.get("/:id/edit", verifyToken, async (req, res) => {
  const postId = String(req.params.id);

  try {
    await ensurePostExcerptColumn();
    await ensureScheduledPostColumn();

    const sql = `
      SELECT
        a.ID AS ID,
        a.TITLE AS TITLE,
        a.CATEGORY_ID AS CATEGORY_ID,
        a.EXCERPT AS EXCERPT,
        a.STATUS AS STATUS,
        a.SCHEDULED_AT AS SCHEDULED_AT,
        GROUP_CONCAT(b.TAG_ID, ',') AS TAG_IDS,
        STRFTIME('%Y/%m/%d', a.UPDATE_DATE) AS UPDATE_DATE
      FROM (
        SELECT * FROM POSTS WHERE ID = ?
      ) a
      LEFT JOIN POST_TAGS b
        ON a.ID = b.POST_ID
    `;
    const post = await fetchOne<EditPostRow>(sql, [postId]);

    if (!post || post.ID === null) {
      return res.status(404).json({ error: "記事が見つかりません" });
    }

    // tag_idsを配列に変換
    const tagIds = post.TAG_IDS
      ? post.TAG_IDS.split(",").map((tagId) => Number(tagId))
      : [];

    // markdown読み込み
    const baseDir = getPostDirPath(postId);
    const markdownPath = path.join(baseDir, `${postId}.md`);
    const markdown = fsSync.existsSync(markdownPath)
      ? fsSync.readFileSync(markdownPath, "utf8")
      : "";

    const imageList = getPostImageFilenames(baseDir);

    res.json({
      id: post.ID,
      title: post.TITLE,
      category_id: post.CATEGORY_ID,
      excerpt: post.EXCERPT ?? "",
      status: post.STATUS ?? "draft",
      scheduled_at: post.SCHEDULED_AT ?? null,
      tag_ids: tagIds,
      markdown,
      image_paths: imageList,
      update_date: post.UPDATE_DATE,
    });
  } catch (err) {
    console.error("記事取得エラー:", err);
    res.status(500).json({ error: "記事取得に失敗しました" });
  }
});

router.post("/", verifyToken, async (req, res) => {
  const {
    process_type,
    id,
    title,
    main_text,
    category,
    tags,
    excerpt,
    scheduled_at,
  } = req.body;

  // 抜粋文の正規化・文字数チェック（空文字の場合は NULL にして自動フォールバック）
  let normalizedExcerpt: string | null = null;
  if (typeof excerpt === "string") {
    const trimmed = excerpt.trim();
    if (trimmed.length > 0) {
      if ([...trimmed].length > MAX_EXCERPT_LENGTH) {
        return res.status(400).json({
          error: `抜粋文は${MAX_EXCERPT_LENGTH}文字以内で入力してください`,
        });
      }
      normalizedExcerpt = trimmed;
    }
  }

  // 予約投稿時の公開予定日時（JST）バリデーション（過去・現在日時はエラー）
  let status: "released" | "scheduled" | "draft" = "draft";
  let normalizedScheduledAt: string | null = null;

  if (process_type === "publish") {
    status = "released";
    normalizedScheduledAt = null;
  } else if (process_type === "schedule") {
    const parsed = parseJstDateTimeInput(scheduled_at);
    if (!parsed) {
      return res.status(400).json({
        error: "公開予定日時を正しい形式（JST）で入力してください",
      });
    }
    if (parsed.epochMs <= Date.now()) {
      return res.status(400).json({
        error: "公開予定日時は現在時刻（JST）より未来の日時を指定してください",
      });
    }
    status = "scheduled";
    normalizedScheduledAt = parsed.jstIso;
  } else {
    status = "draft";
    normalizedScheduledAt = null;
  }

  // postsテーブルを追加・更新する
  try {
    await ensurePostExcerptColumn();
    await ensureScheduledPostColumn();
    await ensurePreviewTokensTable();

    // SLUGを取得するためにカテゴリ名を取得する
    const categoryRow = await fetchOne<CategoryNameEnRow>(
      "SELECT NAME_EN FROM CATEGORIES WHERE ID = ?",
      [category]
    );
    if (!categoryRow) {
      return res
        .status(400)
        .json({ error: "指定されたカテゴリが見つかりません" });
    }

    const slug = `${categoryRow.NAME_EN}/${id}`;
    const abridgementMain = truncateStringToBytes(
      removeMarkdown(String(main_text ?? "")),
      300
    );

    const sql = `
      INSERT INTO POSTS(
        ID, CATEGORY_ID, TITLE,
        SLUG, MAIN_TEXT, EXCERPT, STATUS, SCHEDULED_AT,
        CREATE_DATE, UPDATE_DATE
      ) VALUES (
        ?, ?, ?,
        ?, ?, ?, ?, ?,
        CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
      )
      ON CONFLICT(ID) DO UPDATE SET
        CATEGORY_ID = ?,
        TITLE = ?,
        SLUG = ?,
        MAIN_TEXT = ?,
        EXCERPT = ?,
        STATUS = ?,
        SCHEDULED_AT = ?,
        UPDATE_DATE = CURRENT_TIMESTAMP
    `;
    await execute(sql, [
      id,
      category,
      title,
      slug,
      abridgementMain,
      normalizedExcerpt,
      status,
      normalizedScheduledAt,
      category,
      title,
      slug,
      abridgementMain,
      normalizedExcerpt,
      status,
      normalizedScheduledAt,
    ]);

    // タグは削除して入れ直す
    await execute("DELETE FROM POST_TAGS WHERE POST_ID = ?", [id]);
    const tagList: number[] = Array.isArray(tags) ? tags : [];
    for (const tag of tagList) {
      const updateSql = `
        INSERT INTO POST_TAGS (
          POST_ID, TAG_ID
        ) VALUES (
          ?, ?
        ) ON CONFLICT(POST_ID, TAG_ID) DO NOTHING
      `;
      await execute(updateSql, [id, tag]);
    }

    // マークダウンの上書きを行う
    const markdownPath = path.join(getPostDirPath(id), `${id}.md`);
    await fs.mkdir(path.dirname(markdownPath), { recursive: true });
    await fs.writeFile(markdownPath, String(main_text ?? ""), "utf-8");

    // 公開時は有効な下書きプレビューリンクを自動失効させ、tags.json を更新する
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

    res.status(200).json({
      success: true,
      status,
      scheduled_at: normalizedScheduledAt,
    });
  } catch (error) {
    console.error("記事保存エラー:", error);
    res.status(500).json({ error: "記事の保存に失敗しました" });
  }
});

// 予約投稿の取消（通常の下書きへ戻す）
router.post("/:id/cancel-schedule", verifyToken, async (req, res) => {
  const id = String(req.params.id);

  try {
    await ensureScheduledPostColumn();
    const existing = await fetchOne<{ ID: number; STATUS: string }>(
      "SELECT ID, STATUS FROM POSTS WHERE ID = ?",
      [id]
    );
    if (!existing) {
      return res.status(404).json({ error: "記事が見つかりません" });
    }
    if (existing.STATUS !== "scheduled") {
      return res
        .status(400)
        .json({ error: "この記事は予約投稿状態ではありません" });
    }

    await execute(
      `
      UPDATE POSTS
      SET
        STATUS = 'draft',
        SCHEDULED_AT = NULL,
        UPDATE_DATE = CURRENT_TIMESTAMP
      WHERE ID = ? AND STATUS = 'scheduled'
      `,
      [id]
    );

    res.status(200).json({
      success: true,
      status: "draft",
      scheduled_at: null,
    });
  } catch (error) {
    console.error("予約取消エラー:", error);
    res.status(500).json({ error: "予約の取消に失敗しました" });
  }
});

router.delete("/:id", verifyToken, async (req, res) => {
  const id = String(req.params.id);

  try {
    await ensurePreviewTokensTable();
    // プレビュートークンを削除
    await execute("DELETE FROM POST_PREVIEW_TOKENS WHERE POST_ID = ?", [id]);
    // POST_TAGSテーブルから削除
    await execute("DELETE FROM POST_TAGS WHERE POST_ID = ?", [id]);
    // POSTテーブルから削除
    await execute("DELETE FROM POSTS WHERE ID = ?", [id]);
    // ディレクトリごと抹消
    const dirPath = getPostDirPath(id);
    await fs.rm(dirPath, { recursive: true, force: true });

    res.status(200).json({ success: true });
  } catch (error) {
    console.error("記事削除エラー:", error);
    res.status(500).json({ error: "記事の削除に失敗しました" });
  }
});

export default router;
