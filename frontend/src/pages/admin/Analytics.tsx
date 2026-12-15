import { adminApi } from "@/lib/apiClient";
import "@/styles/admin/Analytics.css";
import type { AnalyticsResponse } from "@/types/admin";
import { useEffect, useMemo, useState } from "react";

const PERIODS = [7, 30, 90, 365] as const;

const DEVICE_LABELS: Record<string, string> = {
  mobile: "モバイル",
  tablet: "タブレット",
  desktop: "デスクトップ",
  other: "その他",
  unknown: "不明（旧データ）",
};

const REFERRER_LABELS: Record<string, string> = {
  "(direct)": "直接アクセス",
  "(internal)": "サイト内遷移",
  "(unknown)": "不明（旧データ）",
};

function formatDate(dateStr: string): string {
  const [, month, day] = dateStr.split("-");
  return `${Number(month)}/${Number(day)}`;
}

/** PV（棒）とUU（線）の日別推移グラフ。外部ライブラリなしのSVG描画 */
function DailyChart({ data }: { data: AnalyticsResponse["daily"] }) {
  const width = 720;
  const height = 220;
  const padding = { top: 12, right: 12, bottom: 28, left: 40 };
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;
  const maxValue = Math.max(1, ...data.map((d) => Math.max(d.pv, d.uu)));
  const barWidth = Math.max(1, (chartWidth / data.length) * 0.7);
  const step = chartWidth / data.length;

  const uuPoints = data
    .map((d, i) => {
      const x = padding.left + step * i + step / 2;
      const y = padding.top + chartHeight - (d.uu / maxValue) * chartHeight;
      return `${x},${y}`;
    })
    .join(" ");

  const labelEvery = Math.ceil(data.length / 10);

  return (
    <svg
      className="analytics-chart"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label="日別PVとUUの推移"
    >
      {[0, 0.5, 1].map((ratio) => {
        const y = padding.top + chartHeight * (1 - ratio);
        return (
          <g key={ratio}>
            <line
              x1={padding.left}
              x2={width - padding.right}
              y1={y}
              y2={y}
              className="analytics-chart-grid"
            />
            <text x={padding.left - 6} y={y + 4} className="analytics-chart-axis" textAnchor="end">
              {Math.round(maxValue * ratio)}
            </text>
          </g>
        );
      })}
      {data.map((d, i) => {
        const barHeight = (d.pv / maxValue) * chartHeight;
        const x = padding.left + step * i + (step - barWidth) / 2;
        const y = padding.top + chartHeight - barHeight;
        return (
          <rect
            key={d.date}
            x={x}
            y={y}
            width={barWidth}
            height={barHeight}
            className="analytics-chart-bar"
          >
            <title>{`${d.date} PV ${d.pv} / UU ${d.uu}`}</title>
          </rect>
        );
      })}
      <polyline points={uuPoints} className="analytics-chart-line" />
      {data.map((d, i) =>
        i % labelEvery === 0 ? (
          <text
            key={d.date}
            x={padding.left + step * i + step / 2}
            y={height - 8}
            className="analytics-chart-axis"
            textAnchor="middle"
          >
            {formatDate(d.date)}
          </text>
        ) : null
      )}
    </svg>
  );
}

export default function AdminAnalytics() {
  const [days, setDays] = useState<number>(30);
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const fetchAnalytics = async () => {
      try {
        const res = await adminApi.get<AnalyticsResponse>(
          "/api/admin/analytics",
          { params: { days } }
        );
        if (!cancelled) {
          setData(res.data);
          setError(null);
        }
      } catch (err) {
        console.error("アクセス解析の取得に失敗しました", err);
        if (!cancelled) setError("アクセス解析の取得に失敗しました");
      }
    };
    fetchAnalytics();
    return () => {
      cancelled = true;
    };
  }, [days]);

  const deviceTotal = useMemo(
    () => data?.devices.reduce((sum, d) => sum + d.pv, 0) ?? 0,
    [data]
  );

  return (
    <div className="analytics-container">
      <h1>📊 アクセス解析</h1>

      <div className="analytics-periods">
        {PERIODS.map((period) => (
          <button
            key={period}
            type="button"
            className={period === days ? "active" : ""}
            onClick={() => setDays(period)}
          >
            {period === 365 ? "1年" : `${period}日`}
          </button>
        ))}
        {data && (
          <span className="analytics-range">
            {data.startDate} 〜 {data.endDate}（当日分は速報値）
          </span>
        )}
      </div>

      {error && <p className="analytics-error">{error}</p>}
      {!data && !error && <p>読み込み中…</p>}

      {data && (
        <>
          <div className="analytics-kpis">
            <div className="analytics-kpi">
              <span className="analytics-kpi-label">PV</span>
              <span className="analytics-kpi-value">
                {data.totals.pv.toLocaleString()}
              </span>
            </div>
            <div className="analytics-kpi">
              <span className="analytics-kpi-label">UU（日別合計）</span>
              <span className="analytics-kpi-value">
                {data.totals.uu.toLocaleString()}
              </span>
            </div>
            <div className="analytics-kpi">
              <span className="analytics-kpi-label">1日平均PV</span>
              <span className="analytics-kpi-value">
                {data.totals.pvPerDay.toLocaleString()}
              </span>
            </div>
          </div>

          <section className="analytics-section">
            <h2>日別推移</h2>
            <div className="analytics-legend">
              <span className="analytics-legend-bar" /> PV
              <span className="analytics-legend-line" /> UU
            </div>
            <DailyChart data={data.daily} />
          </section>

          <div className="analytics-columns">
            <section className="analytics-section">
              <h2>人気記事</h2>
              {data.topPosts.length === 0 ? (
                <p>データがありません</p>
              ) : (
                <table className="analytics-table">
                  <thead>
                    <tr>
                      <th>記事</th>
                      <th>PV</th>
                      <th>UU</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.topPosts.map((post) => (
                      <tr key={post.postId}>
                        <td>{post.title}</td>
                        <td>{post.pv.toLocaleString()}</td>
                        <td>{post.uu.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            <section className="analytics-section">
              <h2>参照元</h2>
              {data.referrers.length === 0 ? (
                <p>データがありません</p>
              ) : (
                <table className="analytics-table">
                  <thead>
                    <tr>
                      <th>参照元</th>
                      <th>PV</th>
                      <th>UU</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.referrers.map((referrer) => (
                      <tr key={referrer.name}>
                        <td>{REFERRER_LABELS[referrer.name] ?? referrer.name}</td>
                        <td>{referrer.pv.toLocaleString()}</td>
                        <td>{referrer.uu.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              <h2>デバイス</h2>
              {data.devices.length === 0 ? (
                <p>データがありません</p>
              ) : (
                <table className="analytics-table">
                  <thead>
                    <tr>
                      <th>デバイス</th>
                      <th>PV</th>
                      <th>割合</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.devices.map((device) => (
                      <tr key={device.name}>
                        <td>{DEVICE_LABELS[device.name] ?? device.name}</td>
                        <td>{device.pv.toLocaleString()}</td>
                        <td>
                          {deviceTotal > 0
                            ? `${Math.round((device.pv / deviceTotal) * 100)}%`
                            : "-"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </div>

          <p className="analytics-note">
            PVは記事ページの閲覧数（ボット除外）、UUはIPとUser-Agentのハッシュによる日別ユニーク訪問者数です。
          </p>
        </>
      )}
    </div>
  );
}
