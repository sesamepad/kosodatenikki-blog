import dotenv from "dotenv";
dotenv.config();

import fs from "fs/promises";
import * as path from "path";
import { fetchAll } from "../db";
import { PopularPostRankRow } from "../types/db";
import { addDaysToDateString, getJstDateString } from "../utils/analytics";

// 共通関数：ランキング取得（Asia/Tokyo 基準）
async function getRanking(period: "daily" | "weekly" | "monthly") {
  const todayJst = getJstDateString();
  let dateCondition = "";
  let dateParam = "";

  if (period === "daily") {
    dateCondition = "a.ACCESS_DATE = ?";
    dateParam = addDaysToDateString(todayJst, -1);
  } else if (period === "weekly") {
    dateCondition = "a.ACCESS_DATE >= ?";
    dateParam = addDaysToDateString(todayJst, -7);
  } else {
    dateCondition = "a.ACCESS_DATE >= ?";
    dateParam = addDaysToDateString(todayJst, -30);
  }

  const sql = `
    SELECT
      a.POST_ID AS ID,
      b.TITLE,
      c.NAME AS CATEGORY_NAME
    FROM
      ACCESS_TOTALS a
    JOIN POSTS b
      ON a.POST_ID = b.ID
    JOIN CATEGORIES c
      ON b.CATEGORY_ID = c.ID
    WHERE
      ${dateCondition}
      AND b.STATUS = 'released'
    GROUP BY
      a.POST_ID, b.TITLE, c.NAME
    ORDER BY
      SUM(a.ACCESS_COUNT) DESC
    LIMIT
      10
  `;

  let rows = await fetchAll<PopularPostRankRow>(sql, [dateParam]);

  // 10件未満だった場合、重複を避けつつ最新の公開記事ID降順で補填する
  if (rows.length < 10) {
    const existingIds = new Set(rows.map((r) => r.ID));
    const addSql = `
      SELECT
        a.ID,
        a.TITLE,
        b.NAME AS CATEGORY_NAME
      FROM
        POSTS a
      JOIN CATEGORIES b
        ON a.CATEGORY_ID = b.ID
      WHERE
        a.STATUS = 'released'
      ORDER BY
        a.ID DESC
      LIMIT 20
    `;
    const candidates = await fetchAll<PopularPostRankRow>(addSql);
    for (const candidate of candidates) {
      if (rows.length >= 10) break;
      if (!existingIds.has(candidate.ID)) {
        rows.push(candidate);
        existingIds.add(candidate.ID);
      }
    }
  }

  return rows.map((row, index) => ({
    rank: index + 1,
    id: String(row.ID),
    title: row.TITLE,
    category_name: row.CATEGORY_NAME,
  }));
}

// メイン処理
(async () => {
  try {
    const result = {
      daily: await getRanking("daily"),
      weekly: await getRanking("weekly"),
      monthly: await getRanking("monthly"),
    };

    const outputPath = path.join(__dirname, "../data/popular_posts.json");
    await fs.writeFile(outputPath, JSON.stringify(result, null, 2), "utf-8");

    console.log("✅ popular_posts.json を出力しました");
  } catch (error) {
    console.error("❌ popular_posts.json の出力に失敗しました:", error);
    process.exitCode = 1;
  }
})();
