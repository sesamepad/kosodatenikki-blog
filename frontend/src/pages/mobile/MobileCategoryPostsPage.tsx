import banner from "@/assets/banner.png";
import Breadcrumbs from "@/components/common/Breadcrumbs";
import Pagination from "@/components/common/Pagination";
import SEO from "@/components/common/SEO";
import MobileCategoriesSection from "@/components/mobile/MobileCategoriesSection";
import MobilePostCard from "@/components/mobile/MobilePostCard";
import MobileProfileSection from "@/components/mobile/MobileProfileSection";
import MobileTagsSection from "@/components/mobile/MobileTagsSection";
import { usePostsList } from "@/hooks/usePostsList";
import "@/styles/mobile/MobileHomePage.css";
import { useParams } from "react-router-dom";

export default function MobileCategoryPostsPage() {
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
      <div className="mobile-main-page" id="set-point">
        <Breadcrumbs
          items={[
            { label: "ホーム", to: "/" },
            { label: categoryName ?? "" },
          ]}
        />
        <h3>カテゴリ: {categoryName} の記事一覧</h3>
        {loading && <p>記事を検索しています...</p>}
        {error && <p style={{ color: "var(--color-danger-text)" }}>{error}</p>}
        {!loading && !error && posts.length === 0 && (
          <p>記事が見つかりませんでした。</p>
        )}
        {!loading && !error && posts.length > 0 && (
          <div>
            {Array.isArray(posts) &&
              posts.map((post) => <MobilePostCard key={post.ID} post={post} />)}
          </div>
        )}

        <Pagination
          currentPage={page}
          totalPages={totalPages}
          onPageChange={setPage}
        />

        <MobileProfileSection />
        <MobileCategoriesSection />
        <MobileTagsSection />
      </div>
    </>
  );
}
