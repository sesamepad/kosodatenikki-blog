import fs from "fs/promises";
import multer from "multer";
import path from "path";
import sharp from "sharp";

const MAX_IMAGE_FILE_SIZE = 5 * 1024 * 1024; // 最大5MB

export const DEFAULT_IMAGE_MAX_WIDTH = 1920;
export const DEFAULT_THUMBNAIL_MAX_WIDTH = 1200;
export const DEFAULT_WEBP_QUALITY = 82;
export const DEFAULT_JPEG_QUALITY = 82;

export type SavedImageResult = {
  fileName: string;
  filePath: string;
  originalBytes: number;
  savedBytes: number;
  width: number | null;
  height: number | null;
  format: string | null;
  fallbackUsed: boolean;
};

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function parseQuality(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 100
    ? parsed
    : fallback;
}

function isWebpEnabledByEnv(): boolean {
  const raw = process.env.IMAGE_WEBP_ENABLED?.trim().toLowerCase();
  if (raw === "false" || raw === "0") return false;
  return true;
}

function sanitizeBaseFilename(originalName: string): string {
  const base = path.basename(originalName || "").trim();
  if (!base || base === "." || base === "..") {
    return "image.jpg";
  }
  return base;
}

function replaceExtension(fileName: string, newExt: string): string {
  const ext = path.extname(fileName);
  const stem = ext ? fileName.slice(0, -ext.length) : fileName;
  return `${stem || "image"}${newExt}`;
}

function avoidCoverFilenameCollision(fileName: string): string {
  if (fileName.toLowerCase() === "cover.jpg") {
    return "image-cover.jpg";
  }
  return fileName;
}

export const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_FILE_SIZE },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith("image/")) {
      cb(null, true);
    } else {
      cb(new Error("画像ファイルのみアップロード可能です"));
    }
  },
});

/**
 * 記事本文用画像を最適化して保存する。
 * - EXIF の回転情報を反映し、EXIF（GPS 位置情報等）およびメタデータを除去
 * - 最大幅（既定 1920px）へ縦横比保持・拡大なしでリサイズ
 * - 通常画像（JPEG / PNG（透過維持）/ 静止画 WebP 等）は新規アップロードから WebP へ変換
 * - アニメーション GIF はアニメーションを維持したまま .gif としてリサイズ最適化
 * - 変換失敗時は元画像バッファをそのまま保存し、アップロード自体を失敗させない
 */
