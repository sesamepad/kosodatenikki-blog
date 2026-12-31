import "@/styles/common/TableOfContents.css";
import { extractTocHeadings } from "@/utils/markdownToc";
import type * as React from "react";
import { useMemo, useState } from "react";

type TableOfContentsProps = {
  content: string;
};

export default function TableOfContents({ content }: TableOfContentsProps) {
  const headings = useMemo(() => extractTocHeadings(content), [content]);
  const [isOpen, setIsOpen] = useState(true);

  if (headings.length < 2) {
    return null;
  }

  const handleClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    targetId: string
  ) => {
    const targetEl = document.getElementById(targetId);
    if (!targetEl) return;
    e.preventDefault();
    targetEl.scrollIntoView({ behavior: "smooth", block: "start" });
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", `#${targetId}`);
    }
  };

  return (
    <nav className="article-toc" aria-label="目次">
      <div className="article-toc-header">
        <span className="article-toc-title">目次</span>
        <button
          type="button"
          className="article-toc-toggle"
          aria-expanded={isOpen}
          onClick={() => setIsOpen((prev) => !prev)}
        >
          {isOpen ? "閉じる" : "開く"}
        </button>
      </div>
      {isOpen && (
        <ol className="article-toc-list">
          {headings.map((heading) => (
            <li
              key={heading.id}
              className={`article-toc-item article-toc-level-${heading.level}`}
            >
              <a
                href={`#${heading.id}`}
                className="article-toc-link"
                onClick={(e) => handleClick(e, heading.id)}
              >
                {heading.text}
              </a>
            </li>
          ))}
        </ol>
      )}
    </nav>
  );
}
