export type RiskLevel = "low" | "medium" | "high";

export type AdsenseIssue = {
  category: string;
  severity: RiskLevel;
  detail: string;
};

export type ExcerptSuggestion = {
  label: string;
  text: string;
};

export type ArticleCheckResult = {
  seo: {
    score: number;
    summary: string;
    titleReview: string;
    headingReview: string;
    searchIntentReview: string;
    suggestions: string[];
  };
  adsense: {
    riskLevel: RiskLevel;
    summary: string;
    issues: AdsenseIssue[];
    passedChecks: string[];
  };
  excerpts: ExcerptSuggestion[];
  model: string;
};
