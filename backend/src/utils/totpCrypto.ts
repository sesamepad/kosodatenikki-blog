import crypto from "crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const VERSION_PREFIX = "v1";

let warnedFallbackKey = false;

function getEncryptionKey(): Buffer {
  const rawKey = process.env.TOTP_ENCRYPTION_KEY?.trim();

  if (rawKey) {
    // 64文字の16進文字列であればそのまま32バイト鍵として使用
    if (/^[0-9a-fA-F]{64}$/.test(rawKey)) {
      return Buffer.from(rawKey, "hex");
    }
    // 任意長のシークレット文字列は SHA-256 で32バイト鍵に正規化
    return crypto.createHash("sha256").update(rawKey, "utf8").digest();
  }

  if (!warnedFallbackKey) {
    warnedFallbackKey = true;
    console.warn(
      "[SECURITY WARNING] TOTP_ENCRYPTION_KEY が未設定のため JWT_SECRET から派生した鍵を使用します。本番環境では TOTP デバイス登録前に backend/.env.production へ TOTP_ENCRYPTION_KEY を設定することを推奨します。"
    );
  }

  const jwtSecret = process.env.JWT_SECRET || "your-secret-key";
  return crypto
    .createHash("sha256")
    .update(`totp-secret-encryption:${jwtSecret}`, "utf8")
    .digest();
}

export function encryptTotpSecret(plaintextSecret: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([
    cipher.update(plaintextSecret, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return [
    VERSION_PREFIX,
    iv.toString("base64"),
    authTag.toString("base64"),
    encrypted.toString("base64"),
  ].join(":");
}

export function decryptTotpSecret(encryptedPayload: string): string {
  const parts = encryptedPayload.split(":");
  if (parts.length !== 4 || parts[0] !== VERSION_PREFIX) {
    throw new Error("暗号化された TOTP シークレットの形式が不正です");
  }

  const [, ivB64, authTagB64, ciphertextB64] = parts;
  const key = getEncryptionKey();
  const iv = Buffer.from(ivB64, "base64");
  const authTag = Buffer.from(authTagB64, "base64");
  const ciphertext = Buffer.from(ciphertextB64, "base64");

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);

  return decrypted.toString("utf8");
}
