import dotenv from "dotenv";
dotenv.config();

import { publishDueScheduledPosts } from "../utils/scheduledPosts";

async function run(): Promise<void> {
  const { publishedIds, checkedAtJst } = await publishDueScheduledPosts();
  if (publishedIds.length > 0) {
    console.log(
      `[${checkedAtJst}] 予約投稿を公開しました: POST_ID=${publishedIds.join(", ")}`
    );
  }
}

run().catch((err) => {
  console.error("予約投稿バッチ実行エラー:", err);
  process.exit(1);
});
