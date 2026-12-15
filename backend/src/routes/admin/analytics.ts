import express from "express";
import { fetchAll } from "../../db";
import { ensureAnalyticsSchema } from "../../db/migrations";
import { verifyToken } from "../../middleware/authMiddleware";
import {
  addDaysToDateString,
  aggregateRawLogRows,
  ANALYTICS_TIMEZONE,
  DeviceType,
  getJstDateRange,
  RawAccessLogRow,
} from "../../utils/analytics";

const router = express.Router();

const ALLOWED_DAYS = new Set([7, 30, 90, 365]);
const ALL_DEVICE_TYPES: DeviceType[] = ["mobile", "desktop", "tablet", "other"];

type DailySiteRow = {
  ACCESS_DATE: string;
  PV: number;
  UU: number;
};

type LegacySiteRow = {
  ACCESS_DATE: string;
  LEGACY_UU: number;
};

type PostAggRow = {
  POST_ID: number;
  PV: number;
  UU: number;
};

type ReferrerAggRow = {
  REFERRER_HOST: string;
  PV: number;
  UU: number;
};

type DeviceAggRow = {
  DEVICE_TYPE: string;
  PV: number;
  UU: number;
};

type PostMetaRow = {
  ID: number;
  TITLE: string;
  CATEGORY_NAME: string | null;
};

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