export async function saveOptimizedPostImage(
  buffer: Buffer,
  dirPath: string,
  originalName: string,
  options?: {
    maxWidth?: number;
    enableWebp?: boolean;
    webpQuality?: number;
    jpegQuality?: number;
  }
): Promise<SavedImageResult> {
  await fs.mkdir(dirPath, { recursive: true });

  const safeOriginalName = avoidCoverFilenameCollision(
    sanitizeBaseFilename(originalName)
  );
  const maxWidth =
    options?.maxWidth ??
    parsePositiveInt(process.env.IMAGE_MAX_WIDTH, DEFAULT_IMAGE_MAX_WIDTH);
  const enableWebp = options?.enableWebp ?? isWebpEnabledByEnv();
  const webpQuality =
    options?.webpQuality ??
    parseQuality(process.env.IMAGE_WEBP_QUALITY, DEFAULT_WEBP_QUALITY);
  const jpegQuality =
    options?.jpegQuality ??
    parseQuality(process.env.IMAGE_JPEG_QUALITY, DEFAULT_JPEG_QUALITY);

  try {
    const metadata = await sharp(buffer, { animated: true }).metadata();
    const isAnimated = (metadata.pages ?? 1) > 1;

    // 1. アニメーション GIF: フレームを壊さないよう animated: true のまま .gif として保持・リサイズ
    if (metadata.format === "gif" && isAnimated) {
      const targetName = avoidCoverFilenameCollision(
        replaceExtension(safeOriginalName, ".gif")
      );
      const outputPath = path.join(dirPath, targetName);
      const { data, info } = await sharp(buffer, { animated: true })
        .resize({ width: maxWidth, withoutEnlargement: true })
        .gif()
        .toBuffer({ resolveWithObject: true });

      await fs.writeFile(outputPath, data);
      return {
        fileName: targetName,
        filePath: outputPath,
        originalBytes: buffer.length,
        savedBytes: data.length,
        width: info.width,
        height: info.height,
        format: info.format,
        fallbackUsed: false,
      };
    }

    // 2. アニメーション WebP: アニメーションを維持したままリサイズ・再圧縮
    if (metadata.format === "webp" && isAnimated) {
      const targetName = avoidCoverFilenameCollision(
        replaceExtension(safeOriginalName, ".webp")
      );
      const outputPath = path.join(dirPath, targetName);
      const { data, info } = await sharp(buffer, { animated: true })
        .resize({ width: maxWidth, withoutEnlargement: true })
        .webp({ quality: webpQuality, effort: 4 })
        .toBuffer({ resolveWithObject: true });

      await fs.writeFile(outputPath, data);
      return {
        fileName: targetName,
        filePath: outputPath,
        originalBytes: buffer.length,
        savedBytes: data.length,
        width: info.width,
        height: info.height,
        format: info.format,
        fallbackUsed: false,
      };
    }

    // 3. 静止画（JPEG / 透過含む PNG / 静止 WebP / HEIF 等）
    // .rotate() で EXIF 向きをピクセルに焼き込み、.withMetadata() を呼ばないことで EXIF/GPS を完全除去
    const pipeline = sharp(buffer)
      .rotate()
      .resize({ width: maxWidth, withoutEnlargement: true });

    if (enableWebp) {
      const targetName = avoidCoverFilenameCollision(
        replaceExtension(safeOriginalName, ".webp")
      );
      const outputPath = path.join(dirPath, targetName);
      const { data, info } = await pipeline
        .webp({ quality: webpQuality, effort: 4 })
        .toBuffer({ resolveWithObject: true });

      await fs.writeFile(outputPath, data);
      return {
        fileName: targetName,
        filePath: outputPath,
        originalBytes: buffer.length,
        savedBytes: data.length,
        width: info.width,
        height: info.height,
        format: info.format,
        fallbackUsed: false,
      };
    }

    // WebP 無効設定時: 透過 PNG は透過維持の PNG、それ以外は最適化 JPEG として保存
    if (metadata.format === "png" && metadata.hasAlpha) {
      const targetName = avoidCoverFilenameCollision(
        replaceExtension(safeOriginalName, ".png")
      );
      const outputPath = path.join(dirPath, targetName);
      const { data, info } = await pipeline
        .png({ compressionLevel: 9 })
        .toBuffer({ resolveWithObject: true });

      await fs.writeFile(outputPath, data);
      return {
        fileName: targetName,
        filePath: outputPath,
        originalBytes: buffer.length,
        savedBytes: data.length,
        width: info.width,
        height: info.height,
        format: info.format,
        fallbackUsed: false,
      };
    }

    const targetName = avoidCoverFilenameCollision(
      replaceExtension(safeOriginalName, ".jpg")
    );
    const outputPath = path.join(dirPath, targetName);
    const { data, info } = await pipeline
      .flatten({ background: { r: 255, g: 255, b: 255 } })
      .jpeg({ quality: jpegQuality, mozjpeg: true, progressive: true })
      .toBuffer({ resolveWithObject: true });

    await fs.writeFile(outputPath, data);
    return {
      fileName: targetName,
      filePath: outputPath,
      originalBytes: buffer.length,
      savedBytes: data.length,
      width: info.width,
      height: info.height,
      format: info.format,
      fallbackUsed: false,
    };
  } catch (error) {
    console.warn(
      "画像最適化に失敗したため元画像をそのまま保存します:",
      error instanceof Error ? error.message : String(error)
    );
    const fallbackPath = path.join(dirPath, safeOriginalName);
    await fs.writeFile(fallbackPath, buffer);
    return {
      fileName: safeOriginalName,
      filePath: fallbackPath,
      originalBytes: buffer.length,
      savedBytes: buffer.length,
      width: null,
      height: null,
      format: null,
      fallbackUsed: true,
    };
  }
}

/**
 * サムネイル画像（cover.jpg）を最適化して保存する。
 * 既存記事カード・記事詳細・SNS OGP（og:image）すべてが /images/:id/cover.jpg を参照しているため、
 * 形式は JPEG（cover.jpg）を維持しつつ、EXIF回転反映・メタデータ除去・最大幅1200pxリサイズ・mozjpeg 最適化を適用する。
 * 変換失敗時は元画像バッファをそのまま保存し、アップロード自体を失敗させない。
 */
export async function saveOptimizedThumbnail(
  buffer: Buffer,
  outputPath: string,
  options?: {
    maxWidth?: number;
    jpegQuality?: number;
  }
): Promise<SavedImageResult> {
  await fs.mkdir(path.dirname(outputPath), { recursive: true });

  const fileName = path.basename(outputPath);
  const maxWidth =
    options?.maxWidth ??
    parsePositiveInt(
      process.env.THUMBNAIL_MAX_WIDTH,
      DEFAULT_THUMBNAIL_MAX_WIDTH
    );
  const jpegQuality =
    options?.jpegQuality ??
    parseQuality(process.env.IMAGE_JPEG_QUALITY, DEFAULT_JPEG_QUALITY);

  try {
    const { data, info } = await sharp(buffer)
      .rotate()
      .resize({ width: maxWidth, withoutEnlargement: true })
      .flatten({ background: { r: 255, g: 255, b: 255 } })
      .jpeg({ quality: jpegQuality, mozjpeg: true, progressive: true })
      .toBuffer({ resolveWithObject: true });

    await fs.writeFile(outputPath, data);
    return {
      fileName,
      filePath: outputPath,
      originalBytes: buffer.length,
      savedBytes: data.length,
      width: info.width,
      height: info.height,
      format: info.format,
      fallbackUsed: false,
    };
  } catch (error) {
    console.warn(
      "サムネイル最適化に失敗したため元画像をそのまま保存します:",
      error instanceof Error ? error.message : String(error)
    );
    await fs.writeFile(outputPath, buffer);
    return {
      fileName,
      filePath: outputPath,
      originalBytes: buffer.length,
      savedBytes: buffer.length,
      width: null,
      height: null,
      format: null,
      fallbackUsed: true,
    };
  }
}
