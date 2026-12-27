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
};

export type DraftSummary = {
  ID: number;
  TITLE: string;
  UPDATE_DATE: string;
};

export type DashboardCounts = {
  drafts: number;
  posts: number;
  categories: number;
  tags: number;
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
