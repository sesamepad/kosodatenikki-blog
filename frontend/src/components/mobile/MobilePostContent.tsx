import facebook from "@/assets/facebook.svg";
import line from "@/assets/line.svg";
import x from "@/assets/x.svg";
import AdjacentPostNav from "@/components/common/AdjacentPostNav";
import Breadcrumbs from "@/components/common/Breadcrumbs";
import type { BreadcrumbEntry } from "@/components/common/Breadcrumbs";
import MarkdownRenderer from "@/components/common/MarkdownRenderer";
import RelationPosts from "@/components/common/RelationPosts";
import TableOfContents from "@/components/common/TableOfContents";
import MobileCategoriesSection from "@/components/mobile/MobileCategoriesSection";
import MobileProfileSection from "@/components/mobile/MobileProfileSection";
import MobileTagsSection from "@/components/mobile/MobileTagsSection";
import { API_BASE_URL } from "@/lib/apiClient";
import "@/styles/mobile/MobileMarkdownBody.css";
import "@/styles/mobile/MobilePostContent.css";
import type { AdjacentPosts } from "@/types/post";
import type * as React from "react";
import { useEffect } from "react";

type Props = {
  id: string | undefined;
  title: string;
  category: string;
  tags?: string[];
  updateDate: string;
  content: string;
  adjacentPosts?: AdjacentPosts;
  hasCoverImage?: boolean;
};

const MobilePostContent: React.FC<Props> = ({
  id,
  title,
  category,
  tags = [],
  updateDate,
  content,
  adjacentPosts,
  hasCoverImage,
}) => {
  const currentUrl = typeof window !== "undefined" ? window.location.href : "";

  const breadcrumbItems: BreadcrumbEntry[] = [
    { label: "ホーム", to: "/" },
    ...(category
      ? [{ label: category, to: `/category/${encodeURIComponent(category)}` }]
      : []),
    { label: title },
  ];

  useEffect(() => {
    const hashId =
      typeof window !== "undefined" && window.location.hash
        ? window.location.hash.slice(1)
        : "";
    if (hashId) {
      const hashTarget = document.getElementById(hashId);
      if (hashTarget) {
        hashTarget.scrollIntoView({ behavior: "smooth" });
        return;
      }
    }
    const targetElement = document.getElementById("set-point");
    if (targetElement) {
      targetElement.scrollIntoView({ behavior: "smooth" });
    }
  }, [id]);

  return (
    <>
      <div className="mobile-markdown-body">
        <Breadcrumbs items={breadcrumbItems} />
        <h1 id="set-point">{title}</h1>
        {hasCoverImage !== false && (
          <img
            src={`${API_BASE_URL}/images/${id}/cover.jpg`}
            alt="サムネイル画像"
            className="mobile-post-content-thumbnail"
            decoding="async"
          />
        )}

        <TableOfContents content={content} />

        <MarkdownRenderer content={content} postId={id} enableHeadingIds />

        <div className="post-footer">
          <div className="post-footer-inner">
            {/* メタ情報 */}
            <div className="post-meta">
              <span className="meta-item">
                <span role="img" aria-label="Folder icon">
                  📂
                </span>
                <a href={`/category/${category}`} className="meta-link">
                  {category}
                </a>
              </span>
              <span className="meta-item">
                <span role="img" aria-label="Clock icon">
                  🕒
                </span>
                {updateDate}
              </span>

              {tags && tags.length > 0 && (
                <div className="meta-item post-tags">
                  <span role="img" aria-label="Tag icon">
                    🏷️
                  </span>
                  {Array.isArray(tags) &&
                    tags.map((tag, index) => (
                      <a
                        key={index}
                        href={`/tags/${tag}`}
                        className="post-tag-link"
                      >
                        #{tag}
                      </a>
                    ))}
                </div>
              )}
            </div>

            {/* シェアボタン */}
            <div className="share-buttons">
              <span className="share-text">Share:</span>
              <a
                href={`https://x.com/intent/tweet?text=${encodeURIComponent(
                  title
                )}&url=${encodeURIComponent(currentUrl)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="share-button twitter"
                aria-label="Share on X"
              >
                {/* Xアイコン (SVGまたはアイコンコンポーネントをここに配置) */}
                <img src={x} alt="X" />
              </a>
              <a
                href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(
                  currentUrl
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="share-button facebook"
                aria-label="Share on Facebook"
              >
                {/* Facebookアイコン */}
                <img src={facebook} alt="Facebook" />
              </a>
              <a
                href={`https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(
                  currentUrl
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="share-button line"
                aria-label="Share on LINE"
              >
                {/* LINEアイコン */}
                <img src={line} alt="LINE" />
              </a>
            </div>
          </div>
        </div>
      </div>
      <AdjacentPostNav adjacentPosts={adjacentPosts} />
      <RelationPosts id={String(id)} />
      <MobileProfileSection />
      <MobileCategoriesSection />
      <MobileTagsSection />
    </>
  );
};

export default MobilePostContent;
