import fsSync from "fs";
import path from "path";

const ALLOWED_IMAGE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".gif", ".webp"];

export function truncateStringToBytes(str: string, maxBytes: number): string {
  const encoder = new TextEncoder();

  // 文字単位で確認しながら切り詰める（絵文字対応）
  let result = "";
  let totalBytes = 0;

  for (const char of str) {
    const charBytes = encoder.encode(char).length;

    if (totalBytes + charBytes > maxBytes) {
      break;
    }

    result += char;
    totalBytes += charBytes;
  }

  return result;
}

export function getPostDirPath(postId: string | number): string {
  return path.resolve(__dirname, "../../posts", String(postId));
}

export function getPostImageFilenames(baseDir: string): string[] {
  if (!fsSync.existsSync(baseDir)) {
    return [];
  }

  const files = fsSync.readdirSync(baseDir);
  return files.filter((file) => {
    const ext = path.extname(file).toLowerCase();
    const name = path.basename(file, ext).toLowerCase();
    return ALLOWED_IMAGE_EXTENSIONS.includes(ext) && name !== "cover";
  });
}
