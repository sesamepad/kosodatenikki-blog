import type { Post } from "@/types/post";
import { useEffect, useState } from "react";

type UsePostsListOptions = {
  categoryName?: string;
  tagName?: string;
  searchQuery?: string;
  scrollTarget?: "top" | "set-point";
};

type PostsListApiResponse = {
  posts?: Post[];
  totalPages?: number;
  totalCount?: number;
  error?: string;
};

export function usePostsList({
  categoryName,
  tagName,
  searchQuery,
  scrollTarget = "top",
}: UsePostsListOptions = {}) {
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState<number | null>(null);

  // 絞り込み条件や検索語が変わったら1ページ目へ戻す
  useEffect(() => {
    setPage(1);
  }, [categoryName, tagName, searchQuery]);

  useEffect(() => {
    const isSearchMode = searchQuery !== undefined;
    const trimmedQuery = searchQuery?.replace(/\u3000/g, " ").trim() ?? "";

    if (isSearchMode && !trimmedQuery) {
      setPosts([]);
      setTotalPages(0);
      setTotalCount(0);
      setError(null);
      setNotFound(false);
      setLoading(false);
      return;
    }

    const isFiltered =
      !isSearchMode && (categoryName !== undefined || tagName !== undefined);
    if (isFiltered && !categoryName && !tagName) {
      return;
    }

    let cancelled = false;

    const fetchPosts = async () => {
      try {
        setLoading(true);
        setError(null);
        setNotFound(false);

        const params = new URLSearchParams({ page: String(page) });
        if (isSearchMode) {
          params.set("q", trimmedQuery);
        } else {
          if (categoryName) {
            params.set("category", categoryName);
          }
          if (tagName) {
            params.set("tag", tagName);
          }
        }

        const response = await fetch(`/api/posts?${params.toString()}`);

        if (response.status === 404) {
          if (!cancelled) {
            setPosts([]);
            setTotalPages(0);
            setTotalCount(0);
            setNotFound(true);
          }
          return;
        }

        if (!response.ok) {
          let errMsg = isSearchMode
            ? "検索に失敗しました。"
            : isFiltered
              ? "投稿取得失敗"
              : "データの取得に失敗しました";
          try {
            const errJson = (await response.json()) as PostsListApiResponse;
            if (errJson.error) errMsg = errJson.error;
          } catch {
            // ignore non-JSON error
          }
          throw new Error(errMsg);
        }

        const data: PostsListApiResponse = await response.json();
        if (!cancelled) {
          const list = Array.isArray(data.posts) ? data.posts : [];
          setPosts(list);
          setTotalPages(data.totalPages ?? (isSearchMode ? 0 : 1));
          setTotalCount(
            typeof data.totalCount === "number" ? data.totalCount : list.length
          );
        }
      } catch (err) {
        if (!cancelled) {
          if (isFiltered || isSearchMode) {
            setError(
              err instanceof Error ? err.message : "予期せぬエラーが発生しました"
            );
          } else {
            console.error(err);
            setError("記事の読み込み中にエラーが発生しました。");
          }
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    fetchPosts();

    if (scrollTarget === "set-point") {
      const targetElement = document.getElementById("set-point");
      if (targetElement) {
        targetElement.scrollIntoView({ behavior: "smooth" });
      }
    } else {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }

    return () => {
      cancelled = true;
    };
  }, [categoryName, tagName, searchQuery, page, scrollTarget]);

  return {
    posts,
    loading,
    error,
    notFound,
    page,
    totalPages,
    totalCount,
    setPage,
  };
}
