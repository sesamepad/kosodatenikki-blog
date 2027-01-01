import MarkdownRenderer from "@/components/common/MarkdownRenderer";
import SEO from "@/components/common/SEO";
import TableOfContents from "@/components/common/TableOfContents";
import { useIsMobile } from "@/hooks/useIsMobile";
import "@/styles/common/MarkdownBody.css";
import "@/styles/common/PreviewPostPage.css";
import "@/styles/desktop/DesktopPostContent.css";
import "@/styles/mobile/MobileMarkdownBody.css";
import "@/styles/mobile/MobilePostContent.css";
import { formatJstDisplay } from "@/utils/jstDateTime";
import type React from "react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

type PreviewPostData = {
  title: string;
  category: string;
  tags: string[];
  excerpt: string;
  updateDate: string;
  content: string;
  hasCoverImage: boolean;
  expiresAt: string;
};

const PreviewPostPage: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const isMobile = useIsMobile();
  const [data, setData] = useState<PreviewPostData | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "not_found">(
    "loading"
  );

  useEffect(() => {
    if (!token) {
      setStatus("not_found");
      return;
    }

    let cancelled = false;
    setStatus("loading");

    fetch(`/api/preview/${encodeURIComponent(token)}`, {
      cache: "no-store",
    })
      .then((res) => {
        if (!res.ok) {
          throw new Error("preview_not_found");
        }
        return res.json();
      })
      .then((fetched: PreviewPostData) => {
        if (!cancelled) {
          setData(fetched);
          setStatus("ready");
        }
      })
      .catch(() => {
        if (!cancelled) {
          setData(null);
          setStatus("not_found");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  if (status === "loading") {
    return (
      <>
        <SEO
          title="プレビュー読み込み中"
          description="公開前の下書きプレビューページです。"
          robots="noindex, nofollow"
          omitCanonical
        />
        <div className="preview-status-card">読み込み中...</div>
      </>
    );
  }

  if (status === "not_found" || !data || !token) {
    return (
      <>
        <SEO
          title="プレビューページが見つかりません"
          description="このプレビューリンクは無効か、有効期限が切れています。"
          robots="noindex, nofollow"
          omitCanonical
        />
        <div className="preview-status-card preview-not-found">
          <h1>プレビューページが見つかりません</h1>
          <p>
            このプレビューリンクは無効か、有効期限が切れています（公開済みまたは失効済みのリンクも含みます）。
          </p>
          <p>
            <Link to="/" className="preview-home-link">
              トップページへ戻る
            </Link>
          </p>
        </div>
      </>
    );
  }

  const imageBaseUrl = `/api/preview/${encodeURIComponent(token)}/images`;

  return (
    <>
      <SEO
        title={`【プレビュー】${data.title}`}
        description="公開前の下書きプレビューページです。"
        robots="noindex, nofollow"
        omitCanonical
        type="article"
      />
      <div className="post-wrapper preview-page-wrapper">
        <div className="preview-banner" role="note">
          <div className="preview-banner-title">
            🔒 下書きプレビュー（公開前の確認用ページです）
          </div>
          <div className="preview-banner-meta">
            有効期限: {formatJstDisplay(data.expiresAt)} ／ 検索エンジン非公開
          </div>
        </div>

        <div
          className={isMobile ? "mobile-markdown-body" : "markdown-body"}
        >
          <h1 id="set-point">{data.title}</h1>
          {data.hasCoverImage && (
            <img
              src={`${imageBaseUrl}/cover.jpg`}
              alt="サムネイル画像"
              className={
                isMobile
                  ? "mobile-post-content-thumbnail"
                  : "desktop-post-content-thumbnail"
              }
              decoding="async"
            />
          )}

          <TableOfContents content={data.content} />

          <MarkdownRenderer
            content={data.content}
            imageBaseUrl={imageBaseUrl}
            enableHeadingIds
          />

          <div className="post-footer">
            <div className="post-footer-inner">
              <div className="post-meta">
                {data.category && (
                  <span className="meta-item">
                    <span role="img" aria-label="Folder icon">
                      📂
                    </span>
                    <span>{data.category}</span>
                  </span>
                )}
                {data.updateDate && (
                  <span className="meta-item">
                    <span role="img" aria-label="Clock icon">
                      🕒
                    </span>
                    {data.updateDate}
                  </span>
                )}
                {data.tags.length > 0 && (
                  <div className="meta-item post-tags">
                    <span role="img" aria-label="Tag icon">
                      🏷️
                    </span>
                    {data.tags.map((tag, index) => (
                      <span key={index} className="post-tag-link">
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

export default PreviewPostPage;
