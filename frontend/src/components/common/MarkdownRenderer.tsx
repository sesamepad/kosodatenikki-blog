import { API_BASE_URL } from "@/lib/apiClient";
import type { CodeProps } from "@/types/react-markdown";
import { lazy, Suspense } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

const CodeBlock = lazy(() => import("@/components/common/CodeBlock"));

type MarkdownRendererProps = {
  content: string;
  postId?: string | number | null;
  emptyFallback?: string;
};

export default function MarkdownRenderer({
  content,
  postId,
  emptyFallback = "",
}: MarkdownRendererProps) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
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
          const isLocalImage = /^[^/]+\.(jpe?g|png|gif|webp)$/i.test(src);
          const resolvedSrc =
            isLocalImage && postId !== undefined && postId !== null
              ? `${API_BASE_URL}/images/${String(postId)}/${src}`
              : src;
          return (
            <img
              src={resolvedSrc}
              alt={alt}
              loading="lazy"
              decoding="async"
            />
          );
        },
      }}
    >
      {content || emptyFallback}
    </ReactMarkdown>
  );
}
