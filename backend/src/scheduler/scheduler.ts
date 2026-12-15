import { exec } from "child_process";
import cron from "node-cron";

// 毎日0:00（JST）にアクセスログ集計
cron.schedule("0 0 * * *", () => {
  exec("node ./dist/scripts/accessLogBatch.js", (err, stdout, stderr) => {
    if (err) console.error(err);
    else console.log(stdout);
  });
}, { timezone: "Asia/Tokyo" });

// 毎日0:05（JST）に人気記事集計
cron.schedule("5 0 * * *", () => {
  exec("node ./dist/scripts/popularPosts.js", (err, stdout, stderr) => {
    if (err) console.error(err);
    else console.log(stdout);
  });
}, { timezone: "Asia/Tokyo" });

// 毎月1日1:00に使用済みトークン削除
cron.schedule("0 1 1 * *", () => {
  exec("node ./dist/scripts/cleadRevokedTokens.js", (err, stdout, stderr) => {
    if (err) console.error(err);
    else console.log(stdout);
  });
});
