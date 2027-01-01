import { getSiteUrl } from "./ssrHtml";

export const RSS_SITE_NAME = "ちゃそママ子育て日記";
export const RSS_SITE_DESCRIPTION =
  "一児のママ・ちゃそママが綴る子育て日記ブログ。日々の子育てや暮らし、子連れ旅行レポ、料理レシピなどを実体験ベースで発信しています。";
export const RSS_FEED_LIMIT = 20;

const JST_TIMEZONE = "Asia/Tokyo";

const RFC822_JST_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: JST_TIMEZONE,
  weekday: "short",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

export type RssPostItem = {
  id: number;
  title: string;
  categoryName: string | null;
  description: string;
  createDate: string | null;
  updateDate: string | null;
};

/**
 * XML 1.0 で禁止されている制御文字を除去し、特殊文字（&, <, >, ", '）を確実にエスケープする。
 */
export function escapeXml(value: string): string {
  // eslint-disable-next-line no-control-regex
  const sanitized = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
  return sanitized
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * SQLite の日時文字列（CURRENT_TIMESTAMP 形式 "YYYY-MM-DD HH:MM:SS"・UTC または ISO-8601）を Date へ変換する。
 */
export function parseDbTimestampToDate(
  rawTimestamp: string | null | undefined
): Date | null {
  if (!rawTimestamp) return null;
  const trimmed = rawTimestamp.trim();
  if (!trimmed) return null;

  // SQLite CURRENT_TIMESTAMP 形式（UTC）: "YYYY-MM-DD HH:MM:SS"
  const sqliteMatch = trimmed.match(
    /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/
  );
  if (sqliteMatch) {
    const year = Number(sqliteMatch[1]);
    const month = Number(sqliteMatch[2]);
    const day = Number(sqliteMatch[3]);
    const hour = Number(sqliteMatch[4]);
    const minute = Number(sqliteMatch[5]);
    const second = Number(sqliteMatch[6]);
    const utcMs = Date.UTC(year, month - 1, day, hour, minute, second);
    const parsed = new Date(utcMs);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Date を RFC 822 形式（JST +0900、例: "Fri, 01 Jan 2027 10:30:00 +0900"）へフォーマットする。
 */
export function formatDateToRfc822Jst(date: Date): string {
  const parts = RFC822_JST_FORMATTER.formatToParts(date);
  const map = new Map(parts.map((p) => [p.type, p.value]));
  const weekday = map.get("weekday") ?? "Thu";
  const day = map.get("day") ?? "01";
  const month = map.get("month") ?? "Jan";
  const year = map.get("year") ?? "1970";
  const rawHour = map.get("hour") ?? "00";
  const hour = rawHour === "24" ? "00" : rawHour;
  const minute = map.get("minute") ?? "00";
  const second = map.get("second") ?? "00";
  return `${weekday}, ${day} ${month} ${year} ${hour}:${minute}:${second} +0900`;
}

export function dbTimestampToRfc822Jst(
  rawTimestamp: string | null | undefined,
  fallbackDate: Date = new Date()
): string {
  const date = parseDbTimestampToDate(rawTimestamp) ?? fallbackDate;
  return formatDateToRfc822Jst(date);
}

export function buildCanonicalPostUrl(
  siteUrl: string,
  postId: number,
  categoryName: string | null
): string {
  const normalizedBase = siteUrl.replace(/\/+$/, "");
  if (categoryName) {
    return `${normalizedBase}/post/${encodeURIComponent(categoryName)}/${postId}`;
  }
  return `${normalizedBase}/post/${postId}`;
}

/**
 * 公開記事一覧から RSS 2.0 準拠の XML 文字列を生成する。
 * - description は抜粋（EXCERPT 優先、未設定時は MAIN_TEXT）を XML エスケープして出力（推奨デフォルト・案A）
 * - guid は canonical URL（link と同一）に isPermaLink="true" を付与
 * - lastBuildDate はフィード内記事の最新更新日時（公開記事 0 件時は現在時刻）を RFC 822 (+0900) で出力
 */
export function buildRssFeedXml(
  posts: RssPostItem[],
  options?: { siteUrl?: string; now?: Date }
): string {
  const siteUrl = (options?.siteUrl ?? getSiteUrl()).replace(/\/+$/, "");
  const now = options?.now ?? new Date();
  const feedUrl = `${siteUrl}/feed.xml`;

  // lastBuildDate: 公開記事群の最新 UPDATE_DATE（または CREATE_DATE）。0件時は現在時刻
  let latestDate: Date | null = null;
  for (const post of posts) {
    const candidate =
      parseDbTimestampToDate(post.updateDate) ??
      parseDbTimestampToDate(post.createDate);
    if (candidate && (!latestDate || candidate.getTime() > latestDate.getTime())) {
      latestDate = candidate;
    }
  }
  const lastBuildDate = formatDateToRfc822Jst(latestDate ?? now);

  const itemsXml = posts
    .map((post) => {
      const postUrl = buildCanonicalPostUrl(siteUrl, post.id, post.categoryName);
      const pubDate = dbTimestampToRfc822Jst(post.createDate, now);
      const cleanDescription = post.description.replace(/\s+/g, " ").trim();
      const categoryXml = post.categoryName
        ? `\n      <category>${escapeXml(post.categoryName)}</category>`
        : "";

      return [
        "    <item>",
        `      <title>${escapeXml(post.title)}</title>`,
        `      <link>${escapeXml(postUrl)}</link>`,
        `      <guid isPermaLink="true">${escapeXml(postUrl)}</guid>`,
        `      <description>${escapeXml(cleanDescription)}</description>${categoryXml}`,
        `      <pubDate>${escapeXml(pubDate)}</pubDate>`,
        "    </item>",
      ].join("\n");
    })
    .join("\n");

  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    `    <title>${escapeXml(RSS_SITE_NAME)}</title>`,
    `    <link>${escapeXml(`${siteUrl}/`)}</link>`,
    `    <description>${escapeXml(RSS_SITE_DESCRIPTION)}</description>`,
    "    <language>ja</language>",
    `    <lastBuildDate>${escapeXml(lastBuildDate)}</lastBuildDate>`,
    `    <atom:link href="${escapeXml(feedUrl)}" rel="self" type="application/rss+xml" />`,
  ];

  if (itemsXml) {
    lines.push(itemsXml);
  }

  lines.push("  </channel>", "</rss>", "");
  return lines.join("\n");
}
