import type { AnalyticsDailyPoint } from "@/types/admin";
import { useMemo, useState } from "react";

type AnalyticsChartProps = {
  daily: AnalyticsDailyPoint[];
};

const SVG_WIDTH = 920;
const SVG_HEIGHT = 290;
const PADDING = { top: 20, right: 20, bottom: 42, left: 52 };
const PLOT_WIDTH = SVG_WIDTH - PADDING.left - PADDING.right;
const PLOT_HEIGHT = SVG_HEIGHT - PADDING.top - PADDING.bottom;

function formatShortDate(dateStr: string, showYear: boolean): string {
  const parts = dateStr.split("-");
  if (parts.length !== 3) return dateStr;
  const year = parts[0];
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  return showYear ? `${year}/${month}/${day}` : `${month}/${day}`;
}

function calcNiceMax(maxVal: number): number {
  if (maxVal <= 0) return 10;
  const magnitude = Math.pow(10, Math.floor(Math.log10(maxVal)));
  const normalized = maxVal / magnitude;
  if (normalized <= 1) return magnitude;
  if (normalized <= 2) return 2 * magnitude;
  if (normalized <= 5) return 5 * magnitude;
  return 10 * magnitude;
}

export default function AnalyticsChart({ daily }: AnalyticsChartProps) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const { maxVal, yTicks, xLabelIndices, showYear } = useMemo(() => {
    let peak = 0;
    for (const point of daily) {
      if (point.pv > peak) peak = point.pv;
      if (point.uu > peak) peak = point.uu;
    }
    const niceMax = calcNiceMax(peak);
    const ticks = [0, 0.25, 0.5, 0.75, 1].map((ratio) =>
      Math.round(niceMax * ratio)
    );

    const indices = new Set<number>();
    const count = daily.length;
    if (count > 0) {
      const targetLabels = count <= 7 ? count : count <= 30 ? 7 : 8;
      const step = Math.max(1, Math.ceil((count - 1) / Math.max(1, targetLabels - 1)));
      for (let i = 0; i < count; i += step) {
        indices.add(i);
      }
      indices.add(count - 1);
    }

    return {
      maxVal: niceMax,
      yTicks: ticks,
      xLabelIndices: indices,
      showYear: count > 180,
    };
  }, [daily]);

  if (daily.length === 0) {
    return (
      <div className="analytics-empty">表示できる日別データがありません。</div>
    );
  }

  const slotWidth = PLOT_WIDTH / daily.length;
  const barWidth = Math.max(
    1.5,
    Math.min(28, slotWidth * (daily.length > 90 ? 0.78 : 0.62))
  );

  const getCenterX = (index: number) =>
    PADDING.left + slotWidth * index + slotWidth / 2;
  const getY = (value: number) =>
    PADDING.top + PLOT_HEIGHT - (value / maxVal) * PLOT_HEIGHT;

  const uuPathPoints = daily
    .map((point, index) => `${getCenterX(index).toFixed(1)},${getY(point.uu).toFixed(1)}`)
    .join(" ");

  const activePoint =
    hoveredIndex !== null && hoveredIndex >= 0 && hoveredIndex < daily.length
      ? daily[hoveredIndex]
      : null;

  const showUuDots = daily.length <= 45;

  return (
    <div className="analytics-chart-wrapper">
      <div className="analytics-chart-legend">
        <span className="legend-item">
          <span className="legend-swatch legend-pv" />
          PV（ページビュー）
        </span>
        <span className="legend-item">
          <span className="legend-swatch legend-uu" />
          UU（日別ユニーク訪問者）
        </span>
        <span className="legend-item">
          <span className="legend-swatch legend-provisional" />
          本日速報値
        </span>
      </div>

      <div className="analytics-chart-canvas">
        <svg
          viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
          className="analytics-svg"
          role="img"
          aria-label="日別 PV・UU 推移グラフ"
          onMouseLeave={() => setHoveredIndex(null)}
        >
          {/* Y軸グリッド・目盛り */}
          {yTicks.map((tick, idx) => {
            const y = getY(tick);
            return (
              <g key={`${tick}-${idx}`}>
                <line
                  x1={PADDING.left}
                  y1={y}
                  x2={SVG_WIDTH - PADDING.right}
                  y2={y}
                  className="chart-grid-line"
                />
                <text
                  x={PADDING.left - 10}
                  y={y + 4}
                  textAnchor="end"
                  className="chart-axis-text"
                >
                  {tick.toLocaleString()}
                </text>
              </g>
            );
          })}

          {/* PV 棒グラフ */}
          {daily.map((point, index) => {
            const cx = getCenterX(index);
            const y = getY(point.pv);
            const height = Math.max(0, PADDING.top + PLOT_HEIGHT - y);
            const isActive = hoveredIndex === index;
            const barClass = [
              "chart-pv-bar",
              point.isProvisional ? "is-provisional" : "",
              point.isLegacy ? "is-legacy" : "",
              isActive ? "is-active" : "",
            ]
              .filter(Boolean)
              .join(" ");

            return (
              <rect
                key={`bar-${point.date}`}
                x={cx - barWidth / 2}
                y={y}
                width={barWidth}
                height={height}
                rx={barWidth >= 4 ? 2 : 0}
                className={barClass}
              />
            );
          })}

          {/* UU 折れ線 */}
          <polyline
            fill="none"
            points={uuPathPoints}
            className="chart-uu-line"
          />

          {/* UU ポイント */}
          {daily.map((point, index) => {
            const isActive = hoveredIndex === index;
            if (!showUuDots && !isActive) return null;
            return (
              <circle
                key={`dot-${point.date}`}
                cx={getCenterX(index)}
                cy={getY(point.uu)}
                r={isActive ? 5 : 3}
                className={`chart-uu-dot ${isActive ? "is-active" : ""}`}
              />
            );
          })}

          {/* X軸ラベル */}
          {daily.map((point, index) => {
            if (!xLabelIndices.has(index)) return null;
            return (
              <text
                key={`xlabel-${point.date}`}
                x={getCenterX(index)}
                y={SVG_HEIGHT - 14}
                textAnchor="middle"
                className="chart-axis-text"
              >
                {formatShortDate(point.date, showYear)}
              </text>
            );
          })}

          {/* ホバー検出用の透明オーバーレイ */}
          {daily.map((point, index) => (
            <rect
              key={`hit-${point.date}`}
              x={PADDING.left + slotWidth * index}
              y={PADDING.top}
              width={slotWidth}
              height={PLOT_HEIGHT}
              fill="transparent"
              className="chart-hit-area"
              onMouseEnter={() => setHoveredIndex(index)}
              onFocus={() => setHoveredIndex(index)}
              onBlur={() => setHoveredIndex(null)}
              tabIndex={0}
              aria-label={`${point.date}: PV ${point.pv}, UU ${point.uu}`}
            />
          ))}
        </svg>

        {activePoint && hoveredIndex !== null && (
          <div
            className="analytics-chart-tooltip"
            style={{
              left: `${Math.min(
                82,
                Math.max(12, ((hoveredIndex + 0.5) / daily.length) * 100)
              )}%`,
            }}
          >
            <div className="tooltip-date">
              {activePoint.date}
              {activePoint.isProvisional && (
                <span className="tooltip-badge badge-provisional">速報</span>
              )}
              {activePoint.isLegacy && (
                <span className="tooltip-badge badge-legacy">旧計測補完</span>
              )}
            </div>
            <div className="tooltip-row">
              <span>PV</span>
              <strong>{activePoint.pv.toLocaleString()}</strong>
            </div>
            <div className="tooltip-row">
              <span>UU</span>
              <strong>{activePoint.uu.toLocaleString()}</strong>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
