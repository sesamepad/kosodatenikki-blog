import dotenv from "dotenv";
dotenv.config();

import { runLinkCheck } from "../utils/linkChecker";

async function run(): Promise<void> {
  try {
    const summary = await runLinkCheck({ triggerType: "scheduled" });
    console.log(
      `[${summary.finishedAt ?? summary.startedAt}] リンク・画像チェック完了: 記事=${summary.postsChecked}件, 項目=${summary.totalItems}件, 正常=${summary.okCount}件, リンク切れ/欠落=${summary.brokenCount}件, 要確認=${summary.warningCount}件`
    );
  } catch (err: unknown) {
    if (err instanceof Error && err.message === "LINK_CHECK_ALREADY_RUNNING") {
      console.log("リンク・画像チェックはすでに実行中のためスキップしました");
      return;
    }
    throw err;
  }
}

run().catch((err) => {
  console.error("リンク・画像チェックバッチ実行エラー:", err);
  process.exit(1);
});
