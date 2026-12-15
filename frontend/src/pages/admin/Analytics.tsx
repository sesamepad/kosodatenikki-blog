import AnalyticsChart from "@/components/admin/AnalyticsChart";
import { adminApi } from "@/lib/apiClient";
import "@/styles/admin/Analytics.css";
import type {
  AnalyticsDays,
  AnalyticsDeviceType,
  AnalyticsResponse,
} from "@/types/admin";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";

const PERIOD_OPTIONS: Array<{ days: AnalyticsDays; label: string }> = [
  { days: 7, label: "7日間" },
  { days: 30, label: "30日間" },
  { days: 90, label: "90日間" },
  { days: 365, label: "365日間" },
];

const DEVICE_META: Record<
  AnalyticsDeviceType,
  { label: string; icon: string; className: string }
> = {
  mobile: { label: "モバイル", icon: "📱", className: "device-mobile" },
  desktop: { label: "デスクトップ", icon: "💻", className: "device-desktop" },
  tablet: { label: "タブレット", icon: "📲", className: "device-tablet" },
  other: { label: "その他", icon: "🌐", className: "device-other" },
};

function formatReferrerLabel(host: string): { primary: string; badge?: string } {
  if (host === "(direct)") {
    return { primary: "直接流入", badge: "(direct)" };
  }
  if (host === "(internal)") {
    return { primary: "サイト内遷移", badge: "(internal)" };
  }
  return { primary: host };
}

