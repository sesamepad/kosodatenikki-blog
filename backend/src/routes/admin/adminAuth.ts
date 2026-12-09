import bcrypt from "bcrypt";
import express from "express";
import rateLimit from "express-rate-limit";
import { execute, fetchAll, fetchOne } from "../../db";
import { ensureTotpTables } from "../../db/migrations";
import {
  generateJwt,
  generateMfaPendingToken,
  verifyMfaPendingToken,
} from "../../utils/jws";
import { normalizeTotpCode, verifyTotpCode } from "../../utils/totp";
import { decryptTotpSecret } from "../../utils/totpCrypto";

const router = express.Router();

type AdminUserRow = {
  ID: number;
  USERNAME: string;
  PASSWORD_HASH: string;
};

type EnabledTotpDeviceRow = {
  ID: number;
  SECRET_ENCRYPTED: string;
  LAST_USED_STEP: number | null;
};

// TOTP 検証エンドポイント用のブルートフォース対策レートリミッター
const totpVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15分
  max: 10, // 15分あたり最大10回
  standardHeaders: true,
  legacyHeaders: false,
  validate: { trustProxy: false },
  message: {
    message:
      "認証コードの試行回数が上限に達しました。しばらく時間をおいてから再度お試しください。",
  },
});

router.post("/", async (req, res) => {
  // パラメータからusernameとpasswordをセット
  const { username, password } = req.body;

  if (typeof username !== "string" || typeof password !== "string") {
    return res
      .status(400)
      .json({ message: "ユーザー名とパスワードを入力してください" });
  }

  // 管理者情報をSQLで取得
  try {
    const sql = "SELECT * FROM ADMIN_USERS WHERE USERNAME = ?";
    const user = await fetchOne<AdminUserRow>(sql, [username]);

    // 管理者情報が取得できない場合は、401を返す
    if (!user) {
      return res.status(401).json({ message: "ユーザーが見つかりません" });
    }

    // bcryptでハッシュ化されたパスと入力されたデータを比較する
    const valid: boolean = await bcrypt.compare(password, user.PASSWORD_HASH);
    if (!valid) {
      return res.status(401).json({ message: "パスワードが間違っています" });
    }

    // 既存 DB に対しても安全に TOTP テーブルを自動作成
    await ensureTotpTables();

    // 有効な TOTP デバイスが1件以上ある場合は2段階認証へ移行
    const totpCountRow = await fetchOne<{ count: number }>(
      "SELECT COUNT(*) AS count FROM ADMIN_TOTP_DEVICES WHERE ADMIN_USER_ID = ? AND IS_ENABLED = 1",
      [user.ID]
    );
    const enabledTotpCount = totpCountRow?.count ?? 0;

    if (enabledTotpCount > 0) {
      const mfaToken = generateMfaPendingToken({
        id: user.ID,
        username: user.USERNAME,
      });
      return res.json({ mfaRequired: true, mfaToken });
    }

    // 有効な TOTP デバイスが0件の場合は従来通り本トークンを発行（ロックアウト防止）
    const token = generateJwt({ id: user.ID, username: user.USERNAME });
    return res.json({ mfaRequired: false, token });
  } catch (err) {
    console.error("ログインエラー:", err);
    return res
      .status(500)
      .json({ message: "ログイン中にエラーが発生しました" });
  }
});

// 2段階認証（TOTP コード検証）
router.post("/verify-totp", totpVerifyLimiter, async (req, res) => {
  const { mfaToken, code } = req.body;

  if (typeof mfaToken !== "string" || !mfaToken) {
    return res
      .status(400)
      .json({ message: "一時認証トークンが指定されていません" });
  }

  const normalizedCode = normalizeTotpCode(code);
  if (!normalizedCode) {
    return res
      .status(400)
      .json({ message: "6桁の数字で認証コードを入力してください" });
  }

  try {
    const pendingUser = await verifyMfaPendingToken(mfaToken);
    if (!pendingUser) {
      return res.status(401).json({
        message:
          "認証セッションの有効期限が切れました。最初からログインし直してください。",
      });
    }

    await ensureTotpTables();

    const devices = await fetchAll<EnabledTotpDeviceRow>(
      "SELECT ID, SECRET_ENCRYPTED, LAST_USED_STEP FROM ADMIN_TOTP_DEVICES WHERE ADMIN_USER_ID = ? AND IS_ENABLED = 1",
      [pendingUser.id]
    );

    if (devices.length === 0) {
      return res.status(401).json({
        message:
          "有効な二要素認証デバイスが見つかりません。最初からログインし直してください。",
      });
    }

    const nowMs = Date.now();
    let replayDetected = false;

    for (const device of devices) {
      let secretBase32: string;
      try {
        secretBase32 = decryptTotpSecret(device.SECRET_ENCRYPTED);
      } catch (decryptErr) {
        console.error(
          `TOTP シークレット復号エラー (deviceId=${device.ID}):`,
          decryptErr
        );
        continue;
      }

      const verifyResult = verifyTotpCode(secretBase32, normalizedCode, nowMs);
      if (!verifyResult.valid) {
        continue;
      }

      // リプレイ攻撃防止: 同一または過去のタイムステップの再使用を拒否
      if (
        device.LAST_USED_STEP !== null &&
        verifyResult.matchedStep <= device.LAST_USED_STEP
      ) {
        replayDetected = true;
        continue;
      }

      await execute(
        "UPDATE ADMIN_TOTP_DEVICES SET LAST_USED_STEP = ?, LAST_USED_AT = CURRENT_TIMESTAMP WHERE ID = ?",
        [verifyResult.matchedStep, device.ID]
      );

      // 一時認証トークンを失効させ、使い回しを防止
      await execute("INSERT INTO REVOKED_TOKENS (TOKEN) VALUES (?)", [
        mfaToken,
      ]);

      const token = generateJwt({
        id: pendingUser.id,
        username: pendingUser.username,
      });
      return res.json({ token });
    }

    if (replayDetected) {
      return res.status(401).json({
        message:
          "この認証コードは既に使用されています。新しいコードが表示されるまでお待ちください。",
      });
    }

    return res.status(401).json({ message: "認証コードが正しくありません" });
  } catch (err) {
    console.error("TOTP 検証エラー:", err);
    return res
      .status(500)
      .json({ message: "二要素認証の検証中にエラーが発生しました" });
  }
});

export default router;
