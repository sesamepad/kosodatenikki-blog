import dotenv from "dotenv";
dotenv.config();

import { runAccessLogAggregation } from "../utils/accessAggregation";

(async () => {
  try {
    const summary = await runAccessLogAggregation();
    console.log(
      `✅ アクセス集計完了 (JST=${summary.todayJst}, 対象日=${
        summary.processedDates.length > 0
          ? summary.processedDates.join(",")
          : "なし"
      }, 生ログ削除=${summary.rawLogsDeleted}件, 期限切れ集計削除=${summary.aggregatedRowsDeleted}件)`
    );
  } catch (error) {
    console.error("❌ 集計バッチ失敗:", error);
    process.exitCode = 1;
  }
})();
