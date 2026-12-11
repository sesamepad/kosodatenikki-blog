import fs from "fs/promises";
import multer from "multer";
import path from "path";
import sharp from "sharp";

const MAX_IMAGE_FILE_SIZE = 5 * 1024 * 1024; // 最大5MB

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

export async function saveBufferAsJpeg(
  buffer: Buffer,
  outputPath: string
): Promise<void> {
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await sharp(buffer).jpeg({ quality: 90 }).toFile(outputPath);
}
