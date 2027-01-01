export type CountRow = {
  COUNTA: number;
};

export type MaxIdRow = {
  ID: number | null;
};

export type TaxonomyRow = {
  ID: number;
  NAME: string;
  NAME_EN: string;
};

export type TaxonomyCountRow = {
  id: number;
  name: string;
  count: number;
};

export type PublicPostSummaryRow = {
  ID: number;
  TITLE: string;
  SLUG: string;
  CATEGORY_NAME: string | null;
  TAGS_NAME: string | null;
  MAIN_TEXT: string;
  CREATE_DATE: string;
};

export type PublicPostDetailRow = {
  TITLE: string;
  CATEGORY_NAME: string | null;
  TAGS_NAME: string | null;
  EXCERPT: string;
  UPDATE_DATE: string;
  UPDATE_DATE_RAW: string | null;
};

export type RelationPostRow = {
  id: number;
  title: string;
  main_text: string;
  category_name: string;
};

export type AdminPostListRow = {
  ID: number;
  CATEGORY: string | null;
  TITLE: string;
  CREATE_DATE: string;
  UPDATE_DATE: string;
  STATUS: number;
  RAW_STATUS: string;
  SCHEDULED_AT: string | null;
};

export type DraftListRow = {
  ID: number;
  TITLE: string;
  STATUS: string;
  SCHEDULED_AT: string | null;
  UPDATE_DATE: string;
};

export type EditPostRow = {
  ID: number | null;
  TITLE: string | null;
  CATEGORY_ID: number | null;
  EXCERPT: string | null;
  STATUS: string | null;
  SCHEDULED_AT: string | null;
  TAG_IDS: string | null;
  UPDATE_DATE: string | null;
};

export type CategoryNameEnRow = {
  NAME_EN: string;
};

export type PopularPostRankRow = {
  ID: number;
  TITLE: string;
  CATEGORY_NAME: string;
};
