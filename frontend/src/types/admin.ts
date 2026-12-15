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

export type AnalyticsDaily = {
  date: string;
  pv: number;
  uu: number;
};

export type AnalyticsTopPost = {
  postId: number;
  title: string;
  pv: number;
  uu: number;
};

export type AnalyticsBreakdown = {
  name: string;
  pv: number;
  uu: number;
};

export type AnalyticsResponse = {
  days: number;
  startDate: string;
  endDate: string;
  totals: {
    pv: number;
    uu: number;
    pvPerDay: number;
  };
  daily: AnalyticsDaily[];
  topPosts: AnalyticsTopPost[];
  referrers: AnalyticsBreakdown[];
  devices: AnalyticsBreakdown[];
};
