import express from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import fs from "fs/promises";
import path from "path";
import { resolveValidPreviewPost } from "../utils/previewTokens";
import { getPostsBaseDir } from "../utils/ssrHtml";

const router = express.Router();

const SAFE_IMAGE_FILENAME_REGEX =
  /^[a-zA-Z0-9._-]+\.(jpe?g|png|gif|webp|avif)$/i;

const IMAGE_MIME_MAP: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
};

// トークン総当たり対策のレート制限（同一 IP あたり 1 分間 60 リクエストまで）
const previewRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { trustProxy: false },
  keyGenerator: (req) => ipKeyGenerator(req.ip || ""),
  message: {
    error:
      "リクエスト回数が上限を超えました。しばらくしてから再度お試しください。",
  },
});

router.use(previewRateLimiter);

router.use((_req, res, next) => {
  res.set("X-Robots-Tag", "noindex, nofollow");
  res.set("Cache-Control", "no-store");
  res.set("Referrer-Policy", "no-referrer");
  next();
});

// 未ログインで下書き記事プレビュー本文を取得（管理情報・内部IDは返さない）
router.get("/:token", async (req, res) => {
  const token = String(req.params.token ?? "");

  try {
    const post = await resolveValidPreviewPost(token);
    if (!post) {
      return res
        .status(404)
        .json({ error: "プレビューページが見つかりません" });
    }

    return res.status(200).json({
      title: post.title,
      category: post.category,
      tags: post.tags,
      excerpt: post.excerpt,
      updateDate: post.updateDate,
      content: post.content,
      hasCoverImage: post.hasCoverImage,
      expiresAt: post.expiresAt,
    });
  } catch {
    // トークンを含むエラー情報はログに出力しない
    console.error("下書きプレビュー取得エラー");
    return res
      .status(500)
      .json({ error: "プレビューの読み込みに失敗しました" });
  }
});

// トークン検証付きの下書き画像・アイキャッチ配信（未ログインで記事内画像を表示するため）
router.get("/:token/images/:filename", async (req, res) => {
  const token = String(req.params.token ?? "");
  const filename = String(req.params.filename ?? "").trim();

  if (!SAFE_IMAGE_FILENAME_REGEX.test(filename)) {
    return res.status(404).type("text/plain").send("Not Found");
  }

  try {
    const post = await resolveValidPreviewPost(token);
    if (!post) {
      return res.status(404).type("text/plain").send("Not Found");
    }

    const postDir = path.resolve(getPostsBaseDir(), String(post.postId));
    const targetPath = path.resolve(postDir, filename);

    // ディレクトリトラバーサル防止
    if (!targetPath.startsWith(`${postDir}${path.sep}`)) {
      return res.status(404).type("text/plain").send("Not Found");
    }

    const fileBuffer = await fs.readFile(targetPath);
    const ext = path.extname(filename).toLowerCase();
    const contentType = IMAGE_MIME_MAP[ext] ?? "application/octet-stream";

    res.set("Content-Type", contentType);
    res.set("Cache-Control", "private, no-store");
    return res.status(200).send(fileBuffer);
  } catch {
    return res.status(404).type("text/plain").send("Not Found");
  }
});

export default router;
