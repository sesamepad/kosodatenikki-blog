import express from "express";
import fs from "fs/promises";
import path from "path";
import { verifyToken } from "../../middleware/authMiddleware";
import { isErrnoException } from "../../utils/errors";
import { imageUpload, saveOptimizedPostImage } from "../../utils/imageUpload";
import { getPostDirPath } from "../../utils/postFiles";

const router = express.Router();

// 画像追加（cover.jpg 以外）
router.post(
  "/",
  verifyToken,
  imageUpload.single("image"),
  async (req, res) => {
    try {
      const { postId } = req.body;
      const file = req.file;

      if (!file || !postId) {
        return res
          .status(400)
          .json({ message: "ファイルまたは postId が不足しています" });
      }

      const dirPath = getPostDirPath(postId);
      const saved = await saveOptimizedPostImage(
        file.buffer,
        dirPath,
        file.originalname
      );

      return res.status(200).json({
        message: "画像を保存しました",
        name: saved.fileName,
        url: `images/${postId}/${saved.fileName}`,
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
      console.error("画像アップロードエラー:", error);
      return res
        .status(500)
        .json({ message: "画像の保存中にエラーが発生しました" });
    }
  }
);

// 画像一覧取得（cover.jpg を除外）
router.get("/", verifyToken, async (req, res) => {
  const postId = req.query.postId as string;

  if (!postId) {
    return res.status(400).json({ message: "postId が指定されていません" });
  }

  const dirPath = getPostDirPath(postId);

  try {
    const files = await fs.readdir(dirPath);

    // cover.jpg を除き、画像ファイルのみ抽出
    const imageFiles = files.filter(
      (file) =>
        file.toLowerCase() !== "cover.jpg" &&
        /\.(jpg|jpeg|png|gif|webp)$/i.test(file)
    );

    const images = imageFiles.map((fileName) => ({
      name: fileName,
      url: `images/${postId}/${fileName}`,
    }));

    return res.status(200).json(images);
  } catch (error: unknown) {
    if (isErrnoException(error) && error.code === "ENOENT") {
      return res.status(200).json([]);
    }
    console.error("画像一覧取得エラー:", error);
    return res
      .status(500)
      .json({ message: "画像一覧取得中にエラーが発生しました" });
  }
});

// 画像削除（cover.jpg 以外）
router.delete("/", verifyToken, async (req, res) => {
  const { postId, name } = req.query;

  if (!postId || !name) {
    return res
      .status(400)
      .json({ message: "postIdまたはnameが指定されていません" });
  }

  if (String(name).toLowerCase() === "cover.jpg") {
    return res.status(400).json({ message: "cover.jpg は削除できません" });
  }

  const filePath = path.join(getPostDirPath(String(postId)), String(name));

  try {
    await fs.unlink(filePath);
    return res.status(200).json({ message: "画像を削除しました" });
  } catch (error: unknown) {
    if (isErrnoException(error) && error.code === "ENOENT") {
      return res.status(404).json({ message: "画像ファイルが存在しません" });
    }
    console.error("削除中のエラー:", error);
    return res
      .status(500)
      .json({ message: "画像削除中にエラーが発生しました" });
  }
});

export default router;
