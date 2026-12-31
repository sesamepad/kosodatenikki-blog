import SEO from "@/components/common/SEO";
import { useIsMobile } from "@/hooks/useIsMobile";
import { API_BASE_URL } from "@/lib/apiClient";
import type { AdjacentPosts } from "@/types/post";
import { getPageReferrer } from "@/utils/referrer";
import type React from "react";
import { lazy, Suspense, useEffect, useState } from "react";
import { useLocation, useParams } from "react-router-dom";

const DesktopPostContent = lazy(
  () => import("@/components/desktop/DesktopPostContent")
);
const MobilePostContent = lazy(
  () => import("@/components/mobile/MobilePostContent")
);

type PostData = {
  title: string;
  category: string;
  tags: string[];
  excerpt?: string;
  updateDate: string;
  content: string;
  adjacentPosts?: AdjacentPosts;
  hasCoverImage?: boolean;
  ogImageUrl?: string;
};

const PostPage: React.FC = () => {
  const { id } = useParams();
  const location = useLocation();
  const [data, setData] = useState<PostData | null>(null);
  const [error, setError] = useState(false);
  const isMobile = useIsMobile();
  const PostContent = isMobile ? MobilePostContent : DesktopPostContent;

  useEffect(() => {
    let cancelled = false;
    setError(false);

    const pageReferrer = getPageReferrer(location.pathname);
    fetch(`/api/post/${id}`, {
      headers: {
        "X-Page-Referrer": pageReferrer,
      },
    })
      .then((res) => {
        if (!res.ok) throw new Error("記事の取得に失敗しました");
        return res.json();
      })
      .then((fetched) => {
        if (!cancelled) {
          setData(fetched ?? null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [id, location.pathname]);

  if (error) {
    return <div>読み込みに失敗しました。</div>;
  }

  if (!data) {
    return <div>読み込み中...</div>;
  }

  const canonicalUrl = data.category
    ? `https://kosodatenikki.jp/post/${encodeURIComponent(data.category)}/${id}`
    : `https://kosodatenikki.jp/post/${id}`;

  return (
    <>
      <SEO
        title={data.title}
        description={data.excerpt || String(data.content).slice(0, 120)}
        url={canonicalUrl}
        image={data.ogImageUrl || `${API_BASE_URL}/images/${id}/cover.jpg`}
        type="article"
      />
      <div className="post-wrapper">
        <Suspense fallback={<div>読み込み中...</div>}>
          <PostContent
            id={id}
            title={data.title}
            category={data.category}
            tags={data.tags}
            updateDate={data.updateDate}
            content={data.content}
            adjacentPosts={data.adjacentPosts}
            hasCoverImage={data.hasCoverImage}
          />
        </Suspense>
      </div>
    </>
  );
};

export default PostPage;
