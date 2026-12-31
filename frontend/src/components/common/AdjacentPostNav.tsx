import "@/styles/common/AdjacentPostNav.css";
import type { AdjacentPosts } from "@/types/post";
import { Link } from "react-router-dom";

type Props = {
  adjacentPosts?: AdjacentPosts;
};

function buildPostUrl(id: number, category: string): string {
  return category ? `/post/${category}/${id}` : `/post/${id}`;
}

export default function AdjacentPostNav({ adjacentPosts }: Props) {
  const prev = adjacentPosts?.prev ?? null;
  const next = adjacentPosts?.next ?? null;

  if (!prev && !next) {
    return null;
  }

  return (
    <nav className="adjacent-post-nav" aria-label="前後の記事">
      <div
        className={`adjacent-post-grid ${
          !prev || !next ? "single-side" : ""
        }`}
      >
        {prev && (
          <Link
            to={buildPostUrl(prev.id, prev.category)}
            className="adjacent-post-card adjacent-prev"
          >
            <span className="adjacent-post-label">← 古い記事</span>
            <span className="adjacent-post-title">{prev.title}</span>
            <span className="adjacent-post-meta">
              {prev.category ? `${prev.category} ・ ` : ""}
              {prev.createDate}
            </span>
          </Link>
        )}

        {next && (
          <Link
            to={buildPostUrl(next.id, next.category)}
            className="adjacent-post-card adjacent-next"
          >
            <span className="adjacent-post-label">新しい記事 →</span>
            <span className="adjacent-post-title">{next.title}</span>
            <span className="adjacent-post-meta">
              {next.category ? `${next.category} ・ ` : ""}
              {next.createDate}
            </span>
          </Link>
        )}
      </div>
    </nav>
  );
}
