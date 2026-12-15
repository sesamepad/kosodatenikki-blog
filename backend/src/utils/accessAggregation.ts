import { getDBConnection } from "../db";
import { ensureAnalyticsSchema } from "../db/migrations";
import {
  addDaysToDateString,
  aggregateRawLogRows,
  ANALYTICS_RETENTION_DAYS,
  getJstDateString,
  RAW_LOG_RETENTION_DAYS,
  RawAccessLogRow,
} from "./analytics";

export type AggregationSummary = {
  todayJst: string;
  processedDates: string[];
  rawLogsDeleted: number;
  aggregatedRowsDeleted: number;
};

/**
 * ACCESS_LOGS_DAILY の前日以前（Asia/Tokyo）の未確定・保持中ログを日別に冪等集計し、
 * ANALYTICS_DAILY_* および ACCESS_TOTALS（記事別UU互換）へ upsert する。
 * 生ログは再集計用に7日保持、日別集計テーブルは400日保持して古いデータを削除する。
 */
export async function runAccessLogAggregation(
  now: Date = new Date()
): Promise<AggregationSummary> {
  await ensureAnalyticsSchema();
  const db = await getDBConnection();

  const todayJst = getJstDateString(now);
  const yesterdayJst = addDaysToDateString(todayJst, -1);

  const dateRows = db
    .prepare(
      `
      SELECT DISTINCT
        COALESCE(ACCESS_DATE, DATE(ACCESSED_DATE, '+9 hours')) AS LOG_DATE
      FROM
        ACCESS_LOGS_DAILY
      WHERE
        COALESCE(ACCESS_DATE, DATE(ACCESSED_DATE, '+9 hours')) <= ?
      ORDER BY
        LOG_DATE ASC
      `
    )
    .all(yesterdayJst) as Array<{ LOG_DATE: string | null }>;

  const targetDates = dateRows
    .map((r) => r.LOG_DATE)
    .filter((d): d is string => typeof d === "string" && d.length === 10);

  const selectLogsByDateStmt = db.prepare(`
    SELECT
      ID,
      POST_ID,
      USER_AGENT,
      IP_ADDRESS,
      ACCESS_DATE,
      VISITOR_HASH,
      REFERRER_HOST,
      DEVICE_TYPE
    FROM
      ACCESS_LOGS_DAILY
    WHERE
      COALESCE(ACCESS_DATE, DATE(ACCESSED_DATE, '+9 hours')) = ?
  `);

  const upsertSiteStmt = db.prepare(`
    INSERT INTO ANALYTICS_DAILY_SITE (ACCESS_DATE, PV, UU, UPDATED_AT)
    VALUES (?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(ACCESS_DATE) DO UPDATE SET
      PV = excluded.PV,
      UU = excluded.UU,
      UPDATED_AT = CURRENT_TIMESTAMP
  `);

  const deleteDailyPostsStmt = db.prepare(
    "DELETE FROM ANALYTICS_DAILY_POSTS WHERE ACCESS_DATE = ?"
  );
  const insertDailyPostStmt = db.prepare(`
    INSERT INTO ANALYTICS_DAILY_POSTS (ACCESS_DATE, POST_ID, PV, UU, UPDATED_AT)
    VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
  `);

  const deleteDailyReferrersStmt = db.prepare(
    "DELETE FROM ANALYTICS_DAILY_REFERRERS WHERE ACCESS_DATE = ?"
  );
  const insertDailyReferrerStmt = db.prepare(`
    INSERT INTO ANALYTICS_DAILY_REFERRERS (ACCESS_DATE, REFERRER_HOST, PV, UU, UPDATED_AT)
    VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
  `);

  const deleteDailyDevicesStmt = db.prepare(
    "DELETE FROM ANALYTICS_DAILY_DEVICES WHERE ACCESS_DATE = ?"
  );
  const insertDailyDeviceStmt = db.prepare(`
    INSERT INTO ANALYTICS_DAILY_DEVICES (ACCESS_DATE, DEVICE_TYPE, PV, UU, UPDATED_AT)
    VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
  `);

  const upsertAccessTotalsStmt = db.prepare(`
    INSERT INTO ACCESS_TOTALS (POST_ID, ACCESS_DATE, ACCESS_COUNT)
    VALUES (?, ?, ?)
    ON CONFLICT(POST_ID, ACCESS_DATE) DO UPDATE SET
      ACCESS_COUNT = excluded.ACCESS_COUNT
  `);

  const applyDateTransaction = db.transaction((logDate: string) => {
    const rawRows = selectLogsByDateStmt.all(logDate) as RawAccessLogRow[];
    const stats = aggregateRawLogRows(rawRows, logDate);

    upsertSiteStmt.run(logDate, stats.site.pv, stats.site.uu);

    deleteDailyPostsStmt.run(logDate);
    for (const [postId, counts] of stats.posts.entries()) {
      insertDailyPostStmt.run(logDate, postId, counts.pv, counts.uu);
      // 人気記事・関連記事互換のため ACCESS_TOTALS には記事別 UU を書き込む
      upsertAccessTotalsStmt.run(postId, logDate, counts.uu);
    }

    deleteDailyReferrersStmt.run(logDate);
    for (const [referrerHost, counts] of stats.referrers.entries()) {
      insertDailyReferrerStmt.run(logDate, referrerHost, counts.pv, counts.uu);
    }

    deleteDailyDevicesStmt.run(logDate);
    for (const [deviceType, counts] of stats.devices.entries()) {
      insertDailyDeviceStmt.run(logDate, deviceType, counts.pv, counts.uu);
    }
  });

  for (const logDate of targetDates) {
    applyDateTransaction(logDate);
  }

  // 再集計用に生ログは直近7日分（todayJst - 7 以降）を保持し、それ以前を削除
  const rawCutoffDate = addDaysToDateString(todayJst, -RAW_LOG_RETENTION_DAYS);
  const rawDeleteResult = db
    .prepare(
      `
      DELETE FROM
        ACCESS_LOGS_DAILY
      WHERE
        COALESCE(ACCESS_DATE, DATE(ACCESSED_DATE, '+9 hours')) < ?
      `
    )
    .run(rawCutoffDate);

  // 日別集計テーブルと ACCESS_TOTALS は 400 日分を保持し、それ以前を削除
  const aggCutoffDate = addDaysToDateString(
    todayJst,
    -ANALYTICS_RETENTION_DAYS
  );
  let aggregatedRowsDeleted = 0;
  const retentionTables = [
    "ANALYTICS_DAILY_SITE",
    "ANALYTICS_DAILY_POSTS",
    "ANALYTICS_DAILY_REFERRERS",
    "ANALYTICS_DAILY_DEVICES",
    "ACCESS_TOTALS",
  ];
  for (const table of retentionTables) {
    const res = db
      .prepare(`DELETE FROM ${table} WHERE ACCESS_DATE < ?`)
      .run(aggCutoffDate);
    aggregatedRowsDeleted += res.changes;
  }

  return {
    todayJst,
    processedDates: targetDates,
    rawLogsDeleted: rawDeleteResult.changes,
    aggregatedRowsDeleted,
  };
}
