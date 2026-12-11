import { API_BASE_URL } from "@/lib/apiClient";
import type { CodeProps } from "@/types/react-markdown";
import ReactMarkdown from "react-markdown";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import oneDark from "react-syntax-highlighter/dist/esm/styles/prism/one-dark";
import remarkGfm from "remark-gfm";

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
          return !inline && match ? (
            <SyntaxHighlighter
              style={oneDark}
              className="code-block"
              language={match[1]}
              PreTag="div"
              {...props}
            >
              {String(children).replace(/\n$/, "")}
            </SyntaxHighlighter>
          ) : (
            <code className={className} {...props}>
              {children}
            </code>
          );
        },
        img({ src = "", alt }) {
          const isLocalImage = /^[^/]+\.(jpe?g|png)$/i.test(src);
          const resolvedSrc =
            isLocalImage && postId !== undefined && postId !== null
              ? `${API_BASE_URL}/images/${String(postId)}/${src}`
              : src;
          return <img src={resolvedSrc} alt={alt} />;
        },
      }}
    >
      {content || emptyFallback}
    </ReactMarkdown>
  );
}
