import express from "express";
import rateLimit from "express-rate-limit";
import { execute, executeWithResult, fetchAll, fetchOne } from "../../db";
import { ensureTotpTables } from "../../db/migrations";
import { AuthenticatedRequest, verifyToken } from "../../utils/jws";
import {
  createTotpSetupPayload,
  normalizeTotpCode,
  verifyTotpCode,
} from "../../utils/totp";
import { decryptTotpSecret, encryptTotpSecret } from "../../utils/totpCrypto";

const router = express.Router();

type TotpDeviceSummaryRow = {
  ID: number;
  DEVICE_NAME: string;
  CREATED_AT: string;
  LAST_USED_AT: string | null;
};

type PendingTotpDeviceRow = {
  ID: number;
  DEVICE_NAME: string;
  SECRET_ENCRYPTED: string;
  CREATED_AT: string;
};

// 初回検証 API 用のレートリミッター
const setupVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15分
  max: 15, // 15分あたり最大15回
  standardHeaders: true,
  legacyHeaders: false,
  validate: { trustProxy: false },
  message: {
    message:
      "認証コードの確認試行回数が上限に達しました。しばらく時間をおいてから再度お試しください。",
  },
});

function toDeviceResponse(row: TotpDeviceSummaryRow) {
  return {
    id: row.ID,
    deviceName: row.DEVICE_NAME,
    createdAt: row.CREATED_AT,
    lastUsedAt: row.LAST_USED_AT,
  };
}

// 登録済みの有効な TOTP デバイス一覧取得（シークレット本体は返さない）
router.get("/devices", verifyToken, async (req, res) => {
  const adminUser = (req as AuthenticatedRequest).adminUser;
  if (!adminUser) {
    return res.status(401).json({ message: "認証情報が取得できませんでした" });
  }

  try {
    await ensureTotpTables();

    const rows = await fetchAll<TotpDeviceSummaryRow>(
      `SELECT ID, DEVICE_NAME, CREATED_AT, LAST_USED_AT
       FROM ADMIN_TOTP_DEVICES
       WHERE ADMIN_USER_ID = ? AND IS_ENABLED = 1
       ORDER BY CREATED_AT DESC, ID DESC`,
      [adminUser.id]
    );

    return res.json({
      devices: rows.map(toDeviceResponse),
    });
  } catch (err) {
    console.error("TOTP デバイス一覧取得エラー:", err);
    return res
      .status(500)
      .json({ message: "デバイス一覧の取得に失敗しました" });
  }
});

// 新規デバイス登録準備（仮登録レコード作成 + otpauth URI / QR コード生成）
router.post("/devices/setup", verifyToken, async (req, res) => {
  const adminUser = (req as AuthenticatedRequest).adminUser;
  if (!adminUser) {
    return res.status(401).json({ message: "認証情報が取得できませんでした" });
  }

  const rawDeviceName = req.body?.deviceName;
  if (typeof rawDeviceName !== "string") {
    return res.status(400).json({ message: "デバイス名を入力してください" });
  }

  const deviceName = rawDeviceName.trim();
  if (deviceName.length === 0) {
    return res.status(400).json({ message: "デバイス名を入力してください" });
  }
  if (deviceName.length > 64) {
    return res
      .status(400)
      .json({ message: "デバイス名は64文字以内で入力してください" });
  }

  try {
    await ensureTotpTables();

    // 30分以上放置された未検証（仮登録）レコードを掃除
    await execute(
      `DELETE FROM ADMIN_TOTP_DEVICES
       WHERE ADMIN_USER_ID = ? AND IS_ENABLED = 0
         AND CREATED_AT < datetime('now', '-30 minutes')`,
      [adminUser.id]
    );

    const setupPayload = await createTotpSetupPayload(
      adminUser.username,
      deviceName
    );
    const encryptedSecret = encryptTotpSecret(setupPayload.secretBase32);

    const insertResult = await executeWithResult(
      `INSERT INTO ADMIN_TOTP_DEVICES (ADMIN_USER_ID, DEVICE_NAME, SECRET_ENCRYPTED, IS_ENABLED)
       VALUES (?, ?, ?, 0)`,
      [adminUser.id, deviceName, encryptedSecret]
    );

    return res.status(201).json({
      deviceId: insertResult.lastID,
      deviceName,
      otpauthUri: setupPayload.otpauthUri,
      qrCodeDataUrl: setupPayload.qrCodeDataUrl,
      manualSecret: setupPayload.secretBase32,
    });
  } catch (err) {
    console.error("TOTP デバイス登録準備エラー:", err);
    return res
      .status(500)
      .json({ message: "QR コードの生成に失敗しました" });
  }
});

