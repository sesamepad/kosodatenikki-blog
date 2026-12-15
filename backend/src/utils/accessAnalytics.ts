import { createHash } from "crypto";

/**
 * アクセス計測まわりの共通ユーティリティ。
 *
 * 計測の定義:
 * - PV: 記事詳細APIへのリクエスト数（ボット・レート制限超過を除く）
 * - UU: 同日内のユニーク訪問者数。IPアドレスとUser-Agentのハッシュで判定する
 *   （生IPアドレスは保存しない）
 * - 日付の区切りは Asia/Tokyo（JST）
 */

const BOT_UA_PATTERN =
  /bot|crawler|spider|slurp|curl|wget|headless|python-requests|go-http-client|java\/|libwww|scrapy|httpclient/i;

export function isBotUserAgent(userAgent: string): boolean {
  return BOT_UA_PATTERN.test(userAgent);
}

export type DeviceType = "mobile" | "tablet" | "desktop" | "other";

export function detectDeviceType(userAgent: string): DeviceType {
  if (/ipad|tablet|kindle|silk/i.test(userAgent)) return "tablet";
  if (/iphone|ipod|android.*mobile|windows phone|blackberry/i.test(userAgent)) {
    return "mobile";
  }
  if (/android/i.test(userAgent)) return "tablet";
  if (/windows|macintosh|linux|x11|cros/i.test(userAgent)) return "desktop";
  return "other";
}

/**
 * Referer ヘッダーからホスト名だけを取り出す。
 * パスやクエリは保存しない（プライバシー配慮）。
 * 自サイト内遷移は "(internal)"、Refererなしは "(direct)" とする。
 */
export function referrerHost(referer: string | undefined): string {
  if (!referer) return "(direct)";
  try {
    const host = new URL(referer).hostname.toLowerCase();
    if (!host) return "(direct)";
    if (host === "kosodatenikki.jp" || host === "www.kosodatenikki.jp") {
      return "(internal)";
    }
    return host;
  } catch {
    return "(direct)";
  }
}

/**
 * UU判定用の訪問者キー。生IPを保存しないよう、ソルト付きでハッシュ化する。
 * ソルトは環境変数 ACCESS_LOG_SALT で上書きできる（変更するとUUの連続性は切れる）。
 */
export function visitorHash(ipAddress: string, userAgent: string): string {
  const salt = process.env.ACCESS_LOG_SALT || "kosodatenikki-blog";
  return createHash("sha256")
    .update(`${salt}|${ipAddress}|${userAgent}`)
    .digest("hex");
}

/** JSTの現在日時を "YYYY-MM-DD HH:mm:ss" 形式で返す */
export function jstTimestamp(now: Date = new Date()): string {
  const jst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return jst.toISOString().slice(0, 19).replace("T", " ");
}

/** JSTの今日の日付を "YYYY-MM-DD" 形式で返す */
export function jstDateString(now: Date = new Date()): string {
  return jstTimestamp(now).slice(0, 10);
}

/** "YYYY-MM-DD" に日数を加算した日付文字列を返す */
export function addDays(dateStr: string, days: number): string {
  const date = new Date(`${dateStr}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
