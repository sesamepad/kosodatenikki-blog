import TotpDeleteModal from "@/components/admin/TotpDeleteModal";
import TotpSetupWizard from "@/components/admin/TotpSetupWizard";
import { adminApi } from "@/lib/apiClient";
import "@/styles/admin/ManageTotp.css";
import type { TotpDevice } from "@/types/totp";
import axios from "axios";
import { useCallback, useEffect, useState } from "react";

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
  const [wizardOpen, setWizardOpen] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<TotpDevice | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchDevices = useCallback(async () => {
    setLoading(true);
    setErrorMessage("");
    try {
      const res = await adminApi.get<{ devices: TotpDevice[] }>(
        "/api/admin/totp/devices"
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
    setWizardOpen(true);
  };

  const handleWizardCompleted = async (registeredName: string) => {
    setWizardOpen(false);
    setSuccessMessage(
      `デバイス「${registeredName}」を登録し、二要素認証を有効化しました。`
    );
    await fetchDevices();
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;

    setDeleting(true);
    setErrorMessage("");
    setSuccessMessage("");
    try {
      await adminApi.delete(`/api/admin/totp/devices/${deleteTarget.id}`);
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
        {!wizardOpen && (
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

      {wizardOpen && (
        <TotpSetupWizard
          onCompleted={handleWizardCompleted}
          onCancel={() => setWizardOpen(false)}
        />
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
        <TotpDeleteModal
          target={deleteTarget}
          isLastDevice={devices.length === 1}
          deleting={deleting}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={handleConfirmDelete}
        />
      )}
    </div>
  );
}
