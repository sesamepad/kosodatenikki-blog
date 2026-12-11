import { API_BASE_URL } from "@/lib/apiClient";
import {
  getPopularPostsData,
  type PopularPostsData,
} from "@/lib/staticData";
import "@/styles/desktop/SidebarUnified.css";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

const PERIODS = ["daily", "weekly", "monthly"] as const;
type Period = (typeof PERIODS)[number];

export default function PopularPostsSection() {
  const [allPopularPosts, setAllPopularPosts] = useState<PopularPostsData>({
    daily: [],
    weekly: [],
    monthly: [],
  });
  const [period, setPeriod] = useState<Period>("daily");

  useEffect(() => {
    let cancelled = false;
    getPopularPostsData()
      .then((data) => {
        if (!cancelled) {
          setAllPopularPosts(data);
        }
      })
      .catch((error) => {
        console.error("人気記事の取得に失敗", error);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const popularPosts = allPopularPosts[period] || [];

  return (
    <div className="popular-posts sidebar-section">
      <h3>人気記事</h3>
      <div className="tab-buttons">
        {PERIODS.map((p) => (
          <button
            key={p}
            role="tab"
            aria-selected={period === p}
            aria-controls={`tabpanel-${p}`}
            className={`tab-button ${period === p ? "active" : ""}`}
            onClick={() => setPeriod(p)}
          >
            {p === "daily" ? "今日" : p === "weekly" ? "今週" : "今月"}
          </button>
        ))}
      </div>
      <ul className="popular-posts-list">
        {Array.isArray(popularPosts) &&
          popularPosts.map((post) => (
            <li key={post.id}>
              <Link
                to={`/post/${post.category_name}/${post.id}`}
                className="popular-post-link"
              >
                <span className="rank">{post.rank}.</span>
                <img
                  src={`${API_BASE_URL}/images/${post.id}/cover.jpg`}
                  alt={post.title}
                  className="popular-post-cover"
                  loading="lazy"
                  decoding="async"
                />
                <span className="popular-post-title">{post.title}</span>
              </Link>
            </li>
          ))}
      </ul>
    </div>
  );
}
