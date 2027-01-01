import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { executeWithResult, fetchAll, fetchOne } from "../db";
import {
  ensurePostExcerptColumn,
  ensurePreviewTokensTable,
} from "../db/migrations";
import { hasPostCoverImage } from "./ogpImage";
import { formatJstIso } from "./scheduledPosts";
import { getPostsBaseDir, getSiteUrl } from "./ssrHtml";

export const PREVIEW_TOKEN_BYTES = 32; // 256 bit エントロピー（base64url で 43 文字）
export const DEFAULT_PREVIEW_EXPIRY_HOURS = 72; // 推奨デフォルト: 72 時間（3日）
export const MIN_PREVIEW_EXPIRY_HOURS = 1;
export const MAX_PREVIEW_EXPIRY_HOURS = 720; // 最大 30 日
export const PREVIEW_TOKEN_FORMAT_REGEX = /^[A-Za-z0-9_-]{32,128}$/;

export function hashPreviewToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken, "utf8").digest("hex");
}

export function generatePreviewToken(): {
  rawToken: string;
  tokenHash: string;
} {
  const rawToken = crypto
    .randomBytes(PREVIEW_TOKEN_BYTES)
    .toString("base64url");
  return {
    rawToken,
    tokenHash: hashPreviewToken(rawToken),
  };
}

export function isValidPreviewTokenFormat(rawToken: string): boolean {
  return PREVIEW_TOKEN_FORMAT_REGEX.test(rawToken);
}

export type PreviewTokenSummary = {
  id: number;
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
  status: "active" | "expired" | "revoked";
};

export type CreatedPreviewToken = {
  id: number;
  previewUrl: string;
  createdAt: string;
  expiresAt: string;
};

type PostStatusRow = {
  ID: number;
  STATUS: string;
};

type PreviewTokenRow = {
  ID: number;
  CREATED_AT: string;
  EXPIRES_AT: string;
  REVOKED_AT: string | null;
};

export async function createPreviewTokenForPost(
  postId: number,
  expiresInHours: number = DEFAULT_PREVIEW_EXPIRY_HOURS,
  now: Date = new Date()
): Promise<
  | { ok: true; token: CreatedPreviewToken }
  | { ok: false; statusCode: number; error: string }
> {
  if (!Number.isInteger(postId) || postId <= 0) {
    return { ok: false, statusCode: 400, error: "不正な記事IDです" };
  }

  const normalizedHours = Number(expiresInHours);
  if (
    !Number.isFinite(normalizedHours) ||
    !Number.isInteger(normalizedHours) ||
    normalizedHours < MIN_PREVIEW_EXPIRY_HOURS ||
    normalizedHours > MAX_PREVIEW_EXPIRY_HOURS
  ) {
    return {
      ok: false,
      statusCode: 400,
      error: `有効期限は ${MIN_PREVIEW_EXPIRY_HOURS}〜${MAX_PREVIEW_EXPIRY_HOURS} 時間（整数）で指定してください`,
    };
  }

  await ensurePreviewTokensTable();

  const post = await fetchOne<PostStatusRow>(
    "SELECT ID, STATUS FROM POSTS WHERE ID = ?",
    [postId]
  );

  if (!post) {
    return { ok: false, statusCode: 404, error: "記事が見つかりません" };
  }

  if (post.STATUS !== "draft" && post.STATUS !== "scheduled") {
    return {
      ok: false,
      statusCode: 400,
      error: "下書きまたは予約投稿の記事のみプレビューリンクを発行できます",
    };
  }

  const { rawToken, tokenHash } = generatePreviewToken();
  const createdAt = formatJstIso(now);
  const expiresAt = formatJstIso(
    new Date(now.getTime() + normalizedHours * 60 * 60 * 1000)
  );

  const insertResult = await executeWithResult(
    `
    INSERT INTO POST_PREVIEW_TOKENS (
      POST_ID, TOKEN_HASH, EXPIRES_AT, REVOKED_AT, CREATED_AT
    ) VALUES (
      ?, ?, ?, NULL, ?
    )
    `,
    [postId, tokenHash, expiresAt, createdAt]
  );

  const siteUrl = getSiteUrl();
  return {
    ok: true,
    token: {
      id: Number(insertResult.lastID ?? 0),
      previewUrl: `${siteUrl}/preview/${rawToken}`,
      createdAt,
      expiresAt,
    },
  };
}

