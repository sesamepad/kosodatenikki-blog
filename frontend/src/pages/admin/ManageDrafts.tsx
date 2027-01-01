import { adminApi } from "@/lib/apiClient";
import "@/styles/admin/ManageCategories.css";
import type { DraftSummary } from "@/types/admin";
import { formatJstDisplay } from "@/utils/jstDateTime";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

export default function ManageDrafts() {
  const [drafts, setDrafts] = useState<DraftSummary[]>([]);
  const navigate = useNavigate();

  useEffect(() => {
    const fetchDrafts = async () => {
      try {
        const res = await adminApi.get<DraftSummary[]>("/api/admin/drafts");
        setDrafts(res.data);
      } catch (err) {
        console.error("下書きの取得に失敗しました", err);
      }
    };
    fetchDrafts();
  }, []);

  const handleCancelSchedule = async (id: number) => {
    if (!window.confirm("予約投稿を取り消して通常の下書きに戻しますか？")) {
      return;
    }
    try {
      await adminApi.post(`/api/admin/post/${id}/cancel-schedule`);
      setDrafts((prev) =>
        prev.map((draft) =>
          draft.ID === id
            ? { ...draft, STATUS: "draft", SCHEDULED_AT: null }
            : draft
        )
      );
    } catch (err) {
      console.error("予約取消失敗", err);
      alert("予約の取消に失敗しました");
    }
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm("本当に削除しますか？")) return;
    try {
      await adminApi.delete(`/api/admin/drafts/${id}`);
      setDrafts((prev) => prev.filter((draft) => draft.ID !== id));
    } catch (err) {
      console.error("削除失敗", err);
      alert("削除に失敗しました");
    }
  };

  return (
    <div className="category-container">
      <h1>下書き・予約投稿一覧</h1>
      <table className="category-table">
        <thead>
          <tr>
            <th>ID</th>
            <th>タイトル</th>
            <th>ステータス / 公開予定（JST）</th>
            <th>最終更新日</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          {Array.isArray(drafts) &&
            drafts.map((draft) => {
              const isScheduled = draft.STATUS === "scheduled";
              return (
                <tr key={draft.ID}>
                  <td>{draft.ID}</td>
                  <td>{draft.TITLE}</td>
                  <td>
                    {isScheduled ? (
                      <span
                        style={{
                          display: "inline-block",
                          padding: "var(--space-1) var(--space-2)",
                          borderRadius: "var(--radius-full)",
                          backgroundColor: "var(--color-primary-soft)",
                          color: "var(--color-primary-text)",
                          fontWeight: 700,
                          fontSize: "var(--text-sm)",
                        }}
                      >
                        🗓 予約中（{formatJstDisplay(draft.SCHEDULED_AT)}）
                      </span>
                    ) : (
                      <span
                        style={{
                          display: "inline-block",
                          padding: "var(--space-1) var(--space-2)",
                          borderRadius: "var(--radius-full)",
                          backgroundColor: "var(--color-surface-subtle)",
                          color: "var(--color-text-muted)",
                          fontWeight: 700,
                          fontSize: "var(--text-sm)",
                        }}
                      >
                        下書き
                      </span>
                    )}
                  </td>
                  <td>{draft.UPDATE_DATE}</td>
                  <td className="actions">
                    <button
                      className="save-button"
                      onClick={() => navigate(`/admin/edit-post/${draft.ID}`)}
                    >
                      編集
                    </button>
                    {isScheduled && (
                      <button
                        className="delete-button"
                        onClick={() => handleCancelSchedule(draft.ID)}
                      >
                        予約取消
                      </button>
                    )}
                    <button
                      className="delete-button"
                      onClick={() => handleDelete(draft.ID)}
                    >
                      削除
                    </button>
                  </td>
                </tr>
              );
            })}
          {drafts.length === 0 && (
            <tr>
              <td colSpan={5} style={{ textAlign: "center", padding: "var(--space-6)" }}>
                下書き・予約投稿が存在しません。
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
