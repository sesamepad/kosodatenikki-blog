import { execute, executeWithResult, fetchAll } from "../db";
import {
  ensurePreviewTokensTable,
  ensureScheduledPostColumn,
} from "../db/migrations";
import { createTags } from "./tagList";

export const JST_TIMEZONE = "Asia/Tokyo";
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

const JST_PARTS_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: JST_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/**
 * Date を固定幅の JST ISO-8601 文字列（YYYY-MM-DDTHH:mm:ss+09:00）へ変換する。
 * 固定幅＋同一タイムゾーンオフセットのため、SQLite 上での文字列比較がそのまま時系列比較と一致する。
 */
export function formatJstIso(date: Date = new Date()): string {
  const parts = JST_PARTS_FORMATTER.formatToParts(date);
  const map = new Map(parts.map((p) => [p.type, p.value]));
  const year = map.get("year") ?? "1970";
  const month = map.get("month") ?? "01";
  const day = map.get("day") ?? "01";
  const rawHour = map.get("hour") ?? "00";
  const hour = rawHour === "24" ? "00" : rawHour;
  const minute = map.get("minute") ?? "00";
  const second = map.get("second") ?? "00";
  return `${year}-${month}-${day}T${hour}:${minute}:${second}+09:00`;
}

export type ParsedJstDateTime = {
  jstIso: string;
  epochMs: number;
};

/**
 * JST 日時入力（例: "2027-01-15T09:30", "2027-01-15 09:30:00", "2027-01-15T09:30:00+09:00"）を
 * 厳密に検証し、正規化済みの JST ISO-8601（YYYY-MM-DDTHH:mm:ss+09:00）と epochMs を返す。
 * 存在しない日付（例: 2月30日）や不正形式は null を返す。
 */
export function parseJstDateTimeInput(
  rawInput: unknown
): ParsedJstDateTime | null {
  if (typeof rawInput !== "string") return null;
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  const match = trimmed.match(
    /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\+09:00)?$/
  );
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = match[6] ? Number(match[6]) : 0;

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59 ||
    second < 0 ||
    second > 59
  ) {
    return null;
  }

  // カレンダー上の実在日付検証（例: 2/30 を弾く）
  const wallUtcMs = Date.UTC(year, month - 1, day, hour, minute, second);
  const verify = new Date(wallUtcMs);
  if (
    verify.getUTCFullYear() !== year ||
    verify.getUTCMonth() !== month - 1 ||
    verify.getUTCDate() !== day ||
    verify.getUTCHours() !== hour ||
    verify.getUTCMinutes() !== minute ||
    verify.getUTCSeconds() !== second
  ) {
    return null;
  }

  const epochMs = wallUtcMs - JST_OFFSET_MS;
  const jstIso = `${String(year).padStart(4, "0")}-${pad2(month)}-${pad2(day)}T${pad2(hour)}:${pad2(minute)}:${pad2(second)}+09:00`;

  return { jstIso, epochMs };
}

/**
 * JST ISO-8601 文字列を SQLite の CURRENT_TIMESTAMP 形式（YYYY-MM-DD HH:MM:SS・UTC）へ変換する。
 * 既存記事の CREATE_DATE / UPDATE_DATE と同じ形式に揃え、前後記事ナビ・新着順の整合性を保つ。
 */
export function jstIsoToSqliteUtc(jstIso: string): string {
  const parsed = parseJstDateTimeInput(jstIso);
  const d = parsed ? new Date(parsed.epochMs) : new Date(jstIso);
  if (Number.isNaN(d.getTime())) {
    throw new Error(`Invalid JST datetime: ${jstIso}`);
  }
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}`;
}

export function formatJstDisplay(
  jstIso: string | null | undefined
): string | null {
  if (!jstIso) return null;
  const parsed = parseJstDateTimeInput(jstIso);
  if (!parsed) return jstIso;
  const m = parsed.jstIso.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return jstIso;
  return `${m[1]}/${m[2]}/${m[3]} ${m[4]}:${m[5]} JST`;
}

type DueScheduledPostRow = {
  ID: number;
  SCHEDULED_AT: string;
};

/**
 * 指定時刻（JST）以前の予約投稿記事を公開状態（STATUS = 'released'）へ遷移させる。
 * - 公開日時（CREATE_DATE / UPDATE_DATE）には予定日時（SCHEDULED_AT を SQLite UTC 形式へ変換）を記録する（推奨デフォルト・案A）。
 * - サーバー停止等で予定時刻を過ぎていた場合も SCHEDULED_AT <= nowJstIso により次回実行で漏れなく公開される。
 * - 公開遷移と同時に該当記事の有効な下書きプレビュートークンを失効させる。
 */
export async function publishDueScheduledPosts(
  now: Date = new Date()
): Promise<{ publishedIds: number[]; checkedAtJst: string }> {
  await ensureScheduledPostColumn();
  await ensurePreviewTokensTable();

  const nowJstIso = formatJstIso(now);
  const duePosts = await fetchAll<DueScheduledPostRow>(
    `
    SELECT ID, SCHEDULED_AT
    FROM POSTS
    WHERE STATUS = 'scheduled'
      AND SCHEDULED_AT IS NOT NULL
      AND SCHEDULED_AT <= ?
    ORDER BY SCHEDULED_AT ASC, ID ASC
    `,
    [nowJstIso]
  );

  if (duePosts.length === 0) {
    return { publishedIds: [], checkedAtJst: nowJstIso };
  }

  const publishedIds: number[] = [];

  for (const post of duePosts) {
    const publishedSqliteUtc = jstIsoToSqliteUtc(post.SCHEDULED_AT);
    const result = await executeWithResult(
      `
      UPDATE POSTS
      SET
        STATUS = 'released',
        SCHEDULED_AT = NULL,
        CREATE_DATE = ?,
        UPDATE_DATE = ?
      WHERE
        ID = ?
        AND STATUS = 'scheduled'
        AND SCHEDULED_AT IS NOT NULL
        AND SCHEDULED_AT <= ?
      `,
      [publishedSqliteUtc, publishedSqliteUtc, post.ID, nowJstIso]
    );

    if ((result.changes ?? 0) > 0) {
      publishedIds.push(post.ID);
      await execute(
        `
        UPDATE POST_PREVIEW_TOKENS
        SET REVOKED_AT = ?
        WHERE POST_ID = ? AND REVOKED_AT IS NULL
        `,
        [nowJstIso, post.ID]
      );
    }
  }

  if (publishedIds.length > 0) {
    await createTags();
  }

  return { publishedIds, checkedAtJst: nowJstIso };
}
