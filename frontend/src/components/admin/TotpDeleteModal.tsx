import type { TotpDevice } from "@/types/totp";

type TotpDeleteModalProps = {
  target: TotpDevice;
  isLastDevice: boolean;
  deleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

export default function TotpDeleteModal({
  target,
  isLastDevice,
  deleting,
  onCancel,
  onConfirm,
}: TotpDeleteModalProps) {
  return (
    <div
      className="totp-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="totp-delete-modal-title"
    >
      <div className="totp-modal">
        <h3 id="totp-delete-modal-title">デバイスの削除確認</h3>
        <p>
          デバイス「<strong>{target.deviceName}</strong>
          」を削除してもよろしいですか？
        </p>
        {isLastDevice && (
          <p className="totp-modal-warning">
            このデバイスは最後の登録デバイスです。削除すると二要素認証が無効になり、次回からID・パスワードのみでログインできる状態になります。
          </p>
        )}
        <div className="totp-modal-actions">
          <button
            type="button"
            className="totp-secondary-button"
            onClick={onCancel}
            disabled={deleting}
          >
            キャンセル
          </button>
          <button
            type="button"
            className="totp-delete-button"
            onClick={onConfirm}
            disabled={deleting}
          >
            {deleting ? "削除中..." : "削除する"}
          </button>
        </div>
      </div>
    </div>
  );
}