export async function listPreviewTokensForPost(
  postId: number,
  now: Date = new Date()
): Promise<PreviewTokenSummary[]> {
  if (!Number.isInteger(postId) || postId <= 0) {
    return [];
  }

  await ensurePreviewTokensTable();
  const nowJstIso = formatJstIso(now);

  const rows = await fetchAll<PreviewTokenRow>(
    `
    SELECT ID, CREATED_AT, EXPIRES_AT, REVOKED_AT
    FROM POST_PREVIEW_TOKENS
    WHERE POST_ID = ?
    ORDER BY ID DESC
    LIMIT 20
    `,
    [postId]
  );

  return rows.map((row) => {
    let status: "active" | "expired" | "revoked" = "active";
    if (row.REVOKED_AT) {
      status = "revoked";
    } else if (row.EXPIRES_AT <= nowJstIso) {
      status = "expired";
    }
    return {
      id: row.ID,
      createdAt: row.CREATED_AT,
      expiresAt: row.EXPIRES_AT,
      revokedAt: row.REVOKED_AT,
      status,
    };
  });
}

export async function revokePreviewToken(
  postId: number,
  tokenId: number,
  now: Date = new Date()
): Promise<boolean> {
  if (
    !Number.isInteger(postId) ||
    postId <= 0 ||
    !Number.isInteger(tokenId) ||
    tokenId <= 0
  ) {
    return false;
  }

  await ensurePreviewTokensTable();
  const nowJstIso = formatJstIso(now);
  const result = await executeWithResult(
    `
    UPDATE POST_PREVIEW_TOKENS
    SET REVOKED_AT = ?
    WHERE ID = ? AND POST_ID = ? AND REVOKED_AT IS NULL
    `,
    [nowJstIso, tokenId, postId]
  );

  return (result.changes ?? 0) > 0;
}

type ValidPreviewJoinRow = {
  POST_ID: number;
  TITLE: string;
  CATEGORY_NAME: string | null;
  EXCERPT: string;
  UPDATE_DATE: string;
  EXPIRES_AT: string;
  TAGS_NAME: string | null;
};

export type ResolvedPreviewPost = {
  postId: number;
  title: string;
  category: string;
  tags: string[];
  excerpt: string;
  updateDate: string;
  content: string;
  hasCoverImage: boolean;
  expiresAt: string;
};

/**
 * プレビュートークン（平文）を SHA-256 ハッシュ化して照合し、
 * 有効期限内・未失効・対象記事が下書き/予約投稿である場合のみプレビュー記事情報を返す。
 * 公開済み記事・削除済み記事・期限切れ・失効・不正トークンはすべて null（呼び出し側で一律 404）とする。
 * ※セキュリティ上、トークン本体をログへ出力しないこと。
 */
export async function resolveValidPreviewPost(
  rawToken: string,
  now: Date = new Date()
): Promise<ResolvedPreviewPost | null> {
  const trimmed = rawToken.trim();
  if (!isValidPreviewTokenFormat(trimmed)) {
    return null;
  }

  await ensurePostExcerptColumn();
  await ensurePreviewTokensTable();

  const tokenHash = hashPreviewToken(trimmed);
  const nowJstIso = formatJstIso(now);

  const row = await fetchOne<ValidPreviewJoinRow>(
    `
    SELECT
      p.ID AS POST_ID,
      p.TITLE AS TITLE,
      c.NAME AS CATEGORY_NAME,
      COALESCE(NULLIF(TRIM(p.EXCERPT), ''), p.MAIN_TEXT) AS EXCERPT,
      STRFTIME('%Y/%m/%d', COALESCE(p.UPDATE_DATE, p.CREATE_DATE)) AS UPDATE_DATE,
      t.EXPIRES_AT AS EXPIRES_AT,
      (
        SELECT GROUP_CONCAT(tg.NAME, ',')
        FROM POST_TAGS pt
        JOIN TAGS tg ON pt.TAG_ID = tg.ID
        WHERE pt.POST_ID = p.ID
      ) AS TAGS_NAME
    FROM
      POST_PREVIEW_TOKENS t
    JOIN POSTS p
      ON p.ID = t.POST_ID
    LEFT JOIN CATEGORIES c
      ON p.CATEGORY_ID = c.ID
    WHERE
      t.TOKEN_HASH = ?
      AND t.REVOKED_AT IS NULL
      AND t.EXPIRES_AT > ?
      AND p.STATUS IN ('draft', 'scheduled')
    `,
    [tokenHash, nowJstIso]
  );

  if (!row) {
    return null;
  }

  const markdownPath = path.resolve(
    getPostsBaseDir(),
    String(row.POST_ID),
    `${row.POST_ID}.md`
  );
  let content = "";
  try {
    content = await fs.readFile(markdownPath, "utf8");
  } catch {
    content = "";
  }

  const hasCoverImage = await hasPostCoverImage(row.POST_ID);
  const tags = row.TAGS_NAME ? row.TAGS_NAME.split(",").filter(Boolean) : [];

  return {
    postId: row.POST_ID,
    title: row.TITLE,
    category: row.CATEGORY_NAME ?? "",
    tags,
    excerpt: row.EXCERPT ?? "",
    updateDate: row.UPDATE_DATE ?? "",
    content,
    hasCoverImage,
    expiresAt: row.EXPIRES_AT,
  };
}
