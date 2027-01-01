import banner from "@/assets/banner.png";
import {
  getCategoriesData,
  getTagsData,
  type CategoryCount,
  type TagCount,
} from "@/lib/staticData";
import "@/styles/mobile/MobileHeader.css";
import type React from "react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useSwipeable } from "react-swipeable";

export default function MobileHeader() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [keyword, setKeyword] = useState("");
  const [categories, setCategories] = useState<CategoryCount[]>([]);
  const [tags, setTags] = useState<TagCount[]>([]);
  const [showCategories, setShowCategories] = useState(true);
  const [showTags, setShowTags] = useState(true);
  const sidebarRef = useRef<HTMLDivElement>(null);
  const hamburgerRef = useRef<HTMLButtonElement>(null);
  const navigate = useNavigate();

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = keyword.replace(/\u3000/g, " ").trim();
    setSidebarOpen(false);
    if (!trimmed) {
      navigate("/search");
      return;
    }
    navigate(`/search?q=${encodeURIComponent(trimmed)}`);
  };

  const swipeHandlers = useSwipeable({
    onSwipedLeft: () => {
      if (sidebarOpen) setSidebarOpen(false);
    },
    onSwipedRight: (eventData) => {
      if (eventData.initial[0] < 40 && !sidebarOpen) {
        setSidebarOpen(true);
      }
    },
    preventScrollOnSwipe: true,
    trackTouch: true,
    trackMouse: false,
  });

  useEffect(() => {
    let cancelled = false;
    Promise.all([getCategoriesData(), getTagsData()])
      .then(([catsData, tagsData]) => {
        if (!cancelled) {
          setCategories(catsData);
          setTags(tagsData);
        }
      })
      .catch((error) => {
        console.error("カテゴリ/タグの取得に失敗", error);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!sidebarOpen) return;

    function handleClickOutside(event: MouseEvent) {
      if (
        sidebarRef.current &&
        !sidebarRef.current.contains(event.target as Node)
      ) {
        setSidebarOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [sidebarOpen]);

  return (
    <div {...swipeHandlers} className="mobile-header-wrapper">
      {sidebarOpen && (
        <div
          className="mobile-sidebar-overlay"
          onClick={() => setSidebarOpen(false)}
        >
          <div
            ref={sidebarRef}
            className={`mobile-sidebar ${sidebarOpen ? "open" : ""}`}
            onClick={(e) => e.stopPropagation()} // サイドバー内クリックは閉じない
            aria-hidden={!sidebarOpen}
          >
            <button
              className="close-button"
              onClick={() => {
                setSidebarOpen(false);
                hamburgerRef.current?.focus();
              }}
              aria-label="メニューを閉じる"
            >
              ✕
            </button>

            <ul className="menu-list">
              <li>
                <form
                  className="mobile-sidebar-search"
                  onSubmit={handleSearchSubmit}
                  role="search"
                  aria-label="記事キーワード検索"
                >
                  <input
                    type="search"
                    className="mobile-sidebar-search-input"
                    value={keyword}
                    onChange={(e) => setKeyword(e.target.value)}
                    placeholder="記事を検索..."
                    maxLength={100}
                    aria-label="検索キーワード"
                  />
                  <button type="submit" className="mobile-sidebar-search-btn">
                    検索
                  </button>
                </form>
              </li>

              <li>
                <a
                  href="/"
                  onClick={() => {
                    setSidebarOpen(false);
                    hamburgerRef.current?.focus();
                  }}
                >
                  トップページ
                </a>
              </li>

              <li>
                <button
                  className="accordion-btn"
                  onClick={() => setShowCategories((prev) => !prev)}
                  aria-expanded={showCategories}
                >
                  カテゴリ一覧
                </button>
                {showCategories && (
                  <ul className="submenu">
                    {Array.isArray(categories) &&
                      categories.map(({ id, name, count }) => (
                        <li key={id}>
                          <Link
                            to={`/category/${name}`}
                            onClick={() => {
                              setSidebarOpen(false);
                              hamburgerRef.current?.focus();
                            }}
                          >
                            <span>{name}</span>
                            <span className="item-count">{count}</span>
                          </Link>
                        </li>
                      ))}
                  </ul>
                )}
              </li>

              <li>
                <button
                  className="accordion-btn"
                  onClick={() => setShowTags((prev) => !prev)}
                  aria-expanded={showTags}
                >
                  タグ一覧
                </button>
                {showTags && (
                  <ul className="submenu">
                    {Array.isArray(tags) &&
                      tags.map(({ id, name, count }) => (
                        <li key={id}>
                          <Link
                            to={`/tags/${name}`}
                            onClick={() => {
                              setSidebarOpen(false);
                              hamburgerRef.current?.focus();
                            }}
                          >
                            <span>{name}</span>
                            <span className="item-count">{count}</span>
                          </Link>
                        </li>
                      ))}
                  </ul>
                )}
              </li>

              <li>
                <Link
                  to="/about"
                  onClick={() => {
                    setSidebarOpen(false);
                    hamburgerRef.current?.focus();
                  }}
                >
                  当ブログについて
                </Link>
              </li>

              <li>
                <Link
                  to="/contact"
                  onClick={() => {
                    setSidebarOpen(false);
                    hamburgerRef.current?.focus();
                  }}
                >
                  お問い合わせ
                </Link>
              </li>

              <li>
                <Link
                  to="/privacy"
                  onClick={() => {
                    setSidebarOpen(false);
                    hamburgerRef.current?.focus();
                  }}
                >
                  プライバシーポリシー
                </Link>
              </li>
            </ul>
          </div>
        </div>
      )}

      <header className="mobile-header">
        <button
          ref={hamburgerRef}
          className="hamburger-button"
          onClick={() => {
            setSidebarOpen(true);
            hamburgerRef.current?.focus();
          }}
          aria-label="メニュー開閉"
        >
          <span className="hamburger-line"></span>
          <span className="hamburger-line"></span>
          <span className="hamburger-line"></span>
        </button>

        <a href="/" className="mobile-header-brand">
          <img
            src={banner}
            alt="トップページバナー"
            className="mobile-header-banner"
          />
        </a>

        <Link
          to="/search"
          className="mobile-search-link"
          aria-label="記事を検索"
          title="記事を検索"
        >
          🔍
        </Link>
      </header>
    </div>
  );
}
