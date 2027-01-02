import banner from "@/assets/banner.png";
import diary from "@/assets/diary.png";
import hobby from "@/assets/hobby.png";
import other from "@/assets/other.png";
import travel from "@/assets/travel.png";
import { getCategoriesData, type CategoryCount } from "@/lib/staticData";
import "@/styles/desktop/DesktopHeader.css";
import type React from "react";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

const CATEGORY_ICON_MAP: Record<string, string> = {
  日記: diary,
  旅行: travel,
  趣味: hobby,
  その他: other,
};

export default function DesktopHeader() {
  const [keyword, setKeyword] = useState("");
  const [categories, setCategories] = useState<CategoryCount[]>([]);
  const navigate = useNavigate();

  useEffect(() => {
    let cancelled = false;
    getCategoriesData()
      .then((data) => {
        if (!cancelled && Array.isArray(data)) {
          setCategories(data.filter((cat) => cat.count > 0));
        }
      })
      .catch((error) => {
        console.error("カテゴリリストの取得に失敗", error);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = keyword.replace(/\u3000/g, " ").trim();
    if (!trimmed) {
      navigate("/search");
      return;
    }
    navigate(`/search?q=${encodeURIComponent(trimmed)}`);
  };

  return (
    <header className="header no-select">
      <a href="/">
        <img src={banner} alt="トップページバナー" className="header-banner" />
      </a>
      {categories.length > 0 && (
        <div className="content-categories">
          {categories.map(({ id, name }) => (
            <Link
              key={id}
              to={`/category/${encodeURIComponent(name)}`}
              className="category-card"
            >
              <img src={CATEGORY_ICON_MAP[name] ?? other} alt={name} />
              <p>{name}</p>
            </Link>
          ))}
        </div>
      )}
      <form
        className="desktop-header-search"
        onSubmit={handleSearchSubmit}
        role="search"
        aria-label="記事キーワード検索"
      >
        <input
          type="search"
          className="desktop-header-search-input"
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          placeholder="キーワードで記事を検索..."
          maxLength={100}
          aria-label="検索キーワード"
        />
        <button type="submit" className="desktop-header-search-btn">
          検索
        </button>
      </form>
    </header>
  );
}
