import express from "express";
import { verifyToken } from "../../middleware/authMiddleware";
import {
  createPreviewTokenForPost,
  DEFAULT_PREVIEW_EXPIRY_HOURS,
  listPreviewTokensForPost,
  revokePreviewToken,
} from "../../utils/previewTokens";

const router = express.Router();

// 指定記事の発行済みプレビューリンク一覧（トークン本体は返さない）
router.get("/:id/preview-tokens", verifyToken, async (req, res) => {
  const postId = Number(req.params.id);
  if (!Number.isInteger(postId) || postId <= 0) {
    return res.status(400).json({ error: "不正な記事IDです" });
  }

  try {
    const tokens = await listPreviewTokensForPost(postId);
    res.set("Cache-Control", "no-store");
    return res.status(200).json({ tokens });
  } catch (error) {
    console.error("プレビューリンク一覧取得エラー:", error);
    return res
      .status(500)
      .json({ error: "プレビューリンク一覧の取得に失敗しました" });
  }
});

// 新しい期限付きプレビューリンクを発行（平文 URL は発行直後のレスポンスで一度だけ返却）
router.post("/:id/preview-tokens", verifyToken, async (req, res) => {
  const postId = Number(req.params.id);
  const rawHours = req.body?.expiresInHours;
  const expiresInHours =
    rawHours === undefined || rawHours === null
      ? DEFAULT_PREVIEW_EXPIRY_HOURS
      : Number(rawHours);

  try {
    const result = await createPreviewTokenForPost(postId, expiresInHours);
    if (!result.ok) {
      return res.status(result.statusCode).json({ error: result.error });
    }

    res.set("Cache-Control", "no-store");
    return res.status(201).json(result.token);
  } catch (error) {
    console.error("プレビューリンク発行エラー:", error);
    return res
      .status(500)
      .json({ error: "プレビューリンクの発行に失敗しました" });
  }
});

// 発行済みプレビューリンクを即時失効させる
router.delete(
  "/:id/preview-tokens/:tokenId",
  verifyToken,
  async (req, res) => {
    const postId = Number(req.params.id);
    const tokenId = Number(req.params.tokenId);

    if (
      !Number.isInteger(postId) ||
      postId <= 0 ||
      !Number.isInteger(tokenId) ||
      tokenId <= 0
    ) {
      return res.status(400).json({ error: "不正なパラメータです" });
    }

    try {
      const revoked = await revokePreviewToken(postId, tokenId);
      if (!revoked) {
        return res
          .status(404)
          .json({ error: "有効なプレビューリンクが見つかりません" });
      }
      res.set("Cache-Control", "no-store");
      return res.status(200).json({ success: true });
    } catch (error) {
      console.error("プレビューリンク失効エラー:", error);
      return res
        .status(500)
        .json({ error: "プレビューリンクの失効に失敗しました" });
    }
  }
);

export default router;