export default function Analytics() {
  const [days, setDays] = useState<AnalyticsDays>(30);
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>("");

  const fetchAnalytics = useCallback(async (targetDays: AnalyticsDays) => {
    setLoading(true);
    setError("");
    try {
      const res = await adminApi.get<AnalyticsResponse>(
        "/api/admin/analytics",
        {
          params: { days: targetDays },
        }
      );
      setData(res.data);
    } catch (err) {
      console.error("アクセス解析データの取得に失敗しました:", err);
      setError(
        "アクセス解析データの取得に失敗しました。時間をおいて再度お試しください。"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAnalytics(days);
  }, [days, fetchAnalytics]);

  const maxPostPv =
    data && data.topPosts.length > 0
      ? Math.max(...data.topPosts.map((p) => p.pv), 1)
      : 1;

  const totalDevicePv =
    data?.devices.reduce((acc, item) => acc + item.pv, 0) ?? 0;

  return (
    <div className="analytics-container">
      <div className="analytics-header">
        <div>
          <h1>📊 アクセス解析</h1>
          {data && (
            <p className="analytics-subtitle">
              対象期間: {data.range.startDate} 〜 {data.range.endDate}（
              {data.range.timezone}）
            </p>
          )}
        </div>

        <div className="analytics-controls">
          <div className="analytics-period-group" role="group" aria-label="集計期間">
            {PERIOD_OPTIONS.map((option) => (
              <button
                key={option.days}
                type="button"
                className={`period-button ${days === option.days ? "active" : ""}`}
                onClick={() => setDays(option.days)}
                disabled={loading && days === option.days}
              >
                {option.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="refresh-button"
            onClick={() => fetchAnalytics(days)}
            disabled={loading}
          >
            {loading ? "更新中..." : "↻ 更新"}
          </button>
        </div>
      </div>

      {error && (
        <div className="analytics-alert analytics-alert-error" role="alert">
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="analytics-loading">データを読み込み中...</div>
      ) : data ? (
        <>
          {/* KPI カード */}
          <section className="analytics-kpi-grid" aria-label="主要指標">
            <div className="analytics-kpi-card">
              <div className="kpi-label">合計 PV（{days}日間）</div>
              <div className="kpi-value">
                {data.summary.totalPv.toLocaleString()}
              </div>
              <div className="kpi-sub">
                本日速報: +{data.summary.todayPv.toLocaleString()} PV
              </div>
            </div>

            <div className="analytics-kpi-card">
              <div className="kpi-label">延べ UU（日別ユニーク合計）</div>
              <div className="kpi-value">
                {data.summary.totalUu.toLocaleString()}
              </div>
              <div className="kpi-sub">
                本日速報: +{data.summary.todayUu.toLocaleString()} UU
              </div>
            </div>

            <div className="analytics-kpi-card">
              <div className="kpi-label">1日平均 PV</div>
              <div className="kpi-value">
                {data.summary.avgDailyPv.toLocaleString()}
              </div>
              <div className="kpi-sub">
                1日平均 UU: {data.summary.avgDailyUu.toLocaleString()}
              </div>
            </div>

            <div className="analytics-kpi-card">
              <div className="kpi-label">PV / UU 比</div>
              <div className="kpi-value">
                {data.summary.pvPerUu.toFixed(2)}
              </div>
              <div className="kpi-sub">記事詳細API・ボット除外</div>
            </div>
          </section>

          {/* 補足バナー */}
          <div className="analytics-notice">
            <span>
              ※ 本日分（{data.range.endDate}）は生ログからの速報値です。前日以前は毎日 0:00（JST）に確定集計されます。
            </span>
            {data.hasLegacyFallback && (
              <span>
                {" "}
                また、旧計測期間の一部日程は過去データ（記事別UU）で補完表示しています。
              </span>
            )}
          </div>

          {/* 日別推移グラフ */}
          <section className="analytics-card">
            <div className="analytics-card-header">
              <h2>日別 PV / UU 推移</h2>
              <span className="analytics-card-meta">直近 {days} 日間</span>
            </div>
            <AnalyticsChart daily={data.daily} />
          </section>

          {/* 参照元・デバイス 2カラム */}
          <div className="analytics-two-col">
            <section className="analytics-card">
              <div className="analytics-card-header">
                <h2>参照元（ホスト別）</h2>
                <span className="analytics-card-meta">
                  上位 {data.referrers.length} 件
                </span>
              </div>

              {data.referrers.length === 0 ? (
                <div className="analytics-empty">
                  対象期間の参照元データはまだありません。
                </div>
              ) : (
                <div className="analytics-table-scroll">
                  <table className="analytics-table">
                    <thead>
                      <tr>
                        <th>参照元ホスト</th>
                        <th className="num-col">PV</th>
                        <th className="num-col">UU</th>
                        <th className="ratio-col">割合</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.referrers.map((item) => {
                        const formatted = formatReferrerLabel(item.host);
                        return (
                          <tr key={item.host}>
                            <td>
                              <div className="referrer-cell">
                                <span className="referrer-host">
                                  {formatted.primary}
                                </span>
                                {formatted.badge && (
                                  <span className="referrer-badge">
                                    {formatted.badge}
                                  </span>
                                )}
                              </div>
                              <div className="inline-bar-track">
                                <div
                                  className="inline-bar-fill referrer-bar"
                                  style={{
                                    width: `${Math.min(100, item.ratio)}%`,
                                  }}
                                />
                              </div>
                            </td>
                            <td className="num-col">
                              {item.pv.toLocaleString()}
                            </td>
                            <td className="num-col">
                              {item.uu.toLocaleString()}
                            </td>
                            <td className="ratio-col">
                              {item.ratio.toFixed(1)}%
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="analytics-card">
              <div className="analytics-card-header">
                <h2>デバイス別内訳</h2>
                <span className="analytics-card-meta">
                  合計 {totalDevicePv.toLocaleString()} PV
                </span>
              </div>

              {totalDevicePv === 0 ? (
                <div className="analytics-empty">
                  対象期間のデバイスデータはまだありません。
                </div>
              ) : (
                <>
                  <div
                    className="device-stacked-bar"
                    role="img"
                    aria-label="デバイス別 PV 構成比"
                  >
                    {data.devices
                      .filter((d) => d.pv > 0)
                      .map((device) => {
                        const meta = DEVICE_META[device.deviceType];
                        return (
                          <div
                            key={device.deviceType}
                            className={`device-segment ${meta.className}`}
                            style={{ width: `${device.ratio}%` }}
                            title={`${meta.label}: ${device.pv.toLocaleString()} PV (${device.ratio.toFixed(1)}%)`}
                          />
                        );
                      })}
                  </div>

                  <table className="analytics-table">
                    <thead>
                      <tr>
                        <th>デバイス</th>
                        <th className="num-col">PV</th>
                        <th className="num-col">UU</th>
                        <th className="ratio-col">割合</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.devices.map((device) => {
                        const meta = DEVICE_META[device.deviceType];
                        return (
                          <tr key={device.deviceType}>
                            <td>
                              <span className="device-name-cell">
                                <span
                                  className={`device-dot ${meta.className}`}
                                />
                                {meta.icon} {meta.label}
                              </span>
                            </td>
                            <td className="num-col">
                              {device.pv.toLocaleString()}
                            </td>
                            <td className="num-col">
                              {device.uu.toLocaleString()}
                            </td>
                            <td className="ratio-col">
                              {device.ratio.toFixed(1)}%
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </>
              )}
            </section>
          </div>

          {/* 人気記事ランキング */}
          <section className="analytics-card">
            <div className="analytics-card-header">
              <h2>人気記事ランキング（期間内）</h2>
              <span className="analytics-card-meta">
                上位 {data.topPosts.length} 記事
              </span>
            </div>

            {data.topPosts.length === 0 ? (
              <div className="analytics-empty">
                対象期間の記事アクセスデータはまだありません。
              </div>
            ) : (
              <div className="analytics-table-scroll">
                <table className="analytics-table">
                  <thead>
                    <tr>
                      <th className="rank-col">順位</th>
                      <th>記事タイトル</th>
                      <th>カテゴリ</th>
                      <th className="num-col">PV</th>
                      <th className="num-col">UU</th>
                      <th className="action-col">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.topPosts.map((post, index) => {
                      const rank = index + 1;
                      const barRatio = Math.round((post.pv / maxPostPv) * 100);
                      return (
                        <tr key={post.postId}>
                          <td className="rank-col">
                            <span
                              className={`rank-badge ${
                                rank <= 3 ? `rank-top-${rank}` : ""
                              }`}
                            >
                              {rank}
                            </span>
                          </td>
                          <td>
                            <a
                              href={`/post/${post.postId}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="post-title-link"
                            >
                              {post.title}
                            </a>
                            <div className="inline-bar-track">
                              <div
                                className="inline-bar-fill post-bar"
                                style={{ width: `${barRatio}%` }}
                              />
                            </div>
                          </td>
                          <td>
                            <span className="category-pill">
                              {post.categoryName}
                            </span>
                          </td>
                          <td className="num-col">
                            {post.pv.toLocaleString()}
                          </td>
                          <td className="num-col">
                            {post.uu.toLocaleString()}
                          </td>
                          <td className="action-col">
                            <Link
                              to={`/admin/edit-post/${post.postId}`}
                              className="edit-post-link"
                            >
                              編集
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
