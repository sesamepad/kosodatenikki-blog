import { adminApi } from "@/lib/apiClient";
import type { TotpSetupResponse } from "@/types/totp";
import axios from "axios";
import type { FormEvent } from "react";
import { useState } from "react";

type TotpSetupWizardProps = {
  onCompleted: (registeredDeviceName: string) => Promise<void> | void;
  onCancel: () => void;
};

export default function TotpSetupWizard({
  onCompleted,
  onCancel,
}: TotpSetupWizardProps) {
  const [step, setStep] = useState<"name" | "verify">("name");
  const [deviceName, setDeviceName] = useState("");
  const [setupData, setSetupData] = useState<TotpSetupResponse | null>(null);
  const [verifyCode, setVerifyCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copiedSecret, setCopiedSecret] = useState(false);

  const handleCancel = async () => {
    if (setupData?.deviceId) {
      try {
        await adminApi.delete(`/api/admin/totp/devices/${setupData.deviceId}`);
      } catch (err) {
        console.error("仮登録デバイスのキャンセル削除に失敗しました", err);
      }
    }
    onCancel();
  };

  const handleGenerateQr = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = deviceName.trim();
    if (!trimmed) {
      setError("デバイス名を入力してください（例: Pixel 9a）");
      return;
    }

    setLoading(true);
    setError("");
    try {
      const res = await adminApi.post<TotpSetupResponse>(
        "/api/admin/totp/devices/setup",
        { deviceName: trimmed }
      );
      setSetupData(res.data);
      setVerifyCode("");
      setStep("verify");
    } catch (err) {
      console.error("QR コード生成に失敗しました", err);
      if (axios.isAxiosError(err) && err.response?.data?.message) {
        setError(String(err.response.data.message));
      } else {
        setError("QR コードの生成に失敗しました。");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleVerifySetup = async (e: FormEvent) => {
    e.preventDefault();
    if (!setupData) return;

    if (!/^\d{6}$/.test(verifyCode)) {
      setError("6桁の数字で認証コードを入力してください。");
      return;
    }

    setLoading(true);
    setError("");
    try {
      await adminApi.post(`/api/admin/totp/devices/${setupData.deviceId}/verify`, {
        code: verifyCode,
      });
      await onCompleted(setupData.deviceName);
    } catch (err) {
      console.error("初回コード検証に失敗しました", err);
      if (axios.isAxiosError(err) && err.response?.data?.message) {
        setError(String(err.response.data.message));
      } else {
        setError("認証コードの確認に失敗しました。");
      }
    } finally {
      setLoading(false);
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

  return (
    <section className="totp-wizard-card">
      <div className="totp-wizard-steps">
        <span
          className={`wizard-step-pill ${
            step === "name" ? "active" : "completed"
          }`}
        >
          1. デバイス名入力
        </span>
        <span className="wizard-step-arrow">→</span>
        <span className={`wizard-step-pill ${step === "verify" ? "active" : ""}`}>
          2. QRコード登録・初回確認
        </span>
      </div>

      {error && <div className="totp-alert totp-alert-error">{error}</div>}

      {step === "name" && (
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
            disabled={loading}
            autoFocus
          />
          <div className="totp-wizard-actions">
            <button
              type="submit"
              className="totp-primary-button"
              disabled={loading || !deviceName.trim()}
            >
              {loading ? "生成中..." : "QRコードを生成"}
            </button>
            <button
              type="button"
              className="totp-secondary-button"
              onClick={handleCancel}
              disabled={loading}
            >
              キャンセル
            </button>
          </div>
        </form>
      )}

      {step === "verify" && setupData && (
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
                <code className="totp-secret-code">{setupData.manualSecret}</code>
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
            disabled={loading}
            autoFocus
          />

          <div className="totp-wizard-actions">
            <button
              type="submit"
              className="totp-success-button"
              disabled={loading || verifyCode.length !== 6}
            >
              {loading ? "確認中..." : "検証して登録を完了"}
            </button>
            <button
              type="button"
              className="totp-secondary-button"
              onClick={handleCancel}
              disabled={loading}
            >
              キャンセル
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
