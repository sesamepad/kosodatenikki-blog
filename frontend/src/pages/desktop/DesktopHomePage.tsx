import banner from "@/assets/banner.png";
import Pagination from "@/components/common/Pagination";
import SEO from "@/components/common/SEO";
import DesktopPostCard from "@/components/desktop/DesktopPostCard";
import { usePostsList } from "@/hooks/usePostsList";
import "@/styles/desktop/DesktopHomePage.css";

export default function DesktopHomePage() {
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

      <div>
        <h2>記事一覧</h2>
        {error && <p className="error">{error}</p>}
        {posts.length === 0 && !error && <p>読み込み中...</p>}
        {Array.isArray(posts) &&
          posts.map((post) => <DesktopPostCard key={post.ID} post={post} />)}

        <Pagination
          currentPage={page}
          totalPages={totalPages}
          onPageChange={setPage}
        />
      </div>
    </>
  );
}
