import { exec } from "child_process";
import cron from "node-cron";
import { ANALYTICS_TIMEZONE } from "../utils/analytics";

const CRON_OPTIONS = { timezone: ANALYTICS_TIMEZONE };
let isPublishScheduledRunning = false;

// 毎分 (Asia/Tokyo) に公開予定時刻を過ぎた予約投稿記事を公開へ遷移
cron.schedule(
  "* * * * *",
  () => {
    if (isPublishScheduledRunning) return;
    isPublishScheduledRunning = true;
    exec(
      "node ./dist/scripts/publishScheduledPosts.js",
      (err, stdout, stderr) => {
        isPublishScheduledRunning = false;
        if (err) {
          console.error(err);
          if (stderr) console.error(stderr);
        } else if (stdout.trim()) {
          console.log(stdout.trim());
        }
      }
    );
  },
  CRON_OPTIONS
);

// 毎日 0:00 (Asia/Tokyo) にアクセスログ集計
cron.schedule(
  "0 0 * * *",
  () => {
    exec("node ./dist/scripts/accessLogBatch.js", (err, stdout, stderr) => {
      if (err) {
        console.error(err);
        if (stderr) console.error(stderr);
      } else {
        console.log(stdout);
      }
    });
  },
  CRON_OPTIONS
);

// 毎日 0:05 (Asia/Tokyo) に人気記事集計
cron.schedule(
  "5 0 * * *",
  () => {
    exec("node ./dist/scripts/popularPosts.js", (err, stdout, stderr) => {
      if (err) {
        console.error(err);
        if (stderr) console.error(stderr);
      } else {
        console.log(stdout);
      }
    });
  },
  CRON_OPTIONS
);

// 毎月1日 1:00 (Asia/Tokyo) に使用済みトークン削除
cron.schedule(
  "0 1 1 * *",
  () => {
    exec("node ./dist/scripts/cleadRevokedTokens.js", (err, stdout, stderr) => {
      if (err) {
        console.error(err);
        if (stderr) console.error(stderr);
      } else {
        console.log(stdout);
      }
    });
  },
  CRON_OPTIONS
);
