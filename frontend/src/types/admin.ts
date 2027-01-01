export type TaxonomyItem = {
  ID: number;
  NAME: string;
  NAME_EN: string;
};

export type EditPostResponse = {
  id: number;
  title: string;
  category_id: number | null;
  excerpt?: string;
  status?: string;
  scheduled_at?: string | null;
  tag_ids: number[];
  markdown: string;
  image_paths: string[];
  update_date: string;
};

export type AdminPostSummary = {
  ID: number;
  CATEGORY: string;
  TITLE: string;
  CREATE_DATE: string;
  UPDATE_DATE: string;
  STATUS: boolean | number;
  RAW_STATUS?: string;
  SCHEDULED_AT?: string | null;
};

export type DraftSummary = {
  ID: number;
  TITLE: string;
  STATUS?: string;
  SCHEDULED_AT?: string | null;
  UPDATE_DATE: string;
};

export type DashboardCounts = {
  drafts: number;
  scheduled?: number;
  posts: number;
  categories: number;
  tags: number;
};

export type PreviewTokenItem = {
  id: number;
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
  status: "active" | "expired" | "revoked";
};

export type CreatedPreviewTokenResponse = {
  id: number;
  previewUrl: string;
  createdAt: string;
  expiresAt: string;
};

export type AnalyticsDays = 7 | 30 | 90 | 365;

export type AnalyticsDeviceType = "mobile" | "tablet" | "desktop" | "other";

export type AnalyticsDailyPoint = {
  date: string;
  pv: number;
  uu: number;
  isProvisional: boolean;
  isLegacy: boolean;
};

export type AnalyticsTopPost = {
  postId: number;
  title: string;
  categoryName: string;
  pv: number;
  uu: number;
};

export type AnalyticsReferrer = {
  host: string;
  pv: number;
  uu: number;
  ratio: number;
};

export type AnalyticsDevice = {
  deviceType: AnalyticsDeviceType;
  pv: number;
  uu: number;
  ratio: number;
};

export type AnalyticsResponse = {
  range: {
    days: AnalyticsDays;
    startDate: string;
    endDate: string;
    timezone: string;
  };
  summary: {
    totalPv: number;
    totalUu: number;
    avgDailyPv: number;
    avgDailyUu: number;
    todayPv: number;
    todayUu: number;
    pvPerUu: number;
  };
  daily: AnalyticsDailyPoint[];
  topPosts: AnalyticsTopPost[];
  referrers: AnalyticsReferrer[];
  devices: AnalyticsDevice[];
  hasLegacyFallback: boolean;
};

export type LinkCheckType =
  | "external_link"
  | "internal_link"
  | "external_image"
  | "local_image"
  | "cover_image";

export type LinkCheckIssueStatus = "broken" | "warning";

export type LinkCheckRunSummary = {
  id: number;
  triggerType: string;
  status: string;
  startedAt: string;
  finishedAt: string | null;
  postsChecked: number;
  totalItems: number;
  okCount: number;
  brokenCount: number;
  warningCount: number;
  errorMessage: string | null;
};

export type LinkCheckResultItem = {
  id: number;
  runId: number;
  postId: number;
  postTitle: string;
  checkType: LinkCheckType;
  targetUrl: string;
  resultStatus: LinkCheckIssueStatus;
  httpStatus: number | null;
  reason: string;
  checkedAt: string;
};

export type LinkCheckReportResponse = {
  isRunning: boolean;
  latestRun: LinkCheckRunSummary | null;
  latestCompletedRun: LinkCheckRunSummary | null;
  results: LinkCheckResultItem[];
  recentRuns: LinkCheckRunSummary[];
};
