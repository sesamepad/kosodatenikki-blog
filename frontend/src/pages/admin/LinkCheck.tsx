import { adminApi } from "@/lib/apiClient";
import "@/styles/admin/LinkCheck.css";
import type {
  LinkCheckReportResponse,
  LinkCheckType,
} from "@/types/admin";
import { formatJstDisplay } from "@/utils/jstDateTime";
import axios from "axios";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";

type StatusFilter = "all" | "broken" | "warning";

const CHECK_TYPE_LABELS: Record<LinkCheckType, string> = {
  external_link: "外部リンク",
  internal_link: "内部リンク",
  external_image: "外部画像",
  local_image: "ローカル画像",
  cover_image: "アイキャッチ",
};

export default function LinkCheck() {
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [report, setReport] = useState<LinkCheckReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [notice, setNotice] = useState<{
    type: "info" | "error";
    text: string;
  } | null>(null);

  const fetchReport = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await adminApi.get<LinkCheckReportResponse>(
          "/api/admin/link-check",
          {
            params: { status: filter },
          }
        );
        setReport(res.data);
      } catch (err) {
        console.error("リンクチェック結果取得失敗", err);
        if (!silent) {
          setNotice({
            type: "error",
            text: "リンクチェック結果の読み込みに失敗しました。",
          });
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [filter]
  );

  useEffect(() => {
    fetchReport(false);
  }, [fetchReport]);

  // チェック実行中は 3 秒間隔で自動更新する
  useEffect(() => {
    if (!report?.isRunning) return;
    const timer = window.setInterval(() => {
      fetchReport(true);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [report?.isRunning, fetchReport]);

  const handleRunManualCheck = async () => {
    if (starting || report?.isRunning) return;
    setStarting(true);
    setNotice(null);

    try {
      await adminApi.post("/api/admin/link-check/run");
      setNotice({
        type: "info",
        text: "リンク・画像チェックを開始しました。完了すると結果が自動で更新されます。",
      });
      await fetchReport(true);
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.data?.error) {
        setNotice({ type: "error", text: String(err.response.data.error) });
      } else {
        setNotice({
          type: "error",
          text: "チェックの開始に失敗しました。",
        });
      }
    } finally {
      setStarting(false);
    }
  };

  const completed = report?.latestCompletedRun ?? null;
  const latestRun = report?.latestRun ?? null;
  const isRunning = Boolean(report?.isRunning);
  const results = report?.results ?? [];
  const recentRuns = report?.recentRuns ?? [];

  return (
    <div className="link-check-container">
      <header className="link-check-header">
        <div>
          <h1>リンク・画像チェック</h1>
          <p className="link-check-subtitle">
            公開記事内の外部リンク・内部リンク・画像ファイルの到達性を定期点検します（毎週日曜 03:00 JST 自動実行）
          </p>
        </div>
        <button
          type="button"
          className="link-check-run-btn"
          onClick={handleRunManualCheck}
          disabled={starting || isRunning}
        >
          {isRunning
            ? "チェック実行中..."
            : starting
              ? "開始中..."
              : "今すぐチェック実行"}
        </button>
      </header>

      {isRunning && (
        <div className="link-check-banner banner-running" role="status">
          ⏳ 現在リンク・画像チェックを実行中です（外部サイトへの負荷を抑えるため間隔を空けて確認しています）。完了次第自動で更新されます。
        </div>
      )}

      {notice && (
        <div
          className={`link-check-banner ${
            notice.type === "error" ? "banner-error" : "banner-info"
          }`}
          role="status"
        >
          {notice.text}
        </div>
      )}

      {latestRun?.status === "failed" && latestRun.errorMessage && (
        <div className="link-check-banner banner-error" role="alert">
          前回の実行（{formatJstDisplay(latestRun.startedAt)}）はエラーで終了しました:{" "}
          {latestRun.errorMessage}
        </div>
      )}

      {/* サマリー KPI */}
      <section className="link-check-kpi-grid">
        <div className="link-check-kpi-card">
          <span className="kpi-label">最終完了日時（JST）</span>
          <strong className="kpi-value kpi-date">
            {completed?.finishedAt
              ? formatJstDisplay(completed.finishedAt)
              : "未実行"}
          </strong>
        </div>
        <div className="link-check-kpi-card">
          <span className="kpi-label">チェック公開記事数</span>
          <strong className="kpi-value">
            {completed ? `${completed.postsChecked} 件` : "—"}
          </strong>
        </div>
        <div className="link-check-kpi-card">
          <span className="kpi-label">正常 / 総チェック項目</span>
          <strong className="kpi-value kpi-ok">
            {completed
              ? `${completed.okCount} / ${completed.totalItems}`
              : "—"}
          </strong>
        </div>
        <div className="link-check-kpi-card">
          <span className="kpi-label">リンク切れ・画像欠落</span>
          <strong
            className={`kpi-value ${
              (completed?.brokenCount ?? 0) > 0 ? "kpi-broken" : "kpi-ok"
            }`}
          >
            {completed ? `${completed.brokenCount} 件` : "—"}
          </strong>
        </div>
        <div className="link-check-kpi-card">
          <span className="kpi-label">要確認（403等）</span>
          <strong
            className={`kpi-value ${
              (completed?.warningCount ?? 0) > 0 ? "kpi-warning" : "kpi-ok"
            }`}
          >
            {completed ? `${completed.warningCount} 件` : "—"}
          </strong>
        </div>
      </section>

      {/* フィルタータブ */}
      <section className="link-check-section">
        <div className="link-check-section-head">
          <h2>検出された問題・要確認項目</h2>
          <div className="link-check-filters" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={filter === "all"}
              className={`filter-tab ${filter === "all" ? "active" : ""}`}
              onClick={() => setFilter("all")}
            >
              すべて
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filter === "broken"}
              className={`filter-tab ${filter === "broken" ? "active" : ""}`}
              onClick={() => setFilter("broken")}
            >
              リンク切れ・画像欠落
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filter === "warning"}
              className={`filter-tab ${filter === "warning" ? "active" : ""}`}
              onClick={() => setFilter("warning")}
            >
              要確認（403等）
            </button>
          </div>
        </div>

        {loading ? (
          <p className="link-check-empty">読み込み中...</p>
        ) : !completed ? (
          <p className="link-check-empty">
            まだチェックが実行されていません。右上の「今すぐチェック実行」から初回チェックを行えます。
          </p>
        ) : results.length === 0 ? (
          <div className="link-check-ok-box">
            ✅ 該当する問題は検出されませんでした（全 {completed.totalItems} 項目中{" "}
            {completed.okCount} 項目正常）。
          </div>
        ) : (
          <div className="link-check-table-wrap">
            <table className="link-check-table">
              <thead>
                <tr>
                  <th>状態</th>
                  <th>種別</th>
                  <th>対象記事</th>
                  <th>対象 URL / ファイル</th>
                  <th>詳細・ステータス</th>
                  <th>確認日時（JST）</th>
                </tr>
              </thead>
              <tbody>
                {results.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <span
                        className={`lc-pill ${
                          item.resultStatus === "broken"
                            ? "pill-broken"
                            : "pill-warning"
                        }`}
                      >
                        {item.resultStatus === "broken"
                          ? "リンク切れ"
                          : "要確認"}
                      </span>
                    </td>
                    <td>
                      <span className="lc-type-badge">
                        {CHECK_TYPE_LABELS[item.checkType] ?? item.checkType}
                      </span>
                    </td>
                    <td>
                      <Link
                        to={`/admin/edit-post/${item.postId}`}
                        className="lc-post-link"
                      >
                        #{item.postId} {item.postTitle}
                      </Link>
                    </td>
                    <td className="lc-url-cell">
                      {item.targetUrl.startsWith("http://") ||
                      item.targetUrl.startsWith("https://") ? (
                        <a
                          href={item.targetUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="lc-ext-url"
                        >
                          {item.targetUrl}
                        </a>
                      ) : (
                        <code>{item.targetUrl}</code>
                      )}
                    </td>
                    <td>
                      <span className="lc-reason">{item.reason}</span>
                    </td>
                    <td className="lc-date-cell">
                      {formatJstDisplay(item.checkedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 実行履歴 */}
      <section className="link-check-section">
        <h2>実行履歴（直近10回）</h2>
        {recentRuns.length === 0 ? (
          <p className="link-check-empty">実行履歴はまだありません。</p>
        ) : (
          <div className="link-check-table-wrap">
            <table className="link-check-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>種別</th>
                  <th>結果</th>
                  <th>開始日時（JST）</th>
                  <th>完了日時（JST）</th>
                  <th>記事数</th>
                  <th>正常 / 総数</th>
                  <th>リンク切れ</th>
                  <th>要確認</th>
                </tr>
              </thead>
              <tbody>
                {recentRuns.map((run) => (
                  <tr key={run.id}>
                    <td>#{run.id}</td>
                    <td>
                      {run.triggerType === "scheduled" ? "定期実行" : "手動実行"}
                    </td>
                    <td>
                      <span className={`lc-pill pill-run-${run.status}`}>
                        {run.status === "completed"
                          ? "完了"
                          : run.status === "running"
                            ? "実行中"
                            : "失敗"}
                      </span>
                    </td>
                    <td className="lc-date-cell">
                      {formatJstDisplay(run.startedAt)}
                    </td>
                    <td className="lc-date-cell">
                      {run.finishedAt ? formatJstDisplay(run.finishedAt) : "—"}
                    </td>
                    <td>{run.postsChecked}</td>
                    <td>
                      {run.okCount} / {run.totalItems}
                    </td>
                    <td>{run.brokenCount}</td>
                    <td>{run.warningCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
