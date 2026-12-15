import express from "express";
import { fetchAll } from "../../db";
import { ensureAccessAnalyticsTables } from "../../db/migrations";
import { verifyToken } from "../../middleware/authMiddleware";
import { addDays, jstDateString } from "../../utils/accessAnalytics";

const router = express.Router();

const ALLOWED_DAYS = [7, 30, 90, 365];

type DailyRow = {
  ACCESS_DATE: string;
  PV_COUNT: number;
  UU_COUNT: number;
};

type TopPostRow = {
  POST_ID: number;
  TITLE: string | null;
  PV_COUNT: number;
  UU_COUNT: number;
};

type BreakdownRow = {
  NAME: string;
  PV_COUNT: number;
  UU_COUNT: number;
};

const VISITOR_KEY =
  "COALESCE(NULLIF(VISITOR_HASH, ''), NULLIF(IP_ADDRESS, ''), 'unknown')";

/**
 * 管理画面ダッシュボード用のアクセス解析API。
 *
 * 前日以前は日別集計テーブル、当日分は生ログから速報値を計算して返す。
 * UUは日別ユニーク訪問者数で、期間UUは日別UUの合計（同一人物の複数日訪問は日ごとに数える）。
 */
router.get("/", verifyToken, async (req, res) => {
  try {
    await ensureAccessAnalyticsTables();

    const requestedDays = Number(req.query.days);
    const days = ALLOWED_DAYS.includes(requestedDays) ? requestedDays : 30;
    const today = jstDateString();
    const startDate = addDays(today, -(days - 1));

    // 日別推移: 集計済み（前日以前）＋当日速報
    const aggregatedDaily = await fetchAll<DailyRow>(
      `SELECT ACCESS_DATE, PV_COUNT, UU_COUNT
       FROM ACCESS_DAILY_SITE
       WHERE ACCESS_DATE >= ? AND ACCESS_DATE < ?
       ORDER BY ACCESS_DATE`,
      [startDate, today]
    );
    const todayDaily = await fetchAll<DailyRow>(
      `SELECT
         ? AS ACCESS_DATE,
         COUNT(*) AS PV_COUNT,
         COUNT(DISTINCT ${VISITOR_KEY}) AS UU_COUNT
       FROM ACCESS_LOGS_DAILY
       WHERE DATE(ACCESSED_DATE) = ?`,
      [today, today]
    );

    const dailyMap = new Map<string, { pv: number; uu: number }>();
    for (const row of aggregatedDaily) {
      dailyMap.set(row.ACCESS_DATE, { pv: row.PV_COUNT, uu: row.UU_COUNT });
    }
    if (todayDaily[0]) {
      dailyMap.set(today, {
        pv: todayDaily[0].PV_COUNT,
        uu: todayDaily[0].UU_COUNT,
      });
    }

    const daily = Array.from({ length: days }, (_, i) => {
      const date = addDays(startDate, i);
      const value = dailyMap.get(date) ?? { pv: 0, uu: 0 };
      return { date, pv: value.pv, uu: value.uu };
    });

    // 記事別ランキング: 集計済み＋当日速報を合算
    const topPosts = await fetchAll<TopPostRow>(
      `SELECT
         combined.POST_ID AS POST_ID,
         p.TITLE AS TITLE,
         SUM(combined.PV_COUNT) AS PV_COUNT,
         SUM(combined.UU_COUNT) AS UU_COUNT
       FROM (
         SELECT POST_ID, PV_COUNT, UU_COUNT
         FROM ACCESS_DAILY_POST
         WHERE ACCESS_DATE >= ? AND ACCESS_DATE < ?
         UNION ALL
         SELECT
           POST_ID,
           COUNT(*) AS PV_COUNT,
           COUNT(DISTINCT ${VISITOR_KEY}) AS UU_COUNT
         FROM ACCESS_LOGS_DAILY
         WHERE DATE(ACCESSED_DATE) = ?
         GROUP BY POST_ID
       ) combined
       LEFT JOIN POSTS p ON p.ID = combined.POST_ID
       GROUP BY combined.POST_ID, p.TITLE
       ORDER BY PV_COUNT DESC
       LIMIT 10`,
      [startDate, today, today]
    );

    // 参照元別
    const referrers = await fetchAll<BreakdownRow>(
      `SELECT
         combined.NAME AS NAME,
         SUM(combined.PV_COUNT) AS PV_COUNT,
         SUM(combined.UU_COUNT) AS UU_COUNT
       FROM (
         SELECT REFERRER_HOST AS NAME, PV_COUNT, UU_COUNT
         FROM ACCESS_DAILY_REFERRER
         WHERE ACCESS_DATE >= ? AND ACCESS_DATE < ?
         UNION ALL
         SELECT
           COALESCE(NULLIF(REFERRER_HOST, ''), '(unknown)') AS NAME,
           COUNT(*) AS PV_COUNT,
           COUNT(DISTINCT ${VISITOR_KEY}) AS UU_COUNT
         FROM ACCESS_LOGS_DAILY
         WHERE DATE(ACCESSED_DATE) = ?
         GROUP BY NAME
       ) combined
       GROUP BY combined.NAME
       ORDER BY PV_COUNT DESC
       LIMIT 10`,
      [startDate, today, today]
    );

    // デバイス別
    const devices = await fetchAll<BreakdownRow>(
      `SELECT
         combined.NAME AS NAME,
         SUM(combined.PV_COUNT) AS PV_COUNT,
         SUM(combined.UU_COUNT) AS UU_COUNT
       FROM (
         SELECT DEVICE_TYPE AS NAME, PV_COUNT, UU_COUNT
         FROM ACCESS_DAILY_DEVICE
         WHERE ACCESS_DATE >= ? AND ACCESS_DATE < ?
         UNION ALL
         SELECT
           COALESCE(NULLIF(DEVICE_TYPE, ''), 'unknown') AS NAME,
           COUNT(*) AS PV_COUNT,
           COUNT(DISTINCT ${VISITOR_KEY}) AS UU_COUNT
         FROM ACCESS_LOGS_DAILY
         WHERE DATE(ACCESSED_DATE) = ?
         GROUP BY NAME
       ) combined
       GROUP BY combined.NAME
       ORDER BY PV_COUNT DESC`,
      [startDate, today, today]
    );

    const totalPv = daily.reduce((sum, d) => sum + d.pv, 0);
    const totalUu = daily.reduce((sum, d) => sum + d.uu, 0);

    res.json({
      days,
      startDate,
      endDate: today,
      totals: {
        pv: totalPv,
        uu: totalUu,
        pvPerDay: Math.round((totalPv / days) * 10) / 10,
      },
      daily,
      topPosts: topPosts.map((row) => ({
        postId: row.POST_ID,
        title: row.TITLE ?? "(削除済み記事)",
        pv: row.PV_COUNT,
        uu: row.UU_COUNT,
      })),
      referrers: referrers.map((row) => ({
        name: row.NAME,
        pv: row.PV_COUNT,
        uu: row.UU_COUNT,
      })),
      devices: devices.map((row) => ({
        name: row.NAME,
        pv: row.PV_COUNT,
        uu: row.UU_COUNT,
      })),
    });
  } catch (error) {
    console.error("アクセス解析取得エラー:", error);
    res.status(500).json({ message: "アクセス解析の取得に失敗しました" });
  }
});

export default router;
