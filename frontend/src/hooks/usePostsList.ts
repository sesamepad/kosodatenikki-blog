import type { Post } from "@/types/post";
import { useEffect, useState } from "react";

type UsePostsListOptions = {
  categoryName?: string;
  tagName?: string;
  scrollTarget?: "top" | "set-point";
};

type PostsListApiResponse = {
  posts?: Post[];
  totalPages?: number;
};

export function usePostsList({
  categoryName,
  tagName,
  scrollTarget = "top",
}: UsePostsListOptions = {}) {
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  useEffect(() => {
    const isFiltered = categoryName !== undefined || tagName !== undefined;
    if (isFiltered && !categoryName && !tagName) {
      return;
    }

    let cancelled = false;

    const fetchPosts = async () => {
      try {
        setLoading(true);
        setError(null);

        const params = new URLSearchParams({ page: String(page) });
        if (categoryName) {
          params.set("category", categoryName);
        }
        if (tagName) {
          params.set("tag", tagName);
        }

        const response = await fetch(`/api/posts?${params.toString()}`, {
          headers: isFiltered ? { "Cache-Control": "no-cache" } : undefined,
        });

        if (!response.ok) {
          throw new Error(
            isFiltered ? "投稿取得失敗" : "データの取得に失敗しました"
          );
        }

        const data: PostsListApiResponse = await response.json();
        if (!cancelled) {
          setPosts(Array.isArray(data.posts) ? data.posts : []);
          setTotalPages(data.totalPages || 1);
        }
      } catch (err) {
        if (!cancelled) {
          if (isFiltered) {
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
  }, [categoryName, tagName, page, scrollTarget]);

  return {
    posts,
    loading,
    error,
    page,
    totalPages,
    setPage,
  };
}
