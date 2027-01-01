import { API_BASE_URL } from "@/lib/apiClient";
import type { CodeProps } from "@/types/react-markdown";
import { extractTocHeadings } from "@/utils/markdownToc";
import { lazy, Suspense, useMemo } from "react";
import type { Components } from "react-markdown";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

const CodeBlock = lazy(() => import("@/components/common/CodeBlock"));

type MarkdownRendererProps = {
  content: string;
  postId?: string | number | null;
  imageBaseUrl?: string;
  emptyFallback?: string;
  enableHeadingIds?: boolean;
};

export default function MarkdownRenderer({
  content,
  postId,
  imageBaseUrl,
  emptyFallback = "",
  enableHeadingIds = false,
}: MarkdownRendererProps) {
  const tocLineMap = useMemo(() => {
    if (!enableHeadingIds) return new Map<number, string>();
    const map = new Map<number, string>();
    for (const heading of extractTocHeadings(content)) {
      map.set(heading.line, heading.id);
    }
    return map;
  }, [content, enableHeadingIds]);

  const components: Components = {
    h2({ node, className, children, ...props }) {
      const line = node?.position?.start?.line;
      const headingId =
        enableHeadingIds && line ? tocLineMap.get(line) : undefined;
      const mergedClassName = headingId
        ? [className, "article-heading-anchor"].filter(Boolean).join(" ")
        : className;
      return (
        <h2 id={headingId} className={mergedClassName} {...props}>
          {children}
        </h2>
      );
    },
    h3({ node, className, children, ...props }) {
      const line = node?.position?.start?.line;
      const headingId =
        enableHeadingIds && line ? tocLineMap.get(line) : undefined;
      const mergedClassName = headingId
        ? [className, "article-heading-anchor"].filter(Boolean).join(" ")
        : className;
      return (
        <h3 id={headingId} className={mergedClassName} {...props}>
          {children}
        </h3>
      );
    },
    code({ inline, className, children, ...props }: CodeProps) {
      const match = /language-(\w+)/.exec(className || "");
      if (!inline && match) {
        const codeText = String(children).replace(/\n$/, "");
        return (
          <Suspense
            fallback={
              <pre className="code-block">
                <code>{codeText}</code>
              </pre>
            }
          >
            <CodeBlock language={match[1]} code={codeText} />
          </Suspense>
        );
      }
      return (
        <code className={className} {...props}>
          {children}
        </code>
      );
    },
    img({ src = "", alt }) {
      const isLocalImage = /^[^/]+\.(jpe?g|png|gif|webp|avif)$/i.test(src);
      let resolvedSrc = src;
      if (isLocalImage) {
        if (imageBaseUrl) {
          resolvedSrc = `${imageBaseUrl.replace(/\/+$/, "")}/${encodeURIComponent(src)}`;
        } else if (postId !== undefined && postId !== null) {
          resolvedSrc = `${API_BASE_URL}/images/${String(postId)}/${src}`;
        }
      }
      return (
        <img src={resolvedSrc} alt={alt} loading="lazy" decoding="async" />
      );
    },
  };

  return (
    <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
      {content || emptyFallback}
    </ReactMarkdown>
  );
}
