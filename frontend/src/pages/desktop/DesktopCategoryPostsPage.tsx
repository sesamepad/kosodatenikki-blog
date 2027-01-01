import banner from "@/assets/banner.png";
import Breadcrumbs from "@/components/common/Breadcrumbs";
import Pagination from "@/components/common/Pagination";
import SEO from "@/components/common/SEO";
import DesktopPostCard from "@/components/desktop/DesktopPostCard";
import { usePostsList } from "@/hooks/usePostsList";
import "@/styles/desktop/DesktopHomePage.css";
import { useParams } from "react-router-dom";

export default function DesktopCategoryPostsPage() {
  const { categoryName } = useParams<{ categoryName: string }>();
  const { posts, loading, error, page, totalPages, setPage } = usePostsList({
    categoryName,
    scrollTarget: "set-point",
  });

  return (
    <>
      <SEO
        title={`${categoryName}の記事一覧`}
        description={`${categoryName}の記事一覧、子育てや趣味や旅行に関する記事をブログにしています。`}
        url={""}
        image={banner}
      />

      <div id="set-point">
        <Breadcrumbs
          items={[
            { label: "ホーム", to: "/" },
            { label: categoryName ?? "" },
          ]}
        />
        <h2>カテゴリ: {categoryName} の記事一覧</h2>
        {loading && <p>記事を検索しています...</p>}
        {error && <p style={{ color: "var(--color-danger-text)" }}>{error}</p>}
        {!loading && !error && posts.length === 0 && (
          <p>記事が見つかりませんでした。</p>
        )}
        {!loading && !error && posts.length > 0 && (
          <div className="posts-container">
            {Array.isArray(posts) &&
              posts.map((post) => (
                <DesktopPostCard key={post.ID} post={post} />
              ))}
          </div>
        )}

        <Pagination
          currentPage={page}
          totalPages={totalPages}
          onPageChange={setPage}
        />
      </div>
    </>
  );
}
