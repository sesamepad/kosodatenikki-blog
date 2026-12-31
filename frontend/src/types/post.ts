export type Post = {
  ID: string;
  TITLE: string;
  SLUG: string;
  CATEGORY_NAME?: string;
  TAGS_NAME?: string[];
  MAIN_TEXT: string;
  CREATE_DATE: string;
};

export type AdjacentPostLink = {
  id: number;
  title: string;
  category: string;
  createDate: string;
};

export type AdjacentPosts = {
  prev: AdjacentPostLink | null;
  next: AdjacentPostLink | null;
};
