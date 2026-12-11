import { publicApi } from "@/lib/apiClient";

export type CategoryCount = {
  id: number;
  name: string;
  count: number;
};

export type TagCount = {
  id: number;
  name: string;
  count: number;
};

export type PopularPost = {
  rank: number;
  id: string;
  title: string;
  category_name: string;
};

export type PopularPostsData = {
  daily: PopularPost[];
  weekly: PopularPost[];
  monthly: PopularPost[];
};

const CACHE_TTL_MS = 5 * 60 * 1000; // 5分

type CacheEntry<T> = {
  data: T;
  expiresAt: number;
};

const cache = new Map<string, CacheEntry<unknown>>();
const inFlight = new Map<string, Promise<unknown>>();

function fetchCachedJson<T>(url: string, fallback: T): Promise<T> {
  const now = Date.now();
  const cached = cache.get(url);
  if (cached && cached.expiresAt > now) {
    return Promise.resolve(cached.data as T);
  }

  const pending = inFlight.get(url);
  if (pending) {
    return pending as Promise<T>;
  }

  const request = publicApi
    .get<T>(url)
    .then((res) => {
      const value = res.data ?? fallback;
      cache.set(url, { data: value, expiresAt: Date.now() + CACHE_TTL_MS });
      return value;
    })
    .finally(() => {
      inFlight.delete(url);
    });

  inFlight.set(url, request);
  return request;
}

export function getCategoriesData(): Promise<CategoryCount[]> {
  return fetchCachedJson<CategoryCount[]>("/data/categories.json", []);
}

export function getTagsData(): Promise<TagCount[]> {
  return fetchCachedJson<TagCount[]>("/data/tags.json", []);
}

export function getPopularPostsData(): Promise<PopularPostsData> {
  return fetchCachedJson<PopularPostsData>("/data/popular_posts.json", {
    daily: [],
    weekly: [],
    monthly: [],
  });
}
