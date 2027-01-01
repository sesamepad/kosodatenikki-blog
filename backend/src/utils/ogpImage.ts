import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import sharp from "sharp";
import { getApiPublicUrl, getPostsBaseDir, getSiteUrl } from "./ssrHtml";

export const OGP_WIDTH = 1200;
export const OGP_HEIGHT = 630;
const SITE_NAME = "ちゃそママ子育て日記";
const SITE_HOST = "kosodatenikki.jp";
const MAX_TITLE_LINES = 3;
const MAX_UNITS_PER_LINE = 18;

export type OgpPostInput = {
  postId: number;
  title: string;
  categoryName: string | null;
  updateDate: string | null;
};

export function getOgpCacheDir(): string {
  return (
    process.env.OGP_CACHE_DIR?.trim() || path.resolve("./data/ogp-cache")
  );
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function charDisplayUnits(ch: string): number {
  const code = ch.codePointAt(0) ?? 0;
  // ASCII 印字文字は半角相当、それ以外（日本語・全角・絵文字等）は全角相当として見積もる
  return code >= 0x20 && code <= 0x7e ? 0.56 : 1.0;
}

/**
 * タイトルを全角換算の行幅で折り返し、最大 3 行に収める。
 * 3 行を超える場合は末尾を「…」で省略する。
 */
export function wrapOgpTitleLines(
  rawTitle: string,
  maxUnitsPerLine = MAX_UNITS_PER_LINE,
  maxLines = MAX_TITLE_LINES
): string[] {
  const normalized = rawTitle.replace(/\s+/g, " ").trim() || SITE_NAME;
  const chars = [...normalized];
  const lines: string[] = [];
  let current = "";
  let currentUnits = 0;

  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    const units = charDisplayUnits(ch);

    if (currentUnits + units > maxUnitsPerLine && current.length > 0) {
      if (lines.length === maxLines - 1) {
        // 最終行に入りきらない場合は末尾を「…」で省略して打ち切る
        let truncated = current.trimEnd();
        const tChars = [...truncated];
        while (tChars.length > 1) {
          const totalUnits = tChars.reduce((acc, c) => acc + charDisplayUnits(c), 0);
          if (totalUnits + 1.0 <= maxUnitsPerLine) break;
          tChars.pop();
        }
        truncated = `${tChars.join("").trimEnd()}…`;
        lines.push(truncated);
        return lines;
      }

      lines.push(current.trimEnd());
      current = ch === " " ? "" : ch;
      currentUnits = ch === " " ? 0 : units;
    } else {
      current += ch;
      currentUnits += units;
    }
  }

  if (current.trim().length > 0) {
    lines.push(current.trim());
  }

  return lines.length > 0 ? lines : [SITE_NAME];
}

export function computeOgpVersionHash(input: OgpPostInput): string {
  const seed = `${input.postId}|${input.title}|${input.categoryName ?? ""}|${input.updateDate ?? ""}`;
  return crypto.createHash("sha256").update(seed).digest("hex").slice(0, 12);
}

export async function hasPostCoverImage(postId: number): Promise<boolean> {
  const coverPath = path.resolve(
    getPostsBaseDir(),
    String(postId),
    "cover.jpg"
  );
  try {
    await fs.access(coverPath);
    return true;
  } catch {
    return false;
  }
}

export async function resolvePostOgImageUrl(input: OgpPostInput): Promise<{
  ogImageUrl: string;
  hasCoverImage: boolean;
  isGenerated: boolean;
}> {
  const apiPublicUrl = getApiPublicUrl();
  const siteUrl = getSiteUrl();
  const fallbackCoverUrl = `${apiPublicUrl}/images/${input.postId}/cover.jpg`;

  try {
    const hasCover = await hasPostCoverImage(input.postId);
    if (hasCover) {
      return {
        ogImageUrl: fallbackCoverUrl,
        hasCoverImage: true,
        isGenerated: false,
      };
    }

    const version = computeOgpVersionHash(input);
    return {
      ogImageUrl: `${siteUrl}/api/ogp/${input.postId}.png?v=${version}`,
      hasCoverImage: false,
      isGenerated: true,
    };
  } catch (error) {
    console.warn("OGP 画像 URL 解決エラー（デフォルトへフォールバック）:", error);
    return {
      ogImageUrl: fallbackCoverUrl,
      hasCoverImage: false,
      isGenerated: false,
    };
  }
}

