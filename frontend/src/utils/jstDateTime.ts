const JST_TIMEZONE = "Asia/Tokyo";

const JST_PARTS_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: JST_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/**
 * Date を JST の datetime-local 用文字列（YYYY-MM-DDTHH:mm）へ変換する。
 */
export function dateToJstInputValue(date: Date = new Date()): string {
  const parts = JST_PARTS_FORMATTER.formatToParts(date);
  const map = new Map(parts.map((p) => [p.type, p.value]));
  const year = map.get("year") ?? "2027";
  const month = map.get("month") ?? "01";
  const day = map.get("day") ?? "01";
  const rawHour = map.get("hour") ?? "00";
  const hour = rawHour === "24" ? "00" : rawHour;
  const minute = map.get("minute") ?? "00";
  return `${year}-${month}-${day}T${hour}:${minute}`;
}

/**
 * 現在時刻（JST）から約 1 時間後（10 分単位切り上げ）の初期予約入力値を返す。
 */
export function getDefaultScheduleInputJst(): string {
  const oneHourLater = Date.now() + 60 * 60 * 1000;
  const tenMinMs = 10 * 60 * 1000;
  const rounded = Math.ceil(oneHourLater / tenMinMs) * tenMinMs;
  return dateToJstInputValue(new Date(rounded));
}

/**
 * サーバーから返る JST ISO 文字列（YYYY-MM-DDTHH:mm:ss+09:00）を
 * datetime-local 用の YYYY-MM-DDTHH:mm へ変換する。
 */
export function jstIsoToInputValue(jstIso: string | null | undefined): string {
  if (!jstIso) return "";
  const match = jstIso.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/);
  return match ? `${match[1]}T${match[2]}` : "";
}

/**
 * JST ISO 文字列を管理画面・プレビュー表示用の "YYYY/MM/DD HH:mm JST" へ整形する。
 */
export function formatJstDisplay(jstIso: string | null | undefined): string {
  if (!jstIso) return "";
  const match = jstIso.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
  if (!match) return jstIso;
  return `${match[1]}/${match[2]}/${match[3]} ${match[4]}:${match[5]} JST`;
}
