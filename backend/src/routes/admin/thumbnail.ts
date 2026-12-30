import express from "express";
import fs from "fs/promises";
import path from "path";
import { verifyToken } from "../../middleware/authMiddleware";
import { isErrnoException } from "../../utils/errors";
import { imageUpload, saveOptimizedThumbnail } from "../../utils/imageUpload";
import { getPostDirPath } from "../../utils/postFiles";

const router = express.Router();

// 新規サムネイル画像追加
router.post(
  "/",
  verifyToken,
  imageUpload.single("thumbnail"),
  async (req, res) => {
    try {
      const { postId } = req.body;
      const file = req.file;

      if (!file || !postId) {
        return res
          .status(400)
          .json({ message: "ファイルまたはpostIdが不足しています" });
      }

      const outputPath = path.join(getPostDirPath(postId), "cover.jpg");

      // EXIF回転反映・メタデータ除去・リサイズ・JPEG最適化して保存（失敗時は元画像フォールバック）
      const saved = await saveOptimizedThumbnail(file.buffer, outputPath);

      return res.status(200).json({
        message: "画像を保存しました",
        path: saved.filePath,
        optimization: {
          originalBytes: saved.originalBytes,
          savedBytes: saved.savedBytes,
          width: saved.width,
          height: saved.height,
          format: saved.format,
          fallbackUsed: saved.fallbackUsed,
        },
      });
    } catch (error) {
      console.error("サムネイルアップロードエラー:", error);
      return res
        .status(500)
        .json({ message: "画像の保存中にエラーが発生しました" });
    }
  }
);

// サムネイル画像削除
router.delete("/", verifyToken, async (req, res) => {
  const postId = req.query.id as string;

  if (!postId) {
    return res.status(400).json({ message: "id が指定されていません" });
  }

  const imagePath = path.join(getPostDirPath(postId), "cover.jpg");

  try {
    await fs.unlink(imagePath);
    return res.status(200).json({ message: "画像を削除しました" });
  } catch (error: unknown) {
    if (isErrnoException(error) && error.code === "ENOENT") {
      return res.status(404).json({ message: "画像ファイルが存在しません" });
    }
    console.error("削除中のエラー:", error);
    return res
      .status(500)
      .json({ message: "画像の削除中にエラーが発生しました" });
  }
});

export default router;