export function buildOgpSvg(params: {
  title: string;
  categoryName: string | null;
}): string {
  const lines = wrapOgpTitleLines(params.title);
  const fontSize = lines.length >= 3 ? 46 : 54;
  const lineHeight = lines.length >= 3 ? 70 : 78;
  const totalTextHeight = (lines.length - 1) * lineHeight;
  const startY = Math.round(318 - totalTextHeight / 2);

  const categoryText = (params.categoryName?.trim() || "ブログ記事").slice(0, 16);
  const categoryUnits = [...categoryText].reduce(
    (acc, ch) => acc + charDisplayUnits(ch),
    0
  );
  const badgeWidth = Math.max(120, Math.round(categoryUnits * 24 + 52));

  const titleSvg = lines
    .map(
      (line, idx) =>
        `<text x="104" y="${startY + idx * lineHeight}" font-size="${fontSize}" font-weight="700" fill="#2f3330" font-family="'IPAGothic','IPAexGothic','Noto Sans CJK JP','Yu Gothic','Meiryo',sans-serif">${escapeXml(line)}</text>`
    )
    .join("\n    ");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${OGP_WIDTH}" height="${OGP_HEIGHT}" viewBox="0 0 ${OGP_WIDTH} ${OGP_HEIGHT}">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#eefad8" />
      <stop offset="55%" stop-color="#ccfe7d" />
      <stop offset="100%" stop-color="#bef764" />
    </linearGradient>
  </defs>
  <rect width="${OGP_WIDTH}" height="${OGP_HEIGHT}" fill="url(#bgGrad)" />
  <rect x="44" y="42" width="1112" height="546" rx="28" fill="#ffffff" fill-opacity="0.97" />
  <rect x="44" y="42" width="1112" height="14" rx="7" fill="#d77b6b" />
  <rect x="104" y="102" width="${badgeWidth}" height="46" rx="23" fill="#fdf2ef" stroke="#d77b6b" stroke-width="2" />
  <text x="${104 + Math.round(badgeWidth / 2)}" y="133" text-anchor="middle" font-size="24" font-weight="700" fill="#c2410c" font-family="'IPAGothic','IPAexGothic','Noto Sans CJK JP','Yu Gothic','Meiryo',sans-serif">${escapeXml(categoryText)}</text>
  ${titleSvg}
  <line x1="104" y1="494" x2="1096" y2="494" stroke="#e3e6e0" stroke-width="2" />
  <circle cx="122" cy="540" r="14" fill="#d77b6b" />
  <text x="150" y="549" font-size="28" font-weight="700" fill="#2f3330" font-family="'IPAGothic','IPAexGothic','Noto Sans CJK JP','Yu Gothic','Meiryo',sans-serif">${escapeXml(SITE_NAME)}</text>
  <text x="1096" y="548" text-anchor="end" font-size="22" font-weight="400" fill="#5b6660" font-family="'IPAGothic','IPAexGothic','Noto Sans CJK JP','Yu Gothic','Meiryo',sans-serif">${SITE_HOST}</text>
</svg>`;
}

async function pruneOldPostOgpCache(
  cacheDir: string,
  postId: number,
  keepFileName: string
): Promise<void> {
  try {
    const files = await fs.readdir(cacheDir);
    const prefix = `ogp-${postId}-`;
    await Promise.all(
      files
        .filter((f) => f.startsWith(prefix) && f !== keepFileName)
        .map((f) => fs.unlink(path.join(cacheDir, f)).catch(() => undefined))
    );
  } catch {
    // キャッシュ整理失敗は致命的ではないため無視
  }
}

/**
 * 1200x630 のタイトル入り OGP 画像を生成し、キャッシュへ保存して返す。
 * キャッシュキーに postId・title・categoryName・updateDate のハッシュを含めるため、
 * 記事更新時に自動で最新画像へ切り替わり、旧キャッシュは自動削除される。
 */
export async function getOrGenerateOgpImage(
  input: OgpPostInput
): Promise<{ buffer: Buffer; cacheHit: boolean; cachePath: string; version: string }> {
  const cacheDir = getOgpCacheDir();
  const version = computeOgpVersionHash(input);
  const fileName = `ogp-${input.postId}-${version}.png`;
  const cachePath = path.join(cacheDir, fileName);

  try {
    const cached = await fs.readFile(cachePath);
    if (cached.length > 0) {
      return { buffer: cached, cacheHit: true, cachePath, version };
    }
  } catch {
    // キャッシュ未作成
  }

  let pngBuffer: Buffer;
  try {
    const svg = buildOgpSvg({
      title: input.title,
      categoryName: input.categoryName,
    });
    pngBuffer = await sharp(Buffer.from(svg, "utf8"))
      .resize(OGP_WIDTH, OGP_HEIGHT)
      .png({ compressionLevel: 9 })
      .toBuffer();
  } catch (error) {
    console.warn("OGP SVG レンダリングに失敗したためフォールバック画像を生成します:", error);
    // フォールバック: プレーン背景の 1200x630 PNG（文字描画失敗時でも 500 にしない）
    pngBuffer = await sharp({
      create: {
        width: OGP_WIDTH,
        height: OGP_HEIGHT,
        channels: 4,
        background: { r: 204, g: 254, b: 125, alpha: 1 },
      },
    })
      .png({ compressionLevel: 9 })
      .toBuffer();
  }

  try {
    await fs.mkdir(cacheDir, { recursive: true });
    const tmpPath = `${cachePath}.tmp.${process.pid}.${Date.now()}`;
    await fs.writeFile(tmpPath, pngBuffer);
    await fs.rename(tmpPath, cachePath);
    await pruneOldPostOgpCache(cacheDir, input.postId, fileName);
  } catch (cacheErr) {
    console.warn("OGP キャッシュ保存に失敗しました（メモリ応答は継続）:", cacheErr);
  }

  return { buffer: pngBuffer, cacheHit: false, cachePath, version };
}
