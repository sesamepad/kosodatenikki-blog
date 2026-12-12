import type { ArticleCheckResult, RiskLevel } from "@/types/articleCheck";

type ArticleCheckPanelProps = {
  loading: boolean;
  result: ArticleCheckResult | null;
  error: string | null;
  appliedExcerpt: string;
  onApplyExcerpt: (text: string) => void;
  onRecheck: () => void;
  onClose: () => void;
};

function getRiskLabel(level: RiskLevel): string {
  switch (level) {
    case "high":
      return "高リスク";
    case "medium":
      return "要注意";
    default:
      return "低リスク";
  }
}

function getScoreClass(score: number): string {
  if (score >= 80) return "score-high";
  if (score >= 60) return "score-medium";
  return "score-low";
}

export default function ArticleCheckPanel({
  loading,
  result,
  error,
  appliedExcerpt,
  onApplyExcerpt,
  onRecheck,
  onClose,
}: ArticleCheckPanelProps) {
  return (
    <section className="ai-check-panel" aria-live="polite">
      <div className="ai-panel-header">
        <div className="ai-panel-title-group">
          <h2>✨ AI 記事チェック</h2>
          {result?.model && (
            <span className="ai-model-badge">{result.model}</span>
          )}
        </div>
        <div className="ai-panel-actions">
          <button
            type="button"
            className="ai-panel-btn"
            onClick={onRecheck}
            disabled={loading}
          >
            {loading ? "診断中..." : "再チェック"}
          </button>
          <button
            type="button"
            className="ai-panel-btn btn-subtle"
            onClick={onClose}
            disabled={loading}
          >
            閉じる
          </button>
        </div>
      </div>

      {loading && (
        <div className="ai-loading-state">
          <span className="ai-spinner" aria-hidden="true" />
          <span>
            Gemini AI が SEO・Google AdSense ポリシー・おすすめ抜粋文を診断しています...
          </span>
        </div>
      )}

      {!loading && error && (
        <div className="ai-error-box">
          <p>{error}</p>
        </div>
      )}

      {!loading && result && (
        <div className="ai-result-body">
          <div className="ai-result-grid">
            {/* SEO 評価カード */}
            <article className="ai-card">
              <div className="ai-card-header">
                <h3>📈 SEO 評価・改善提案</h3>
                <span
                  className={`ai-score-badge ${getScoreClass(result.seo.score)}`}
                >
                  {result.seo.score} / 100
                </span>
              </div>

              {result.seo.summary && (
                <p className="ai-card-summary">{result.seo.summary}</p>
              )}

              <dl className="ai-review-list">
                {result.seo.titleReview && (
                  <>
                    <dt>タイトル</dt>
                    <dd>{result.seo.titleReview}</dd>
                  </>
                )}
                {result.seo.headingReview && (
                  <>
                    <dt>見出し構成</dt>
                    <dd>{result.seo.headingReview}</dd>
                  </>
                )}
                {result.seo.searchIntentReview && (
                  <>
                    <dt>検索意図との整合性</dt>
                    <dd>{result.seo.searchIntentReview}</dd>
                  </>
                )}
              </dl>

              {result.seo.suggestions.length > 0 && (
                <div className="ai-sub-section">
                  <h4>優先改善アクション</h4>
                  <ul className="ai-bullet-list">
                    {result.seo.suggestions.map((suggestion, idx) => (
                      <li key={idx}>{suggestion}</li>
                    ))}
                  </ul>
                </div>
              )}
            </article>

            {/* Google AdSense ポリシー診断カード */}
            <article className="ai-card">
              <div className="ai-card-header">
                <h3>🛡️ AdSense ポリシー診断</h3>
                <span className={`ai-risk-badge risk-${result.adsense.riskLevel}`}>
                  {getRiskLabel(result.adsense.riskLevel)}
                </span>
              </div>

              {result.adsense.summary && (
                <p className="ai-card-summary">{result.adsense.summary}</p>
              )}

              <div className="ai-sub-section">
                <h4>懸念・確認ポイント</h4>
                {result.adsense.issues.length === 0 ? (
                  <p className="ai-empty-issues">
                    現時点でポリシー違反の大きな懸念は検出されませんでした。
                  </p>
                ) : (
                  <ul className="ai-issue-list">
                    {result.adsense.issues.map((issue, idx) => (
                      <li key={idx} className="ai-issue-item">
                        <div className="ai-issue-meta">
                          <span
                            className={`ai-severity-pill risk-${issue.severity}`}
                          >
                            {getRiskLabel(issue.severity)}
                          </span>
                          <strong>{issue.category}</strong>
                        </div>
                        <p>{issue.detail}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {result.adsense.passedChecks.length > 0 && (
                <div className="ai-sub-section">
                  <h4>良好な観点</h4>
                  <ul className="ai-passed-list">
                    {result.adsense.passedChecks.map((item, idx) => (
                      <li key={idx}>✓ {item}</li>
                    ))}
                  </ul>
                </div>
              )}
            </article>
          </div>

          {/* おすすめ抜粋文の提案 */}
          {result.excerpts.length > 0 && (
            <article className="ai-card ai-excerpts-card">
              <div className="ai-card-header">
                <h3>✏️ カード用おすすめ抜粋文の提案（120文字以内）</h3>
              </div>
              <div className="ai-excerpt-list">
                {result.excerpts.map((item, idx) => {
                  const charLen = [...item.text].length;
                  const isApplied = appliedExcerpt.trim() === item.text.trim();
                  return (
                    <div key={idx} className="ai-excerpt-item">
                      <div className="ai-excerpt-top">
                        <div className="ai-excerpt-meta">
                          <span className="ai-excerpt-label">{item.label}</span>
                          <span className="ai-excerpt-count">
                            {charLen} / 120 文字
                          </span>
                        </div>
                        <button
                          type="button"
                          className={`ai-apply-excerpt-btn ${
                            isApplied ? "applied" : ""
                          }`}
                          onClick={() => onApplyExcerpt(item.text)}
                        >
                          {isApplied ? "✓ 反映済み" : "この抜粋を反映"}
                        </button>
                      </div>
                      <p className="ai-excerpt-text">{item.text}</p>
                    </div>
                  );
                })}
              </div>
            </article>
          )}
        </div>
      )}
    </section>
  );
}
