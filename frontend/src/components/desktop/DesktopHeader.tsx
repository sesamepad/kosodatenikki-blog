import banner from "@/assets/banner.png";
import cooking from "@/assets/cooking.png";
import diary from "@/assets/diary.png";
import hobby from "@/assets/hobby.png";
import other from "@/assets/other.png";
import travel from "@/assets/travel.png";
import "@/styles/desktop/DesktopHeader.css";
import type React from "react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";

export default function DesktopHeader() {
  const [keyword, setKeyword] = useState("");
  const navigate = useNavigate();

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
      <div className="content-categories">
        <Link to="/category/日記" className="category-card">
          <img src={diary} alt="日記" />
          <p>日記</p>
        </Link>
        <Link to="/category/旅行" className="category-card">
          <img src={travel} alt="旅行" />
          <p>旅行</p>
        </Link>
        <Link to="/category/料理" className="category-card">
          <img src={cooking} alt="料理" />
          <p>料理</p>
        </Link>
        <Link to="/category/趣味" className="category-card">
          <img src={hobby} alt="趣味" />
          <p>趣味</p>
        </Link>
        <Link to="/category/その他" className="category-card">
          <img src={other} alt="その他" />
          <p>その他</p>
        </Link>
      </div>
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
