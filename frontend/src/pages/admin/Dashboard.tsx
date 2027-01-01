import { adminApi } from "@/lib/apiClient";
import "@/styles/admin/Dashboard.css";
import type { DashboardCounts } from "@/types/admin";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

export default function AdminDashboard() {
  const [counts, setCounts] = useState<DashboardCounts>({
    drafts: 0,
    scheduled: 0,
    posts: 0,
    categories: 0,
    tags: 0,
  });

  const navigate = useNavigate();

  useEffect(() => {
    const fetchCounts = async () => {
      try {
        const res = await adminApi.get<DashboardCounts>(
          "/api/admin/dashboard-counts"
        );
        setCounts(res.data);
      } catch (err) {
        console.error("件数の取得に失敗しました", err);
      }
    };
    fetchCounts();
  }, []);

  return (
    <div className="dashboard-container">
      <h1>管理者ダッシュボード</h1>
      <div className="dashboard-grid">
        <div
          className="dashboard-card"
          onClick={() => navigate("/admin/analytics")}
        >
          <h2>📊 アクセス解析</h2>
          <p>PV・UU・流入元を確認</p>
        </div>
        <div
          className="dashboard-card"
          onClick={() => navigate("/admin/link-check")}
        >
          <h2>🔍 リンクチェック</h2>
          <p>リンク切れ・画像欠落を確認</p>
        </div>
        <div
          className="dashboard-card"
          onClick={() => navigate("/admin/create-post")}
        >
          <h2>📝 新規作成</h2>
        </div>
        <div
          className="dashboard-card"
          onClick={() => navigate("/admin/edit-drafts")}
        >
          <h2>✏️ 下書き一覧</h2>
          <p>
            {counts.drafts} 件
            {(counts.scheduled ?? 0) > 0
              ? `（予約中 ${counts.scheduled} 件）`
              : ""}
          </p>
        </div>
        <div
          className="dashboard-card"
          onClick={() => navigate("/admin/manage-posts")}
        >
          <h2>📮 投稿管理</h2>
          <p>{counts.posts} 件</p>
        </div>
        <div
          className="dashboard-card"
          onClick={() => navigate("/admin/manage-categories")}
        >
          <h2>📁 カテゴリ管理</h2>
          <p>{counts.categories} 件</p>
        </div>
        <div
          className="dashboard-card"
          onClick={() => navigate("/admin/manage-tags")}
        >
          <h2>🏷️ タグ管理</h2>
          <p>{counts.tags} 件</p>
        </div>
        <div className="dashboard-card" onClick={() => navigate("/")}>
          <h2>🏠 TOPページへ</h2>
        </div>
      </div>
    </div>
  );
}
