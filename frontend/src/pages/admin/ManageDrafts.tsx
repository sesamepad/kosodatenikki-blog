import { adminApi } from "@/lib/apiClient";
import "@/styles/admin/ManageCategories.css";
import type { DraftSummary } from "@/types/admin";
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
      <h1>下書き一覧</h1>
      <table className="category-table">
        <thead>
          <tr>
            <th>ID</th>
            <th>タイトル</th>
            <th>最終更新日</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          {Array.isArray(drafts) &&
            drafts.map((draft) => (
              <tr key={draft.ID}>
                <td>{draft.ID}</td>
                <td>{draft.TITLE}</td>
                <td>{draft.UPDATE_DATE}</td>
                <td className="actions">
                  <button
                    className="save-button"
                    onClick={() => navigate(`/admin/edit-post/${draft.ID}`)}
                  >
                    編集
                  </button>
                  <button
                    className="delete-button"
                    onClick={() => handleDelete(draft.ID)}
                  >
                    削除
                  </button>
                </td>
              </tr>
            ))}
          {drafts.length === 0 && (
            <tr>
              <td colSpan={4} style={{ textAlign: "center", padding: "20px" }}>
                下書きが存在しません。
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