router.get("/", verifyToken, async (req, res) => {
  const rawDays = req.query.days;
  const days = rawDays === undefined ? 30 : Number(rawDays);

  if (!Number.isInteger(days) || !ALLOWED_DAYS.has(days)) {
    return res.status(400).json({
      message: "days は 7, 30, 90, 365 のいずれかを指定してください。",
    });
  }

  try {
    await ensureAnalyticsSchema();

    const dates = getJstDateRange(days);
    const startDate = dates[0];
    const today = dates[dates.length - 1];
    const yesterday = addDaysToDateString(today, -1);

    // 1. 前日以前のサイト日別集計（新集計テーブル + 旧 ACCESS_TOTALS フォールバック）
    const siteRows = await fetchAll<DailySiteRow>(
      `
      SELECT ACCESS_DATE, PV, UU
      FROM ANALYTICS_DAILY_SITE
      WHERE ACCESS_DATE BETWEEN ? AND ?
      `,
      [startDate, yesterday]
    );
    const siteMap = new Map<string, { pv: number; uu: number }>();
    for (const row of siteRows) {
      siteMap.set(row.ACCESS_DATE, {
        pv: Number(row.PV) || 0,
        uu: Number(row.UU) || 0,
      });
    }

    const legacySiteRows = await fetchAll<LegacySiteRow>(
      `
      SELECT ACCESS_DATE, SUM(ACCESS_COUNT) AS LEGACY_UU
      FROM ACCESS_TOTALS
      WHERE ACCESS_DATE BETWEEN ? AND ?
      GROUP BY ACCESS_DATE
      `,
      [startDate, yesterday]
    );
    const legacySiteMap = new Map<string, number>();
    for (const row of legacySiteRows) {
      const uu = Number(row.LEGACY_UU) || 0;
      if (uu > 0 && !siteMap.has(row.ACCESS_DATE)) {
        legacySiteMap.set(row.ACCESS_DATE, uu);
      }
    }

    // 2. 当日分（JST）の生ログから速報値を集計
    const todayRawRows = await fetchAll<RawAccessLogRow>(
      `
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
      `,
      [today]
    );
    const todayStats = aggregateRawLogRows(todayRawRows, today);

    // 3. 日別推移配列とサマリーを構築
    let hasLegacyFallback = false;
    let totalPv = 0;
    let totalUu = 0;

    const daily = dates.map((date) => {
      if (date === today) {
        const pv = todayStats.site.pv;
        const uu = todayStats.site.uu;
        totalPv += pv;
        totalUu += uu;
        return {
          date,
          pv,
          uu,
          isProvisional: true,
          isLegacy: false,
        };
      }

      const aggregated = siteMap.get(date);
      if (aggregated) {
        totalPv += aggregated.pv;
        totalUu += aggregated.uu;
        return {
          date,
          pv: aggregated.pv,
          uu: aggregated.uu,
          isProvisional: false,
          isLegacy: false,
        };
      }

      const legacyUu = legacySiteMap.get(date);
      if (legacyUu !== undefined) {
        hasLegacyFallback = true;
        totalPv += legacyUu;
        totalUu += legacyUu;
        return {
          date,
          pv: legacyUu,
          uu: legacyUu,
          isProvisional: false,
          isLegacy: true,
        };
      }

      return {
        date,
        pv: 0,
        uu: 0,
        isProvisional: false,
        isLegacy: false,
      };
    });

    // 4. 記事別ランキング（新集計 + 旧 ACCESS_TOTALS 未集計日補完 + 当日速報）
    const postAggRows = await fetchAll<PostAggRow>(
      `
      SELECT POST_ID, SUM(PV) AS PV, SUM(UU) AS UU
      FROM ANALYTICS_DAILY_POSTS
      WHERE ACCESS_DATE BETWEEN ? AND ?
      GROUP BY POST_ID
      `,
      [startDate, yesterday]
    );

    const legacyPostRows = await fetchAll<PostAggRow>(
      `
      SELECT
        t.POST_ID,
        SUM(t.ACCESS_COUNT) AS PV,
        SUM(t.ACCESS_COUNT) AS UU
      FROM
        ACCESS_TOTALS t
      WHERE
        t.ACCESS_DATE BETWEEN ? AND ?
        AND NOT EXISTS (
          SELECT 1
          FROM ANALYTICS_DAILY_POSTS p
          WHERE p.ACCESS_DATE = t.ACCESS_DATE
            AND p.POST_ID = t.POST_ID
        )
      GROUP BY
        t.POST_ID
      `,
      [startDate, yesterday]
    );

    const postTotalsMap = new Map<number, { pv: number; uu: number }>();
    const mergePost = (postId: number, pv: number, uu: number) => {
      const current = postTotalsMap.get(postId) ?? { pv: 0, uu: 0 };
      current.pv += pv;
      current.uu += uu;
      postTotalsMap.set(postId, current);
    };

    for (const row of postAggRows) {
      mergePost(Number(row.POST_ID), Number(row.PV) || 0, Number(row.UU) || 0);
    }
    for (const row of legacyPostRows) {
      mergePost(Number(row.POST_ID), Number(row.PV) || 0, Number(row.UU) || 0);
    }
    for (const [postId, counts] of todayStats.posts.entries()) {
      mergePost(postId, counts.pv, counts.uu);
    }

    const sortedTopEntries = Array.from(postTotalsMap.entries())
      .sort((a, b) => {
        if (b[1].pv !== a[1].pv) return b[1].pv - a[1].pv;
        if (b[1].uu !== a[1].uu) return b[1].uu - a[1].uu;
        return b[0] - a[0];
      })
      .slice(0, 20);

    const postMetaMap = new Map<number, PostMetaRow>();
    if (sortedTopEntries.length > 0) {
      const placeholders = sortedTopEntries.map(() => "?").join(", ");
      const topPostIds = sortedTopEntries.map(([postId]) => postId);
      const metaRows = await fetchAll<PostMetaRow>(
        `
        SELECT
          p.ID,
          p.TITLE,
          c.NAME AS CATEGORY_NAME
        FROM
          POSTS p
        LEFT JOIN CATEGORIES c
          ON p.CATEGORY_ID = c.ID
        WHERE
          p.ID IN (${placeholders})
        `,
        topPostIds
      );
      for (const meta of metaRows) {
        postMetaMap.set(Number(meta.ID), meta);
      }
    }

    const topPosts = sortedTopEntries.map(([postId, counts]) => {
      const meta = postMetaMap.get(postId);
      return {
        postId,
        title: meta?.TITLE ?? `記事 #${postId}`,
        categoryName: meta?.CATEGORY_NAME ?? "未分類",
        pv: counts.pv,
        uu: counts.uu,
      };
    });

    // 5. 参照元ホスト別集計（前日以前 + 当日速報）
    const referrerAggRows = await fetchAll<ReferrerAggRow>(
      `
      SELECT REFERRER_HOST, SUM(PV) AS PV, SUM(UU) AS UU
      FROM ANALYTICS_DAILY_REFERRERS
      WHERE ACCESS_DATE BETWEEN ? AND ?
      GROUP BY REFERRER_HOST
      `,
      [startDate, yesterday]
    );

    const refTotalsMap = new Map<string, { pv: number; uu: number }>();
    const mergeReferrer = (host: string, pv: number, uu: number) => {
      const current = refTotalsMap.get(host) ?? { pv: 0, uu: 0 };
      current.pv += pv;
      current.uu += uu;
      refTotalsMap.set(host, current);
    };

    for (const row of referrerAggRows) {
      mergeReferrer(
        row.REFERRER_HOST,
        Number(row.PV) || 0,
        Number(row.UU) || 0
      );
    }
    for (const [host, counts] of todayStats.referrers.entries()) {
      mergeReferrer(host, counts.pv, counts.uu);
    }

    let totalReferrerPv = 0;
    for (const counts of refTotalsMap.values()) {
      totalReferrerPv += counts.pv;
    }

    const referrers = Array.from(refTotalsMap.entries())
      .sort((a, b) => {
        if (b[1].pv !== a[1].pv) return b[1].pv - a[1].pv;
        if (b[1].uu !== a[1].uu) return b[1].uu - a[1].uu;
        return a[0].localeCompare(b[0]);
      })
      .slice(0, 15)
      .map(([host, counts]) => ({
        host,
        pv: counts.pv,
        uu: counts.uu,
        ratio:
          totalReferrerPv > 0 ? round1((counts.pv / totalReferrerPv) * 100) : 0,
      }));

    // 6. デバイス種別集計（前日以前 + 当日速報）
    const deviceAggRows = await fetchAll<DeviceAggRow>(
      `
      SELECT DEVICE_TYPE, SUM(PV) AS PV, SUM(UU) AS UU
      FROM ANALYTICS_DAILY_DEVICES
      WHERE ACCESS_DATE BETWEEN ? AND ?
      GROUP BY DEVICE_TYPE
      `,
      [startDate, yesterday]
    );

    const deviceTotalsMap = new Map<DeviceType, { pv: number; uu: number }>();
    for (const deviceType of ALL_DEVICE_TYPES) {
      deviceTotalsMap.set(deviceType, { pv: 0, uu: 0 });
    }

    const mergeDevice = (rawType: string, pv: number, uu: number) => {
      const type: DeviceType = ALL_DEVICE_TYPES.includes(rawType as DeviceType)
        ? (rawType as DeviceType)
        : "other";
      const current = deviceTotalsMap.get(type)!;
      current.pv += pv;
      current.uu += uu;
    };

    for (const row of deviceAggRows) {
      mergeDevice(row.DEVICE_TYPE, Number(row.PV) || 0, Number(row.UU) || 0);
    }
    for (const [deviceType, counts] of todayStats.devices.entries()) {
      mergeDevice(deviceType, counts.pv, counts.uu);
    }

    let totalDevicePv = 0;
    for (const counts of deviceTotalsMap.values()) {
      totalDevicePv += counts.pv;
    }

    const devices = Array.from(deviceTotalsMap.entries())
      .sort((a, b) => b[1].pv - a[1].pv)
      .map(([deviceType, counts]) => ({
        deviceType,
        pv: counts.pv,
        uu: counts.uu,
        ratio:
          totalDevicePv > 0 ? round1((counts.pv / totalDevicePv) * 100) : 0,
      }));

    res.set("Cache-Control", "no-store");
    return res.json({
      range: {
        days,
        startDate,
        endDate: today,
        timezone: ANALYTICS_TIMEZONE,
      },
      summary: {
        totalPv,
        totalUu,
        avgDailyPv: round1(totalPv / days),
        avgDailyUu: round1(totalUu / days),
        todayPv: todayStats.site.pv,
        todayUu: todayStats.site.uu,
        pvPerUu: totalUu > 0 ? round2(totalPv / totalUu) : 0,
      },
      daily,
      topPosts,
      referrers,
      devices,
      hasLegacyFallback,
    });
  } catch (error) {
    console.error("アクセス解析データ取得エラー:", error);
    return res
      .status(500)
      .json({ message: "アクセス解析データの取得に失敗しました。" });
  }
});

export default router;