// 初回コード検証・デバイス有効化
router.post(
  "/devices/:id/verify",
  verifyToken,
  setupVerifyLimiter,
  async (req, res) => {
    const adminUser = (req as AuthenticatedRequest).adminUser;
    if (!adminUser) {
      return res
        .status(401)
        .json({ message: "認証情報が取得できませんでした" });
    }

    const deviceId = Number(req.params.id);
    if (!Number.isInteger(deviceId) || deviceId <= 0) {
      return res.status(400).json({ message: "デバイスIDが不正です" });
    }

    const normalizedCode = normalizeTotpCode(req.body?.code);
    if (!normalizedCode) {
      return res
        .status(400)
        .json({ message: "6桁の数字で認証コードを入力してください" });
    }

    try {
      await ensureTotpTables();

      const pendingDevice = await fetchOne<PendingTotpDeviceRow>(
        `SELECT ID, DEVICE_NAME, SECRET_ENCRYPTED, CREATED_AT
         FROM ADMIN_TOTP_DEVICES
         WHERE ID = ? AND ADMIN_USER_ID = ? AND IS_ENABLED = 0`,
        [deviceId, adminUser.id]
      );

      if (!pendingDevice) {
        return res.status(404).json({
          message:
            "仮登録中のデバイスが見つかりません。もう一度最初から登録をやり直してください。",
        });
      }

      const secretBase32 = decryptTotpSecret(pendingDevice.SECRET_ENCRYPTED);
      const verifyResult = verifyTotpCode(secretBase32, normalizedCode);

      if (!verifyResult.valid) {
        return res.status(400).json({
          message:
            "認証コードが正しくありません。認証アプリの表示と端末の時刻を確認して再入力してください。",
        });
      }

      await execute(
        `UPDATE ADMIN_TOTP_DEVICES
         SET IS_ENABLED = 1, LAST_USED_STEP = ?, LAST_USED_AT = CURRENT_TIMESTAMP
         WHERE ID = ? AND ADMIN_USER_ID = ?`,
        [verifyResult.matchedStep, deviceId, adminUser.id]
      );

      const enabledDevice = await fetchOne<TotpDeviceSummaryRow>(
        `SELECT ID, DEVICE_NAME, CREATED_AT, LAST_USED_AT
         FROM ADMIN_TOTP_DEVICES
         WHERE ID = ? AND ADMIN_USER_ID = ?`,
        [deviceId, adminUser.id]
      );

      return res.json({
        message: "二要素認証デバイスを有効化しました。",
        device: enabledDevice ? toDeviceResponse(enabledDevice) : null,
      });
    } catch (err) {
      console.error("TOTP デバイス有効化エラー:", err);
      return res
        .status(500)
        .json({ message: "デバイスの有効化に失敗しました" });
    }
  }
);

// デバイス削除（失効・仮登録キャンセル共用）
router.delete("/devices/:id", verifyToken, async (req, res) => {
  const adminUser = (req as AuthenticatedRequest).adminUser;
  if (!adminUser) {
    return res.status(401).json({ message: "認証情報が取得できませんでした" });
  }

  const deviceId = Number(req.params.id);
  if (!Number.isInteger(deviceId) || deviceId <= 0) {
    return res.status(400).json({ message: "デバイスIDが不正です" });
  }

  try {
    await ensureTotpTables();

    const result = await executeWithResult(
      "DELETE FROM ADMIN_TOTP_DEVICES WHERE ID = ? AND ADMIN_USER_ID = ?",
      [deviceId, adminUser.id]
    );

    if (!result.changes) {
      return res
        .status(404)
        .json({ message: "指定されたデバイスが見つかりません" });
    }

    return res.json({ message: "デバイスを削除しました" });
  } catch (err) {
    console.error("TOTP デバイス削除エラー:", err);
    return res.status(500).json({ message: "デバイスの削除に失敗しました" });
  }
});

export default router;
