import banner from "@/assets/banner.png";
import Pagination from "@/components/common/Pagination";
import SEO from "@/components/common/SEO";
import MobileCategoriesSection from "@/components/mobile/MobileCategoriesSection";
import MobilePostCard from "@/components/mobile/MobilePostCard";
import MobileProfileSection from "@/components/mobile/MobileProfileSection";
import MobileTagsSection from "@/components/mobile/MobileTagsSection";
import { usePostsList } from "@/hooks/usePostsList";
import { getCategoriesData, type CategoryCount } from "@/lib/staticData";
import "@/styles/common/SearchPage.css";
import "@/styles/mobile/MobileHomePage.css";
import type React from "react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

const FALLBACK_CATEGORIES = ["日記", "旅行", "趣味", "その他"];

export default function MobileSearchPostsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const query = searchParams.get("q") ?? "";
  const trimmedQuery = query.replace(/\u3000/g, " ").trim();

  const [inputValue, setInputValue] = useState(query);
  const [categories, setCategories] = useState<CategoryCount[]>([]);

  useEffect(() => {
    setInputValue(query);
  }, [query]);

  useEffect(() => {
    let cancelled = false;
    getCategoriesData()
      .then((data) => {
        if (!cancelled && Array.isArray(data)) {
          setCategories(data.filter((cat) => cat.count > 0));
        }
      })
      .catch(() => {
        // フォールバックカテゴリを使用
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const { posts, loading, error, page, totalPages, totalCount, setPage } =
    usePostsList({
      searchQuery: query,
      scrollTarget: "set-point",
    });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const next = inputValue.replace(/\u3000/g, " ").trim();
    if (!next) {
      setSearchParams({});
      return;
    }
    setSearchParams({ q: next });
  };

  const pageTitle = trimmedQuery ? `「${trimmedQuery}」の検索結果` : "記事検索";
  const categoryItems =
    categories.length > 0
      ? categories
      : FALLBACK_CATEGORIES.map((name, idx) => ({
          id: idx + 1,
          name,
          count: 0,
        }));

  return (
    <>
      <SEO
        title={pageTitle}
        description={
          trimmedQuery
            ? `「${trimmedQuery}」を含む記事の検索結果一覧です。`
            : "ちゃそママ子育て日記の記事をキーワードで検索できます。"
        }
        url="https://kosodatenikki.jp/search"
        image={banner}
        noindex
      />

      <div className="mobile-main-page" id="set-point">
        <h3>{pageTitle}</h3>

        <form
          className="search-page-form"
          onSubmit={handleSubmit}
          role="search"
          aria-label="記事キーワード検索"
        >
          <input
            type="search"
            className="search-page-input"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            placeholder="キーワードを入力..."
            maxLength={100}
            aria-label="検索キーワード"
          />
          <button type="submit" className="search-page-submit">
            検索
          </button>
        </form>

        {!trimmedQuery && (
          <div className="search-empty-box">
            <p>
              探したいキーワードを入力して検索してください。カテゴリから記事を探すこともできます。
            </p>
            <div className="search-category-links">
              {categoryItems.map((cat) => (
                <Link
                  key={cat.name}
                  to={`/category/${cat.name}`}
                  className="search-category-chip"
                >
                  <span>{cat.name}</span>
                  {cat.count > 0 && (
                    <span className="search-category-count">({cat.count})</span>
                  )}
                </Link>
              ))}
            </div>
          </div>
        )}

        {trimmedQuery && loading && <p>記事を検索しています...</p>}
        {trimmedQuery && error && <p className="error">{error}</p>}

        {trimmedQuery && !loading && !error && posts.length === 0 && (
          <div className="search-empty-box">
            <p>
              「<strong>{trimmedQuery}</strong>
              」に一致する記事は見つかりませんでした。キーワードを変えて再検索するか、以下のカテゴリからお探しください。
            </p>
            <div className="search-category-links">
              {categoryItems.map((cat) => (
                <Link
                  key={cat.name}
                  to={`/category/${cat.name}`}
                  className="search-category-chip"
                >
                  <span>{cat.name}</span>
                  {cat.count > 0 && (
                    <span className="search-category-count">({cat.count})</span>
                  )}
                </Link>
              ))}
            </div>
          </div>
        )}

        {trimmedQuery && !loading && !error && posts.length > 0 && (
          <>
            <p className="search-result-meta">
              {typeof totalCount === "number"
                ? `${totalCount.toLocaleString()} 件の記事が見つかりました（新着順）`
                : `${posts.length} 件の記事が見つかりました`}
            </p>
            <div>
              {posts.map((post) => (
                <MobilePostCard key={post.ID} post={post} />
              ))}
            </div>
            {totalPages > 1 && (
              <Pagination
                currentPage={page}
                totalPages={totalPages}
                onPageChange={setPage}
              />
            )}
          </>
        )}

        <MobileProfileSection />
        <MobileCategoriesSection />
        <MobileTagsSection />
      </div>
    </>
  );
}
