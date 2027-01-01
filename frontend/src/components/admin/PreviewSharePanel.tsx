import { adminApi } from "@/lib/apiClient";
import type {
  CreatedPreviewTokenResponse,
  PreviewTokenItem,
} from "@/types/admin";
import { formatJstDisplay } from "@/utils/jstDateTime";
import axios from "axios";
import { useCallback, useEffect, useState } from "react";

type PreviewSharePanelProps = {
  postId: string | undefined;
  postStatus: string;
  hasSavedToServer: boolean;
};

const EXPIRY_OPTIONS = [
  { hours: 24, label: "24時間（1日）" },
  { hours: 72, label: "72時間（3日・推奨）" },
  { hours: 168, label: "7日間（168時間）" },
  { hours: 720, label: "30日間（720時間）" },
];

export default function PreviewSharePanel({
  postId,
  postStatus,
  hasSavedToServer,
}: PreviewSharePanelProps) {
  const [expiresInHours, setExpiresInHours] = useState<number>(72);
  const [tokens, setTokens] = useState<PreviewTokenItem[]>([]);
  const [latestCreated, setLatestCreated] =
    useState<CreatedPreviewTokenResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isUnpublished = postStatus === "draft" || postStatus === "scheduled";
  const canManage = Boolean(postId) && hasSavedToServer && isUnpublished;

  const fetchTokens = useCallback(async () => {
    if (!postId || !hasSavedToServer || !isUnpublished) {
      setTokens([]);
      return;
    }
    setLoading(true);
    try {
      const res = await adminApi.get<{ tokens: PreviewTokenItem[] }>(
        `/api/admin/post/${postId}/preview-tokens`
      );
      setTokens(res.data.tokens ?? []);
    } catch (err) {
      console.error("プレビューリンク一覧取得失敗", err);
    } finally {
      setLoading(false);
    }
  }, [postId, hasSavedToServer, isUnpublished]);

  useEffect(() => {
    fetchTokens();
  }, [fetchTokens]);

  const handleCreate = async () => {
    if (!postId || creating) return;
    setCreating(true);
    setErrorMsg(null);
    setCopied(false);

    try {
      const res = await adminApi.post<CreatedPreviewTokenResponse>(
        `/api/admin/post/${postId}/preview-tokens`,
        { expiresInHours }
      );
      setLatestCreated(res.data);
      await fetchTokens();
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.data?.error) {
        setErrorMsg(String(err.response.data.error));
      } else {
        setErrorMsg("プレビューリンクの発行に失敗しました。");
      }
    } finally {
      setCreating(false);
    }
  };

  const handleCopy = async () => {
    if (!latestCreated) return;
    try {
      await navigator.clipboard.writeText(latestCreated.previewUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setErrorMsg("クリップボードへのコピーに失敗しました。URLを手動で選択してコピーしてください。");
    }
  };

  const handleRevoke = async (tokenId: number) => {
    if (!postId) return;
    if (
      !window.confirm(
        "このプレビューリンクを失効させますか？失効後はリンクから閲覧できなくなります。"
      )
    ) {
      return;
    }

    setErrorMsg(null);
    try {
      await adminApi.delete(
        `/api/admin/post/${postId}/preview-tokens/${tokenId}`
      );
      if (latestCreated?.id === tokenId) {
        setLatestCreated(null);
      }
      await fetchTokens();
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.data?.error) {
        setErrorMsg(String(err.response.data.error));
      } else {
        setErrorMsg("プレビューリンクの失効に失敗しました。");
      }
    }
  };

  return (
    <section className="editor-workflow-card">
      <div className="editor-workflow-header">
        <h2>🔗 下書きプレビュー共有リンク（期限付き）</h2>
        <span className="editor-workflow-note">
          未ログインでも確認可能・検索エンジン非公開（noindex, nofollow）
        </span>
      </div>

      {!isUnpublished ? (
        <p className="editor-workflow-hint">
          公開済み記事のため、下書きプレビューリンクは発行できません。記事公開時に既存のプレビューリンクは自動失効します。
        </p>
      ) : !hasSavedToServer ? (
        <p className="editor-workflow-hint">
          プレビューリンクを発行するには、先に「一時保存」または「予約投稿」で記事をサーバーへ保存してください。
        </p>
      ) : (
        <>
          <div className="preview-issue-row">
            <label htmlFor="preview-expiry-select" className="preview-expiry-label">
              有効期限:
            </label>
            <select
              id="preview-expiry-select"
              value={expiresInHours}
              onChange={(e) => setExpiresInHours(Number(e.target.value))}
              className="preview-expiry-select"
            >
              {EXPIRY_OPTIONS.map((opt) => (
                <option key={opt.hours} value={opt.hours}>
                  {opt.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="editor-workflow-btn btn-workflow-primary"
              onClick={handleCreate}
              disabled={creating || !canManage}
            >
              {creating ? "発行中..." : "プレビューURLを発行"}
            </button>
          </div>

          {errorMsg && <p className="editor-workflow-error">{errorMsg}</p>}

          {latestCreated && (
            <div className="preview-created-box">
              <div className="preview-created-title">
                発行したプレビューURL（有効期限:{" "}
                {formatJstDisplay(latestCreated.expiresAt)}）
              </div>
              <div className="preview-url-row">
                <input
                  type="text"
                  readOnly
                  value={latestCreated.previewUrl}
                  className="preview-url-input"
                  onFocus={(e) => e.currentTarget.select()}
                />
                <button
                  type="button"
                  className="editor-workflow-btn btn-workflow-secondary"
                  onClick={handleCopy}
                >
                  {copied ? "コピーしました" : "コピー"}
                </button>
                <a
                  href={latestCreated.previewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="editor-workflow-btn btn-workflow-link"
                >
                  開く
                </a>
              </div>
              <p className="preview-security-note">
                ※セキュリティのためトークンはハッシュ化して保存しています。この画面を閉じると同じURLは再表示できません。
              </p>
            </div>
          )}

          <div className="preview-token-list-wrap">
            <div className="preview-token-list-title">
              発行履歴（最新20件）
            </div>
            {loading ? (
              <p className="editor-workflow-hint">読み込み中...</p>
            ) : tokens.length === 0 ? (
              <p className="editor-workflow-hint">
                発行済みのプレビューリンクはありません。
              </p>
            ) : (
              <table className="preview-token-table">
                <thead>
                  <tr>
                    <th>状態</th>
                    <th>発行日時（JST）</th>
                    <th>有効期限（JST）</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {tokens.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <span
                          className={`workflow-status-pill pill-${item.status}`}
                        >
                          {item.status === "active"
                            ? "有効"
                            : item.status === "expired"
                              ? "期限切れ"
                              : "失効済み"}
                        </span>
                      </td>
                      <td>{formatJstDisplay(item.createdAt)}</td>
                      <td>{formatJstDisplay(item.expiresAt)}</td>
                      <td>
                        {item.status === "active" ? (
                          <button
                            type="button"
                            className="editor-workflow-btn btn-workflow-danger"
                            onClick={() => handleRevoke(item.id)}
                          >
                            失効
                          </button>
                        ) : (
                          <span className="workflow-muted">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </section>
  );
}
