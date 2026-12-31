import banner from "@/assets/banner.png";
import Breadcrumbs from "@/components/common/Breadcrumbs";
import SEO from "@/components/common/SEO";
import "@/styles/common/PrivacyPage.css";
import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";

export default function PrivacyPage() {
  const location = useLocation();

  useEffect(() => {
    if (location.hash) {
      const id = location.hash.slice(1);
      const el = document.getElementById(id);
      if (el) {
        el.scrollIntoView({ behavior: "smooth" });
      }
    }
  }, [location]);

  return (
    <>
      <SEO
        title={"プライバシーポリシー"}
        description={
          "ちゃそママ子育て日記のプライバシーポリシー。個人情報の取り扱い、Googleアドセンスの広告配信とCookieの利用、免責事項について記載しています。"
        }
        url={"https://kosodatenikki.jp/privacy"}
        image={banner}
      />
      <div className="privacy-container" id="set-point">
        <Breadcrumbs
          items={[
            { label: "ホーム", to: "/" },
            { label: "プライバシーポリシー" },
          ]}
        />
        <h1>プライバシーポリシー</h1>

        <p>
          当ブログ「ちゃそママ子育て日記」（以下、「当ブログ」といいます）では、以下の方針に基づき、個人情報の保護および適切な取り扱いに細心の注意を払っています。
        </p>

        <h2>1. 個人情報の取得と利用目的について</h2>
        <p>
          当ブログでは、お問い合わせフォームを通じて、お名前・メールアドレス等の個人情報をご提供いただく場合があります。
          これらの情報は、お問い合わせへの回答や必要なご連絡のために使用するものであり、それ以外の目的では使用いたしません。
        </p>

        <h2>2. 個人情報の管理・第三者提供について</h2>
        <p>
          取得した個人情報は適切に管理し、外部への漏洩、改ざん、紛失等を防止するために合理的な安全対策を講じます。
          ご本人の同意がある場合、または法令に基づく場合を除き、第三者に個人情報を提供することはありません。
        </p>

        <h2>3. 広告の配信について（Google アドセンス）</h2>
        <p>
          当ブログでは、第三者配信の広告サービス「Google アドセンス（Google
          AdSense）」を利用しています。
          Google を含む第三者配信事業者は、ユーザーの興味に応じたパーソナライズ広告を配信するため、当ブログや他サイトへの過去のアクセス情報に基づく
          Cookie を使用することがあります。
        </p>
        <p>
          ユーザーは{" "}
          <a
            href="https://adssettings.google.com/"
            target="_blank"
            rel="noopener noreferrer"
          >
            Google の広告設定
          </a>{" "}
          からパーソナライズ広告を無効にすることができます。また、
          <a
            href="https://www.aboutads.info/choices/"
            target="_blank"
            rel="noopener noreferrer"
          >
            www.aboutads.info
          </a>{" "}
          にアクセスすることで、パーソナライズ広告に使われる第三者配信事業者の
          Cookie を無効にすることも可能です。
        </p>
        <p>
          Google による広告でのデータ利用の詳細については、{" "}
          <a
            href="https://policies.google.com/technologies/ads?hl=ja"
            target="_blank"
            rel="noopener noreferrer"
          >
            Google ポリシーと規約（広告）
          </a>{" "}
          をご確認ください。
        </p>

        <h2>4. Cookie の使用について</h2>
        <p>
          当ブログでは、広告配信、サイトの利用状況把握、利便性向上のために
          Cookie を使用する場合があります。Cookie
          はお使いのブラウザ設定または同意バナーから管理・無効化することができます。
        </p>

        <h2>5. アクセス解析について</h2>
        <p>
          当ブログでは、サイトの利用状況の把握や記事品質の向上のためにアクセス解析を行っています。
          収集される情報は統計的に処理・匿名化されており、個人を特定するものではありません。
        </p>

        <h2>6. 免責事項・著作権について</h2>
        <p>
          当ブログからリンクやバナーなどによって他のサイトに移動された場合、移動先サイトで提供される情報・サービス等について一切の責任を負いません。
          また、当ブログのコンテンツ・情報について、できる限り正確な情報を掲載するよう努めておりますが、正確性や安全性を保証するものではありません。当ブログに掲載された内容によって生じた損害等の一切の責任を負いかねますのでご了承ください。
        </p>
        <p>
          当ブログに掲載している文章・画像等の著作物の無断転載を禁止します。
        </p>

        <h2>7. 運営者情報・お問い合わせ</h2>
        <p>
          当ブログの運営者については{" "}
          <Link to="/about#set-point">当ブログについて</Link>{" "}
          をご覧ください。個人情報の取り扱いや本ポリシーに関するお問い合わせは、{" "}
          <Link to="/contact#set-point">お問い合わせページ</Link>{" "}
          よりご連絡ください。
        </p>

        <h2>8. プライバシーポリシーの変更について</h2>
        <p>
          本ポリシーは法令の変更や運営方針の見直し等に応じて、事前の予告なく改定されることがあります。
          最新の内容は常に本ページにて開示いたします。
        </p>

        <p>
          制定日：2025年7月16日
          <br />
          改定日：2026年12月16日
        </p>
      </div>
    </>
  );
}
