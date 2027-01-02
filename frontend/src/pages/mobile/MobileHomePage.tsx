import banner from "@/assets/banner.png";
import Pagination from "@/components/common/Pagination";
import SEO from "@/components/common/SEO";
import MobileCategoriesSection from "@/components/mobile/MobileCategoriesSection";
import MobilePostCard from "@/components/mobile/MobilePostCard";
import MobileProfileSection from "@/components/mobile/MobileProfileSection";
import MobileTagsSection from "@/components/mobile/MobileTagsSection";
import { usePostsList } from "@/hooks/usePostsList";
import "@/styles/mobile/MobileHomePage.css";

export default function MobileHomePage() {
  const { posts, error, page, totalPages, setPage } = usePostsList({
    scrollTarget: "top",
  });

  return (
    <>
      <SEO
        title={"記事一覧"}
        description={
          "一児のママ・ちゃそママが綴る子育て日記ブログ。日々の子育てや暮らし、子連れ旅行レポなどを実体験ベースで発信しています。"
        }
        url={""}
        image={banner}
      />
      <div className="mobile-main-page">
        <h3>記事一覧</h3>
        {error && <p className="error">{error}</p>}
        {posts.length === 0 && !error && <p>読み込み中...</p>}
        {Array.isArray(posts) &&
          posts.map((post) => <MobilePostCard key={post.ID} post={post} />)}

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
