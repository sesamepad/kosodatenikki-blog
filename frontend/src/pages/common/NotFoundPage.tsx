import SEO from "@/components/common/SEO";
import { Link } from "react-router-dom";

export default function NotFoundPage() {
  return (
    <>
      <SEO
        title="ページが見つかりません"
        description="お探しのページは見つかりませんでした。"
        noindex
      />
      <div
        style={{
          padding: "var(--space-8) var(--space-4)",
          textAlign: "center",
          color: "var(--color-text)",
        }}
      >
        <h1>ページが見つかりません</h1>
        <p style={{ margin: "var(--space-4) 0", color: "var(--color-text-muted)" }}>
          お探しのページは移動または削除された可能性があります。
        </p>
        <p>
          <Link
            to="/"
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              minHeight: "var(--tap-target-min)",
              padding: "0 var(--space-4)",
            }}
          >
            トップページへ戻る
          </Link>
        </p>
      </div>
    </>
  );
}
