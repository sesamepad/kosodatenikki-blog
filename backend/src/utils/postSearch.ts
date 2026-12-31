import fs from "fs/promises";
import path from "path";
import removeMarkdown from "remove-markdown";
import { fetchAll, SqlParam } from "../db";
import { ensurePostExcerptColumn } from "../db/migrations";
import { PublicPostSummaryRow } from "../types/db";
import { getPostsBaseDir } from "./ssrHtml";

export const MAX_SEARCH_QUERY_LENGTH = 100;
export const MAX_SEARCH_TERMS = 5;

type SearchCandidateRow = PublicPostSummaryRow & {
  RAW_EXCERPT: string;
  RAW_MAIN_TEXT: string;
  SORT_CREATE_DATE: string;
};

type CachedBodyEntry = {
  mtimeMs: number;
  plainLower: string;
};

const bodyCache = new Map<number, CachedBodyEntry>();

/**
 * SQLite の LIKE 演算子（ESCAPE '\' 指定時）向けにワイルドカード文字をエスケープする。
 */
export function escapeSqlLikePattern(raw: string): string {
  return raw.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}

/**
 * 検索クエリを正規化し、AND 検索用のキーワード配列（最大 MAX_SEARCH_TERMS 語）へ分割する。
 */
export function parseSearchTerms(rawQuery: string): {
  normalizedQuery: string;
  terms: string[];
  tooLong: boolean;
} {
  const normalizedQuery = rawQuery.replace(/\u3000/g, " ").trim();
  if ([...normalizedQuery].length > MAX_SEARCH_QUERY_LENGTH) {
    return { normalizedQuery, terms: [], tooLong: true };
  }
  if (!normalizedQuery) {
    return { normalizedQuery: "", terms: [], tooLong: false };
  }

  const terms = normalizedQuery
    .split(/\s+/)
    .map((term) => term.trim())
    .filter((term) => term.length > 0)
    .slice(0, MAX_SEARCH_TERMS);

  return { normalizedQuery, terms, tooLong: false };
}

async function getPlainBodyLower(postId: number): Promise<string> {
  const filePath = path.resolve(
    getPostsBaseDir(),
    String(postId),
    `${postId}.md`
  );

  try {
    const stat = await fs.stat(filePath);
    const cached = bodyCache.get(postId);
    if (cached && cached.mtimeMs === stat.mtimeMs) {
      return cached.plainLower;
    }

    const rawMarkdown = await fs.readFile(filePath, "utf8");
    // Markdown 記法を除去したプレーンテキストで検索（見出し記号や画像ファイル名等のノイズを抑止）
    const plainLower = removeMarkdown(rawMarkdown).toLowerCase();
    bodyCache.set(postId, { mtimeMs: stat.mtimeMs, plainLower });
    return plainLower;
  } catch {
    return "";
  }
}

export type SearchPostsResult = {
  posts: PublicPostSummaryRow[];
  totalPages: number;
  totalCount: number;
  query: string;
};

/**
 * 公開記事（STATUS = 'released'）のみを対象に、タイトル・抜粋・本文（Markdown 記法除去済み）を
 * キーワード AND 検索し、新着順（CREATE_DATE DESC, ID DESC）でページネーション返却する。
 * DB カラム検索にはワイルドカードエスケープ済みのパラメータバインド LIKE を使用する。
 */
export async function searchReleasedPosts(
  rawQuery: string,
  page: number,
  limit = 20
): Promise<SearchPostsResult> {
  const { normalizedQuery, terms } = parseSearchTerms(rawQuery);
  if (terms.length === 0) {
    return { posts: [], totalPages: 0, totalCount: 0, query: "" };
  }

  await ensurePostExcerptColumn();

  // 1. SQLite のパラメータバインド LIKE（ESCAPE '\'）でタイトル・抜粋に全語一致する公開記事IDを取得
  const likeClauses = terms.map(
    () =>
      "(LOWER(a.TITLE) LIKE ? ESCAPE '\\' OR LOWER(COALESCE(a.EXCERPT, '')) LIKE ? ESCAPE '\\' OR LOWER(a.MAIN_TEXT) LIKE ? ESCAPE '\\')"
  );
  const likeParams: SqlParam[] = [];
  for (const term of terms) {
    const pattern = `%${escapeSqlLikePattern(term.toLowerCase())}%`;
    likeParams.push(pattern, pattern, pattern);
  }

  const dbMatchedRows = await fetchAll<{ ID: number }>(
    `
    SELECT a.ID
    FROM POSTS a
    WHERE a.STATUS = 'released'
      AND ${likeClauses.join(" AND ")}
    `,
    likeParams
  );
  const dbMatchedIds = new Set(dbMatchedRows.map((row) => row.ID));

  // 2. 公開記事全体から本文ファイル（Markdown 除去済み）も含めて全語 AND 一致を判定
  const releasedCandidates = await fetchAll<SearchCandidateRow>(`
    SELECT
      p.ID,
      p.TITLE,
      p.SLUG,
      b.NAME AS CATEGORY_NAME,
      (
        SELECT GROUP_CONCAT(e.NAME, ',')
        FROM POST_TAGS d
        JOIN TAGS e ON d.TAG_ID = e.ID
        WHERE d.POST_ID = p.ID
      ) AS TAGS_NAME,
      COALESCE(NULLIF(TRIM(p.EXCERPT), ''), p.MAIN_TEXT) AS MAIN_TEXT,
      COALESCE(p.EXCERPT, '') AS RAW_EXCERPT,
      p.MAIN_TEXT AS RAW_MAIN_TEXT,
      STRFTIME('%Y/%m/%d', p.CREATE_DATE) AS CREATE_DATE,
      p.CREATE_DATE AS SORT_CREATE_DATE
    FROM
      POSTS p
    LEFT JOIN CATEGORIES b
      ON p.CATEGORY_ID = b.ID
    WHERE
      p.STATUS = 'released'
    ORDER BY
      p.CREATE_DATE DESC, p.ID DESC
  `);

  const lowerTerms = terms.map((t) => t.toLowerCase());
  const matched: PublicPostSummaryRow[] = [];

  for (const row of releasedCandidates) {
    let isMatch = dbMatchedIds.has(row.ID);
    if (!isMatch) {
      const dbTextLower = `${row.TITLE}\n${row.RAW_EXCERPT}\n${row.RAW_MAIN_TEXT}`.toLowerCase();
      const plainBodyLower = await getPlainBodyLower(row.ID);
      const combinedLower = `${dbTextLower}\n${plainBodyLower}`;
      isMatch = lowerTerms.every((term) => combinedLower.includes(term));
    }

    if (isMatch) {
      matched.push({
        ID: row.ID,
        TITLE: row.TITLE,
        SLUG: row.SLUG,
        CATEGORY_NAME: row.CATEGORY_NAME,
        TAGS_NAME: row.TAGS_NAME,
        MAIN_TEXT: row.MAIN_TEXT,
        CREATE_DATE: row.CREATE_DATE,
      });
    }
  }

  const safePage = Math.max(1, page);
  const totalCount = matched.length;
  const totalPages = Math.ceil(totalCount / limit);
  const offset = (safePage - 1) * limit;
  const pagedPosts = matched.slice(offset, offset + limit);

  return {
    posts: pagedPosts,
    totalPages,
    totalCount,
    query: normalizedQuery,
  };
}
