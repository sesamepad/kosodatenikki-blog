import { fetchAll } from "../db";
import { ensurePostExcerptColumn } from "../db/migrations";
import { RelationPostRow } from "../types/db";

export const RELATED_POSTS_WEIGHTS = {
  sharedTag: 10, // 共通タグ1つにつき +10（共通タグあり記事を確実に優先）
  sameCategory: 6, // 同カテゴリ +6（共通タグ0件でも同カテゴリを優先）
  recency30Days: 3, // 公開/更新から30日以内 +3
  recency90Days: 2, // 90日以内 +2
  recency365Days: 1, // 365日以内 +1
} as const;

type ScoredRelatedRow = RelationPostRow & {
  shared_tag_count: number;
  same_category: number;
  recency_score: number;
  total_score: number;
};

/**
 * 関連記事をスコアリングにより選定して返す。
 * スコア = 共通タグ数 * 10 + 同カテゴリ * 6 + 新しさボーナス（最大3点）
 * - 共通タグ1つ（10点）> 同カテゴリ(6点) + 最新ボーナス(3点) = 9点 のため、
 *   共通タグのある記事が、共通タグのない記事より常に優先される。
 * - 自記事・下書き・非公開は除外。
 * - 全公開記事を候補とするため、同カテゴリや共通タグが不足する場合も
 *   他の公開記事（新着順）で自動補完され、公開記事が十分あれば 0 件にならない。
 */
export async function getScoredRelatedPosts(
  postId: number,
  limit = 4
): Promise<RelationPostRow[]> {
  if (!Number.isInteger(postId) || postId <= 0) {
    return [];
  }

  await ensurePostExcerptColumn();

  const sql = `
    WITH target_post AS (
      SELECT ID, CATEGORY_ID
      FROM POSTS
      WHERE ID = ?
    ),
    target_tags AS (
      SELECT TAG_ID
      FROM POST_TAGS
      WHERE POST_ID = ?
    ),
    scored_candidates AS (
      SELECT
        a.ID AS id,
        a.TITLE AS title,
        COALESCE(NULLIF(TRIM(a.EXCERPT), ''), a.MAIN_TEXT) AS main_text,
        c.NAME AS category_name,
        a.CREATE_DATE AS create_date,
        (
          SELECT COUNT(*)
          FROM POST_TAGS pt
          JOIN target_tags tt ON pt.TAG_ID = tt.TAG_ID
          WHERE pt.POST_ID = a.ID
        ) AS shared_tag_count,
        CASE
          WHEN a.CATEGORY_ID = (SELECT CATEGORY_ID FROM target_post) THEN 1
          ELSE 0
        END AS same_category,
        CASE
          WHEN COALESCE(a.UPDATE_DATE, a.CREATE_DATE) >= DATETIME('now', '-30 days') THEN ${RELATED_POSTS_WEIGHTS.recency30Days}
          WHEN COALESCE(a.UPDATE_DATE, a.CREATE_DATE) >= DATETIME('now', '-90 days') THEN ${RELATED_POSTS_WEIGHTS.recency90Days}
          WHEN COALESCE(a.UPDATE_DATE, a.CREATE_DATE) >= DATETIME('now', '-365 days') THEN ${RELATED_POSTS_WEIGHTS.recency365Days}
          ELSE 0
        END AS recency_score
      FROM
        POSTS a
      JOIN CATEGORIES c
        ON a.CATEGORY_ID = c.ID
      WHERE
        a.STATUS = 'released'
        AND a.ID != ?
    )
    SELECT
      id,
      title,
      main_text,
      category_name,
      shared_tag_count,
      same_category,
      recency_score,
      (
        shared_tag_count * ${RELATED_POSTS_WEIGHTS.sharedTag}
        + same_category * ${RELATED_POSTS_WEIGHTS.sameCategory}
        + recency_score
      ) AS total_score
    FROM
      scored_candidates
    ORDER BY
      total_score DESC,
      shared_tag_count DESC,
      same_category DESC,
      create_date DESC,
      id DESC
    LIMIT ?
  `;

  const rows = await fetchAll<ScoredRelatedRow>(sql, [
    postId,
    postId,
    postId,
    limit,
  ]);

  return rows.map(({ id, title, main_text, category_name }) => ({
    id,
    title,
    main_text,
    category_name,
  }));
}
