import express from "express";
import * as fsSync from "fs";
import * as fs from "fs/promises";
import path from "path";
import removeMarkdown from "remove-markdown";
import { execute, fetchOne } from "../../db";
import { ensurePostExcerptColumn } from "../../db/migrations";
import { verifyToken } from "../../middleware/authMiddleware";
import { CategoryNameEnRow, EditPostRow } from "../../types/db";
import {
  getPostDirPath,
  getPostImageFilenames,
  truncateStringToBytes,
} from "../../utils/postFiles";
import { createTags } from "../../utils/tagList";

const router = express.Router();
const MAX_EXCERPT_LENGTH = 120;

router.get("/:id/edit", verifyToken, async (req, res) => {
  const postId = String(req.params.id);

  try {
    await ensurePostExcerptColumn();

    const sql = `
      SELECT
        a.ID AS ID,
        a.TITLE AS TITLE,
        a.CATEGORY_ID AS CATEGORY_ID,
        a.EXCERPT AS EXCERPT,
        a.STATUS AS STATUS,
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
  const { process_type, id, title, main_text, category, tags, excerpt } =
    req.body;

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

  // postsテーブルを追加・更新する
  try {
    await ensurePostExcerptColumn();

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

    const status = process_type === "publish" ? "released" : "draft";
    const slug = `${categoryRow.NAME_EN}/${id}`;
    const abridgementMain = truncateStringToBytes(
      removeMarkdown(String(main_text ?? "")),
      300
    );

    const sql = `
      INSERT INTO POSTS(
        ID, CATEGORY_ID, TITLE,
        SLUG, MAIN_TEXT, EXCERPT, STATUS,
        CREATE_DATE, UPDATE_DATE
      ) VALUES (
        ?, ?, ?,
        ?, ?, ?, ?,
        CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
      )
      ON CONFLICT(ID) DO UPDATE SET
        CATEGORY_ID = ?,
        TITLE = ?,
        SLUG = ?,
        MAIN_TEXT = ?,
        EXCERPT = ?,
        STATUS = ?,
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
      category,
      title,
      slug,
      abridgementMain,
      normalizedExcerpt,
      status,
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

    // tags.jsonを作成する処理
    if (status === "released") {
      await createTags();
    }

    res.status(200).json({ success: true });
  } catch (error) {
    console.error("記事保存エラー:", error);
    res.status(500).json({ error: "記事の保存に失敗しました" });
  }
});

router.delete("/:id", verifyToken, async (req, res) => {
  const id = String(req.params.id);

  try {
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
