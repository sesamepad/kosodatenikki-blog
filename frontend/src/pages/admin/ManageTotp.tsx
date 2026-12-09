import "@/styles/admin/ManageTotp.css";
import type { TotpDevice, TotpSetupResponse } from "@/types/totp";
import axios from "axios";
import type { FormEvent } from "react";
import { useCallback, useEffect, useState } from "react";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL;

function formatDateTime(value: string | null): string {
  if (!value) return "未使用";
  // SQLite の CURRENT_TIMESTAMP（YYYY-MM-DD HH:MM:SS, UTC）をローカル日時へ変換
  const isoCandidate = value.includes("T")
    ? value
    : `${value.replace(" ", "T")}Z`;
  const parsed = new Date(isoCandidate);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return parsed.toLocaleString("ja-JP", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function ManageTotp() {
  const [devices, setDevices] = useState<TotpDevice[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  // デバイス追加ウィザード状態
  const [wizardStep, setWizardStep] = useState<"closed" | "name" | "verify">(
    "closed"
  );
  const [deviceName, setDeviceName] = useState("");
  const [setupData, setSetupData] = useState<TotpSetupResponse | null>(null);
  const [verifyCode, setVerifyCode] = useState("");
  const [wizardLoading, setWizardLoading] = useState(false);
  const [wizardError, setWizardError] = useState("");
  const [copiedSecret, setCopiedSecret] = useState(false);

  // 削除確認ダイアログ状態
  const [deleteTarget, setDeleteTarget] = useState<TotpDevice | null>(null);
  const [deleting, setDeleting] = useState(false);

  const getAuthHeaders = () => {
    const token = localStorage.getItem("admin_token");
    return { Authorization: `Bearer ${token}` };
  };

  const fetchDevices = useCallback(async () => {
    setLoading(true);
    setErrorMessage("");
    try {
      const token = localStorage.getItem("admin_token");
      const res = await axios.get<{ devices: TotpDevice[] }>(
        `${API_BASE_URL}/api/admin/totp/devices`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      setDevices(Array.isArray(res.data.devices) ? res.data.devices : []);
    } catch (err) {
      console.error("TOTP デバイス一覧の取得に失敗しました", err);
      setErrorMessage("登録済みデバイスの取得に失敗しました。");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDevices();
  }, [fetchDevices]);

  const handleOpenWizard = () => {
    setSuccessMessage("");
    setErrorMessage("");
    setWizardError("");
    setDeviceName("");
    setSetupData(null);
    setVerifyCode("");
    setCopiedSecret(false);
    setWizardStep("name");
  };

  const handleCancelWizard = async () => {
    // 仮登録済みデバイスがある場合はクリーンアップ
    if (setupData?.deviceId) {
      try {
        await axios.delete(
          `${API_BASE_URL}/api/admin/totp/devices/${setupData.deviceId}`,
          { headers: getAuthHeaders() }
        );
      } catch (err) {
        console.error("仮登録デバイスのキャンセル削除に失敗しました", err);
      }
    }
    setWizardStep("closed");
    setDeviceName("");
    setSetupData(null);
    setVerifyCode("");
    setWizardError("");
    setCopiedSecret(false);
  };

  const handleGenerateQr = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = deviceName.trim();
    if (!trimmed) {
      setWizardError("デバイス名を入力してください（例: Pixel 9a）");
      return;
    }

    setWizardLoading(true);
    setWizardError("");
    try {
      const res = await axios.post<TotpSetupResponse>(
        `${API_BASE_URL}/api/admin/totp/devices/setup`,
        { deviceName: trimmed },
        { headers: getAuthHeaders() }
      );
      setSetupData(res.data);
      setVerifyCode("");
      setWizardStep("verify");
    } catch (err) {
      console.error("QR コード生成に失敗しました", err);
      if (axios.isAxiosError(err) && err.response?.data?.message) {
        setWizardError(String(err.response.data.message));
      } else {
        setWizardError("QR コードの生成に失敗しました。");
      }
    } finally {
      setWizardLoading(false);
    }
  };

  const handleVerifySetup = async (e: FormEvent) => {
    e.preventDefault();
    if (!setupData) return;

    if (!/^\d{6}$/.test(verifyCode)) {
      setWizardError("6桁の数字で認証コードを入力してください。");
      return;
    }

    setWizardLoading(true);
    setWizardError("");
    try {
      await axios.post(
        `${API_BASE_URL}/api/admin/totp/devices/${setupData.deviceId}/verify`,
        { code: verifyCode },
        { headers: getAuthHeaders() }
      );
      const registeredName = setupData.deviceName;
      setWizardStep("closed");
      setDeviceName("");
      setSetupData(null);
      setVerifyCode("");
      setCopiedSecret(false);
      setSuccessMessage(
        `デバイス「${registeredName}」を登録し、二要素認証を有効化しました。`
      );
      await fetchDevices();
    } catch (err) {
      console.error("初回コード検証に失敗しました", err);
      if (axios.isAxiosError(err) && err.response?.data?.message) {
        setWizardError(String(err.response.data.message));
      } else {
        setWizardError("認証コードの確認に失敗しました。");
      }
    } finally {
      setWizardLoading(false);
    }
  };

  const handleCopySecret = async () => {
    if (!setupData?.manualSecret) return;
    try {
      await navigator.clipboard.writeText(setupData.manualSecret);
      setCopiedSecret(true);
      window.setTimeout(() => setCopiedSecret(false), 2500);
    } catch (err) {
      console.error("シークレットのコピーに失敗しました", err);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;

    setDeleting(true);
    setErrorMessage("");
    setSuccessMessage("");
    try {
      await axios.delete(
        `${API_BASE_URL}/api/admin/totp/devices/${deleteTarget.id}`,
        { headers: getAuthHeaders() }
      );
      const deletedName = deleteTarget.deviceName;
      setDeleteTarget(null);
      setSuccessMessage(`デバイス「${deletedName}」を削除しました。`);
      await fetchDevices();
    } catch (err) {
      console.error("デバイスの削除に失敗しました", err);
      if (axios.isAxiosError(err) && err.response?.data?.message) {
        setErrorMessage(String(err.response.data.message));
      } else {
        setErrorMessage("デバイスの削除に失敗しました。");
      }
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="totp-container">
      <div className="totp-header">
        <h1>🔐 二要素認証（TOTP）設定</h1>
        {wizardStep === "closed" && (
          <button
            type="button"
            className="totp-primary-button"
            onClick={handleOpenWizard}
          >
            ＋ 新しいデバイスを追加
          </button>
        )}
      </div>

      <div
        className={`totp-status-card ${
          devices.length > 0 ? "status-enabled" : "status-disabled"
        }`}
      >
        <div className="totp-status-title">
          <span className="totp-status-badge">
            {devices.length > 0 ? "有効" : "未設定"}
          </span>
          <strong>
            {devices.length > 0
              ? `二要素認証は有効です（登録デバイス: ${devices.length}台）`
              : "二要素認証は現在無効です"}
          </strong>
        </div>
        <p className="totp-status-description">
          {devices.length > 0
            ? "管理画面ログイン時、ID・パスワードに加えて認証アプリの6桁コード入力が必要になります。"
            : "Google Authenticator などの認証アプリを登録すると、管理画面への不正ログインを防止できます。登録デバイスが0台の間は従来通りID・パスワードのみでログイン可能です。"}
        </p>
      </div>

      {successMessage && (
        <div className="totp-alert totp-alert-success">{successMessage}</div>
      )}
      {errorMessage && (
        <div className="totp-alert totp-alert-error">{errorMessage}</div>
      )}

      {wizardStep !== "closed" && (
        <section className="totp-wizard-card">
          <div className="totp-wizard-steps">
            <span
              className={`wizard-step-pill ${
                wizardStep === "name" ? "active" : "completed"
              }`}
            >
              1. デバイス名入力
            </span>
            <span className="wizard-step-arrow">→</span>
            <span
              className={`wizard-step-pill ${
                wizardStep === "verify" ? "active" : ""
              }`}
            >
              2. QRコード登録・初回確認
            </span>
          </div>

          {wizardError && (
            <div className="totp-alert totp-alert-error">{wizardError}</div>
          )}

          {wizardStep === "name" && (
            <form onSubmit={handleGenerateQr} className="totp-wizard-form">
              <label htmlFor="totp-device-name" className="totp-label">
                登録するデバイス名
              </label>
              <p className="totp-help-text">
                どの端末の認証アプリかを識別するための名前を入力してください（例:
                Pixel 9a、iPhone 16）。
              </p>
              <input
                id="totp-device-name"
                type="text"
                className="totp-text-input"
                placeholder="例: Pixel 9a"
                maxLength={64}
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                disabled={wizardLoading}
                autoFocus
              />
              <div className="totp-wizard-actions">
                <button
                  type="submit"
                  className="totp-primary-button"
                  disabled={wizardLoading || !deviceName.trim()}
                >
                  {wizardLoading ? "生成中..." : "QRコードを生成"}
                </button>
                <button
                  type="button"
                  className="totp-secondary-button"
                  onClick={handleCancelWizard}
                  disabled={wizardLoading}
                >
                  キャンセル
                </button>
              </div>
            </form>
          )}

          {wizardStep === "verify" && setupData && (
            <form onSubmit={handleVerifySetup} className="totp-wizard-form">
              <p className="totp-help-text">
                Google Authenticator
                などの認証アプリで以下のQRコードを読み取り、アプリに表示された6桁の認証コードを入力して登録を完了してください。
              </p>

              <div className="totp-qr-section">
                <div className="totp-qr-box">
                  <img
                    src={setupData.qrCodeDataUrl}
                    alt="TOTP登録用QRコード"
                    className="totp-qr-image"
                  />
                </div>

                <div className="totp-manual-section">
                  <div className="totp-manual-label">
                    QRコードを読み取れない場合（手動入力キー）
                  </div>
                  <div className="totp-secret-row">
                    <code className="totp-secret-code">
                      {setupData.manualSecret}
                    </code>
                    <button
                      type="button"
                      className="totp-copy-button"
                      onClick={handleCopySecret}
                    >
                      {copiedSecret ? "コピー済み" : "コピー"}
                    </button>
                  </div>
                  <p className="totp-manual-note">
                    デバイス名: <strong>{setupData.deviceName}</strong>
                    （初回コード確認が完了するまで有効化されません）
                  </p>
                </div>
              </div>

              <label htmlFor="totp-verify-code" className="totp-label">
                認証アプリの6桁コード
              </label>
              <input
                id="totp-verify-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                className="totp-text-input totp-verify-input"
                placeholder="000000"
                value={verifyCode}
                onChange={(e) =>
                  setVerifyCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                }
                disabled={wizardLoading}
                autoFocus
              />

              <div className="totp-wizard-actions">
                <button
                  type="submit"
                  className="totp-success-button"
                  disabled={wizardLoading || verifyCode.length !== 6}
                >
                  {wizardLoading ? "確認中..." : "検証して登録を完了"}
                </button>
                <button
                  type="button"
                  className="totp-secondary-button"
                  onClick={handleCancelWizard}
                  disabled={wizardLoading}
                >
                  キャンセル
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      <section className="totp-devices-section">
        <h2>登録済みデバイス一覧</h2>

        {loading ? (
          <p className="totp-empty-message">読み込み中...</p>
        ) : devices.length === 0 ? (
          <p className="totp-empty-message">
            登録されている認証デバイスはありません。「新しいデバイスを追加」から設定できます。
          </p>
        ) : (
          <table className="totp-table">
            <thead>
              <tr>
                <th>デバイス名</th>
                <th>登録日時</th>
                <th>最終利用日時</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {devices.map((device) => (
                <tr key={device.id}>
                  <td className="totp-device-name-cell">{device.deviceName}</td>
                  <td>{formatDateTime(device.createdAt)}</td>
                  <td>{formatDateTime(device.lastUsedAt)}</td>
                  <td className="totp-actions-cell">
                    <button
                      type="button"
                      className="totp-delete-button"
                      onClick={() => setDeleteTarget(device)}
                    >
                      削除
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {deleteTarget && (
        <div
          className="totp-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="totp-delete-modal-title"
        >
          <div className="totp-modal">
            <h3 id="totp-delete-modal-title">デバイスの削除確認</h3>
            <p>
              デバイス「<strong>{deleteTarget.deviceName}</strong>
              」を削除してもよろしいですか？
            </p>
            {devices.length === 1 && (
              <p className="totp-modal-warning">
                このデバイスは最後の登録デバイスです。削除すると二要素認証が無効になり、次回からID・パスワードのみでログインできる状態になります。
              </p>
            )}
            <div className="totp-modal-actions">
              <button
                type="button"
                className="totp-secondary-button"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
              >
                キャンセル
              </button>
              <button
                type="button"
                className="totp-delete-button"
                onClick={handleConfirmDelete}
                disabled={deleting}
              >
                {deleting ? "削除中..." : "削除する"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
