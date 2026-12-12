import express from "express";
import rateLimit from "express-rate-limit";
import { verifyToken } from "../middleware/authMiddleware";
import {
  checkArticleWithGemini,
  GeminiConfigError,
} from "../utils/geminiArticleCheck";

const router = express.Router();
const MAX_CONTENT_LENGTH = 50000;

// Gemini API クォータ保護用のレートリミッター
const checkArticleLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15分
  max: 20, // 15分あたり最大20回
  standardHeaders: true,
  legacyHeaders: false,
  validate: { trustProxy: false },
  message: {
    message:
      "AIチェックの実行回数が上限に達しました。しばらく時間をおいてから再度お試しください。",
  },
});

router.post("/", verifyToken, checkArticleLimiter, async (req, res) => {
  const rawTitle = req.body?.title;
  const rawContent = req.body?.content;
  const rawCategoryName = req.body?.categoryName;

  const title = typeof rawTitle === "string" ? rawTitle.trim() : "";
  const content = typeof rawContent === "string" ? rawContent.trim() : "";
  const categoryName =
    typeof rawCategoryName === "string" && rawCategoryName.trim().length > 0
      ? rawCategoryName.trim()
      : undefined;

  if (!title && !content) {
    return res
      .status(400)
      .json({ message: "チェックするタイトルまたは本文を入力してください。" });
  }

  if (content.length > MAX_CONTENT_LENGTH) {
    return res.status(400).json({
      message: `本文は${MAX_CONTENT_LENGTH.toLocaleString()}文字以内で送信してください。`,
    });
  }

  try {
    const result = await checkArticleWithGemini({
      title,
      content,
      categoryName,
    });
    res.set("Cache-Control", "no-store");
    return res.status(200).json(result);
  } catch (error) {
    if (error instanceof GeminiConfigError) {
      return res.status(503).json({ message: error.message });
    }
    console.error("Gemini 記事チェックエラー:", error);
    const status =
      typeof error === "object" && error !== null && "status" in error
        ? Number((error as { status?: unknown }).status)
        : undefined;
    if (status === 429) {
      return res.status(429).json({
        message:
          "Gemini API の利用上限（レート制限）に達しました。しばらく時間をおいて再度お試しください。",
      });
    }
    if (status === 404) {
      return res.status(502).json({
        message:
          "指定された Gemini モデルが利用できません。環境変数 GEMINI_MODEL の設定を確認してください。",
      });
    }
    return res.status(500).json({
      message:
        "AIチェックの実行中にエラーが発生しました。時間をおいて再度お試しください。",
    });
  }
});

export default router;
