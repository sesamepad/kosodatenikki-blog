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
      <div style={{ padding: "2rem 1rem", textAlign: "center" }}>
        <h1>ページが見つかりません</h1>
        <p style={{ margin: "1rem 0" }}>
          お探しのページは移動または削除された可能性があります。
        </p>
        <p>
          <Link to="/">トップページへ戻る</Link>
        </p>
      </div>
    </>
  );
}
