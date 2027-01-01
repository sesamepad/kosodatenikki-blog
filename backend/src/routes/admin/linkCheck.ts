import express from "express";
import { verifyToken } from "../../middleware/authMiddleware";
import {
  getLatestLinkCheckReport,
  reserveLinkCheckRun,
  runLinkCheck,
} from "../../utils/linkChecker";

const router = express.Router();

// 最新のリンク・画像チェック結果および実行履歴を取得
router.get("/", verifyToken, async (req, res) => {
  const rawStatus = String(req.query.status ?? "all").trim();
  const statusFilter: "all" | "broken" | "warning" =
    rawStatus === "broken" || rawStatus === "warning" ? rawStatus : "all";

  try {
    const report = await getLatestLinkCheckReport(statusFilter);
    res.set("Cache-Control", "no-store");
    return res.status(200).json(report);
  } catch (error) {
    console.error("リンクチェック結果取得エラー:", error);
    return res
      .status(500)
      .json({ error: "リンクチェック結果の取得に失敗しました" });
  }
});

// 管理画面から手動チェックを開始（多重実行を防止し、バックグラウンドで非同期実行）
router.post("/run", verifyToken, async (_req, res) => {
  try {
    const reserved = await reserveLinkCheckRun("manual");
    if (!reserved.ok) {
      return res.status(409).json({
        error:
          "現在リンク・画像チェックを実行中です。完了までお待ちください。",
      });
    }

    const runId = reserved.runId;

    // レスポンスタイムアウトを避けるため非同期で実行（失敗は DB へ記録しプロセスは止めない）
    void runLinkCheck({
      triggerType: "manual",
      existingRunId: runId,
    }).catch((err) => {
      console.error("手動リンクチェック実行エラー:", err);
    });

    res.set("Cache-Control", "no-store");
    return res.status(202).json({
      started: true,
      runId,
    });
  } catch (error) {
    console.error("手動リンクチェック起動エラー:", error);
    return res
      .status(500)
      .json({ error: "リンクチェックの開始に失敗しました" });
  }
});

export default router;
