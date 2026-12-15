import { getDBConnection } from "../db";
import { ensureAccessAnalyticsTables } from "../db/migrations";
import { addDays, jstDateString } from "../utils/accessAnalytics";

/**
 * アクセスログの日別集計バッチ（毎日0:00 JSTに実行）。
 *
 * - 前日以前の生ログ（ACCESS_LOGS_DAILY）を日別に集計し、
 *   サイト全体 / 記事別 / 参照元別 / デバイス別の集計テーブルへ upsert する
 * - 人気記事・関連記事が使う ACCESS_TOTALS にも互換のため書き込む
 *   （ACCESS_COUNT は従来通り記事ごとの日別ユニーク訪問者数）
 * - 再実行しても同じ結果になる（冪等）。生ログは7日間残して再集計に備え、
 *   集計データは400日（約13か月）保持する
 *
 * 旧方式の生ログ（VISITOR_HASH が NULL）は IP_ADDRESS を訪問者キーとして扱う。
 */

const RAW_LOG_RETENTION_DAYS = 7;
const AGGREGATE_RETENTION_DAYS = 400;

const VISITOR_KEY =
  "COALESCE(NULLIF(VISITOR_HASH, ''), NULLIF(IP_ADDRESS, ''), 'unknown')";

async function main(): Promise<void> {
  await ensureAccessAnalyticsTables();
  const db = await getDBConnection();
  const today = jstDateString();

  const aggregate = db.transaction(() => {
    // サイト全体
    db.prepare(
      `
      INSERT INTO ACCESS_DAILY_SITE (ACCESS_DATE, PV_COUNT, UU_COUNT)
      SELECT
        DATE(ACCESSED_DATE) AS ACCESS_DATE,
        COUNT(*) AS PV_COUNT,
        COUNT(DISTINCT ${VISITOR_KEY}) AS UU_COUNT
      FROM ACCESS_LOGS_DAILY
      WHERE DATE(ACCESSED_DATE) < ?
      GROUP BY DATE(ACCESSED_DATE)
      ON CONFLICT(ACCESS_DATE) DO UPDATE SET
        PV_COUNT = excluded.PV_COUNT,
        UU_COUNT = excluded.UU_COUNT
      `
    ).run(today);

    // 記事別
    db.prepare(
      `
      INSERT INTO ACCESS_DAILY_POST (ACCESS_DATE, POST_ID, PV_COUNT, UU_COUNT)
      SELECT
        DATE(ACCESSED_DATE) AS ACCESS_DATE,
        POST_ID,
        COUNT(*) AS PV_COUNT,
        COUNT(DISTINCT ${VISITOR_KEY}) AS UU_COUNT
      FROM ACCESS_LOGS_DAILY
      WHERE DATE(ACCESSED_DATE) < ?
      GROUP BY DATE(ACCESSED_DATE), POST_ID
      ON CONFLICT(ACCESS_DATE, POST_ID) DO UPDATE SET
        PV_COUNT = excluded.PV_COUNT,
        UU_COUNT = excluded.UU_COUNT
      `
    ).run(today);

    // 参照元別（旧ログは参照元不明として扱う）
    db.prepare(
      `
      INSERT INTO ACCESS_DAILY_REFERRER (
        ACCESS_DATE, REFERRER_HOST, PV_COUNT, UU_COUNT
      )
      SELECT
        DATE(ACCESSED_DATE) AS ACCESS_DATE,
        COALESCE(NULLIF(REFERRER_HOST, ''), '(unknown)') AS REFERRER_HOST,
        COUNT(*) AS PV_COUNT,
        COUNT(DISTINCT ${VISITOR_KEY}) AS UU_COUNT
      FROM ACCESS_LOGS_DAILY
      WHERE DATE(ACCESSED_DATE) < ?
      GROUP BY DATE(ACCESSED_DATE), REFERRER_HOST
      ON CONFLICT(ACCESS_DATE, REFERRER_HOST) DO UPDATE SET
        PV_COUNT = excluded.PV_COUNT,
        UU_COUNT = excluded.UU_COUNT
      `
    ).run(today);

    // デバイス別（旧ログは unknown として扱う）
    db.prepare(
      `
      INSERT INTO ACCESS_DAILY_DEVICE (
        ACCESS_DATE, DEVICE_TYPE, PV_COUNT, UU_COUNT
      )
      SELECT
        DATE(ACCESSED_DATE) AS ACCESS_DATE,
        COALESCE(NULLIF(DEVICE_TYPE, ''), 'unknown') AS DEVICE_TYPE,
        COUNT(*) AS PV_COUNT,
        COUNT(DISTINCT ${VISITOR_KEY}) AS UU_COUNT
      FROM ACCESS_LOGS_DAILY
      WHERE DATE(ACCESSED_DATE) < ?
      GROUP BY DATE(ACCESSED_DATE), DEVICE_TYPE
      ON CONFLICT(ACCESS_DATE, DEVICE_TYPE) DO UPDATE SET
        PV_COUNT = excluded.PV_COUNT,
        UU_COUNT = excluded.UU_COUNT
      `
    ).run(today);

    // 互換用: 人気記事・関連記事が参照する ACCESS_TOTALS
    db.prepare(
      `
      INSERT INTO ACCESS_TOTALS (POST_ID, ACCESS_DATE, ACCESS_COUNT)
      SELECT
        POST_ID,
        DATE(ACCESSED_DATE) AS ACCESS_DATE,
        COUNT(DISTINCT ${VISITOR_KEY}) AS ACCESS_COUNT
      FROM ACCESS_LOGS_DAILY
      WHERE DATE(ACCESSED_DATE) < ?
      GROUP BY DATE(ACCESSED_DATE), POST_ID
      ON CONFLICT(POST_ID, ACCESS_DATE) DO UPDATE SET
        ACCESS_COUNT = excluded.ACCESS_COUNT
      `
    ).run(today);

    // 生ログは再集計用に直近7日分だけ残す
    db.prepare(
      "DELETE FROM ACCESS_LOGS_DAILY WHERE DATE(ACCESSED_DATE) < ?"
    ).run(addDays(today, -RAW_LOG_RETENTION_DAYS));

    // 集計データは400日保持する
    const aggregateCutoff = addDays(today, -AGGREGATE_RETENTION_DAYS);
    for (const table of [
      "ACCESS_DAILY_SITE",
      "ACCESS_DAILY_POST",
      "ACCESS_DAILY_REFERRER",
      "ACCESS_DAILY_DEVICE",
      "ACCESS_TOTALS",
    ]) {
      db.prepare(`DELETE FROM ${table} WHERE ACCESS_DATE < ?`).run(
        aggregateCutoff
      );
    }
  });

  aggregate();
  console.log(`✅ ${today} 時点のアクセス集計が完了しました`);
}

main().catch((error) => {
  console.error("❌ 集計バッチ失敗:", error);
  process.exitCode = 1;
});
