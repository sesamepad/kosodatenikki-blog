import express from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { readFile } from "fs/promises";
import path from "path";
import { fetchAll, fetchOne } from "../db";
import { ensurePostExcerptColumn } from "../db/migrations";
import { isErrnoException } from "../utils/errors";
import { resolvePostOgImageUrl } from "../utils/ogpImage";
import { resolveValidPreviewPost } from "../utils/previewTokens";
import {
  buildBreadcrumbListJsonLd,
  type BreadcrumbItem,
  escapeHtml,
  extractMarkdownToc,
  getFrontendIndexHtml,
  getPostsBaseDir,
  getSiteUrl,
  injectSeoAndBody,
  markdownToHtml,
  renderSsrBreadcrumbsHtml,
  renderSsrTocHtml,
  wrapSsrPageShell,
} from "../utils/ssrHtml";

const router = express.Router();

const SITE_NAME = "ちゃそママ子育て日記";
const SITE_DESCRIPTION =
  "一児のママ・ちゃそママが綴る子育て日記ブログ。日々の子育てや暮らし、子連れ旅行レポなどを実体験ベースで発信しています。";

async function fetchActiveCategoryNames(): Promise<string[]> {
  try {
    const rows = await fetchAll<{ NAME: string }>(`
      SELECT DISTINCT c.NAME
      FROM CATEGORIES c
      JOIN POSTS p
        ON p.CATEGORY_ID = c.ID
      WHERE p.STATUS = 'released'
      ORDER BY c.ID ASC
    `);
    return rows.map((row) => row.NAME);
  } catch {
    return [];
  }
}

type SsrPostListRow = {
  ID: number;
  TITLE: string;
  CATEGORY_NAME: string | null;
  EXCERPT: string;
  CREATE_DATE: string;
};

type SsrPostDetailRow = {
  ID: number;
  TITLE: string;
  CATEGORY_NAME: string | null;
  TAGS_NAME: string | null;
  EXCERPT: string;
  CREATE_DATE_ISO: string;
  UPDATE_DATE_ISO: string;
  UPDATE_DATE_DISP: string;
  UPDATE_DATE_RAW: string | null;
};

function buildPostCanonicalPath(id: number, categoryName: string | null): string {
  return categoryName
    ? `/post/${encodeURIComponent(categoryName)}/${id}`
    : `/post/${id}`;
}

function renderPostListSection(
  heading: string,
  posts: SsrPostListRow[]
): string {
  const itemsHtml =
    posts.length === 0
      ? "<p>該当する記事はありません。</p>"
      : posts
          .map((post) => {
            const href = buildPostCanonicalPath(post.ID, post.CATEGORY_NAME);
            const categoryText = post.CATEGORY_NAME
              ? `<span>${escapeHtml(post.CATEGORY_NAME)}</span> / `
              : "";
            return `
    <article style="border-bottom:1px solid #eee;padding:12px 0;">
      <h2 style="margin:0 0 6px;font-size:1.1rem;"><a href="${escapeHtml(href)}">${escapeHtml(post.TITLE)}</a></h2>
      <p style="margin:0 0 6px;font-size:0.85rem;color:#666;">${categoryText}<time datetime="${escapeHtml(post.CREATE_DATE)}">${escapeHtml(post.CREATE_DATE)}</time></p>
      <p style="margin:0;">${escapeHtml(post.EXCERPT)}</p>
    </article>`;
          })
          .join("\n");

  return `
  <section>
    <h1>${escapeHtml(heading)}</h1>
    ${itemsHtml}
  </section>`;
}

async function sendSsrResponse(
  res: express.Response,
  statusCode: number,
  options: Parameters<typeof injectSeoAndBody>[1]
): Promise<void> {
  const templateHtml = await getFrontendIndexHtml();
  const html = injectSeoAndBody(templateHtml, options);
  res.set("Content-Type", "text/html; charset=utf-8");
  res.set("Cache-Control", statusCode === 200 ? "public, max-age=60" : "no-store");
  if (options.robots) {
    res.set("X-Robots-Tag", options.robots);
  }
  res.status(statusCode).send(html);
}

// トップページ
router.get("/", async (_req, res) => {
  try {
    await ensurePostExcerptColumn();
    const siteUrl = getSiteUrl();
    const [posts, navCategories] = await Promise.all([
      fetchAll<SsrPostListRow>(`
      SELECT
        p.ID,
        p.TITLE,
        c.NAME AS CATEGORY_NAME,
        COALESCE(NULLIF(TRIM(p.EXCERPT), ''), p.MAIN_TEXT) AS EXCERPT,
        STRFTIME('%Y-%m-%d', p.CREATE_DATE) AS CREATE_DATE
      FROM
        POSTS p
      LEFT JOIN CATEGORIES c
        ON p.CATEGORY_ID = c.ID
      WHERE
        p.STATUS = 'released'
      ORDER BY
        p.CREATE_DATE DESC, p.ID DESC
      LIMIT 20
    `),
      fetchActiveCategoryNames(),
    ]);

    const bodyHtml = wrapSsrPageShell(
      `
      <section style="margin-bottom:20px;">
        <p>${escapeHtml(SITE_DESCRIPTION)}</p>
      </section>
      ${renderPostListSection("最新記事一覧", posts)}
    `,
      navCategories
    );

    await sendSsrResponse(res, 200, {
      title: SITE_NAME,
      isTopPage: true,
      description: SITE_DESCRIPTION,
      canonicalUrl: `${siteUrl}/`,
      ogType: "website",
      jsonLd: {
        "@context": "https://schema.org",
        "@type": "Blog",
        name: SITE_NAME,
        description: SITE_DESCRIPTION,
        url: `${siteUrl}/`,
        inLanguage: "ja",
      },
      bodyHtml,
    });
  } catch (error) {
    console.error("SSR トップページ描画エラー:", error);
    res.status(503).type("text/plain").send("Service Unavailable");
  }
});

// 記事詳細ページ（/post/:id および /post/:category_name/:id）
async function handlePostPage(
  req: express.Request,
  res: express.Response
): Promise<void> {
  const rawId = String(req.params.id ?? "").trim();
  const postId = Number(rawId);
  const siteUrl = getSiteUrl();

  try {
    await ensurePostExcerptColumn();
    const navCategories = await fetchActiveCategoryNames();

    if (!Number.isInteger(postId) || postId <= 0) {
      await sendSsrResponse(res, 404, {
        title: "ページが見つかりません",
        description: "お探しの記事は見つかりませんでした。",
        canonicalUrl: `${siteUrl}${req.originalUrl.split("?")[0]}`,
        robots: "noindex, follow",
        bodyHtml: wrapSsrPageShell(
          "<h1>ページが見つかりません</h1><p>お探しの記事は削除されたか、URLが変更された可能性があります。</p><p><a href=\"/\">トップページへ戻る</a></p>",
          navCategories
        ),
      });
      return;
    }

    const post = await fetchOne<SsrPostDetailRow>(
      `
      SELECT
        p.ID,
        p.TITLE,
        c.NAME AS CATEGORY_NAME,
        (
          SELECT GROUP_CONCAT(t.NAME, ',')
          FROM POST_TAGS pt
          JOIN TAGS t ON pt.TAG_ID = t.ID
          WHERE pt.POST_ID = p.ID
        ) AS TAGS_NAME,
        COALESCE(NULLIF(TRIM(p.EXCERPT), ''), p.MAIN_TEXT) AS EXCERPT,
        STRFTIME('%Y-%m-%d', p.CREATE_DATE) AS CREATE_DATE_ISO,
        STRFTIME('%Y-%m-%d', COALESCE(p.UPDATE_DATE, p.CREATE_DATE)) AS UPDATE_DATE_ISO,
        STRFTIME('%Y/%m/%d', COALESCE(p.UPDATE_DATE, p.CREATE_DATE)) AS UPDATE_DATE_DISP,
        COALESCE(p.UPDATE_DATE, p.CREATE_DATE) AS UPDATE_DATE_RAW
      FROM
        POSTS p
      LEFT JOIN CATEGORIES c
        ON p.CATEGORY_ID = c.ID
      WHERE
        p.ID = ? AND p.STATUS = 'released'
      `,
      [postId]
    );

    if (!post) {
      await sendSsrResponse(res, 404, {
        title: "記事が見つかりません",
        description: "お探しの記事は見つかりませんでした。",
        canonicalUrl: `${siteUrl}/post/${postId}`,
        robots: "noindex, follow",
        bodyHtml: wrapSsrPageShell(
          "<h1>記事が見つかりません</h1><p>お探しの記事は存在しないか、非公開となっています。</p><p><a href=\"/\">トップページへ戻る</a></p>",
          navCategories
        ),
      });
      return;
    }

    const filePath = path.resolve(getPostsBaseDir(), String(postId), `${postId}.md`);
    let markdownContent = "";
    try {
      markdownContent = await readFile(filePath, "utf8");
    } catch (err) {
      if (isErrnoException(err) && err.code === "ENOENT") {
        await sendSsrResponse(res, 404, {
          title: "記事が見つかりません",
          description: "お探しの記事は見つかりませんでした。",
          canonicalUrl: `${siteUrl}/post/${postId}`,
          robots: "noindex, follow",
          bodyHtml: wrapSsrPageShell(
            "<h1>記事が見つかりません</h1><p>記事データが見つかりませんでした。</p><p><a href=\"/\">トップページへ戻る</a></p>",
            navCategories
          ),
        });
        return;
      }
      throw err;
    }

    const canonicalUrl = `${siteUrl}${buildPostCanonicalPath(post.ID, post.CATEGORY_NAME)}`;
    const ogImageInfo = await resolvePostOgImageUrl({
      postId: post.ID,
      title: post.TITLE,
      categoryName: post.CATEGORY_NAME,
      updateDate: post.UPDATE_DATE_RAW,
    });
    const tags = post.TAGS_NAME ? post.TAGS_NAME.split(",").filter(Boolean) : [];
    const tocHeadings = extractMarkdownToc(markdownContent);
    const tocHtml = renderSsrTocHtml(tocHeadings);
    const articleContentHtml = markdownToHtml(markdownContent);

    const breadcrumbs: BreadcrumbItem[] = [
      { name: "ホーム", url: `${siteUrl}/` },
      ...(post.CATEGORY_NAME
        ? [
            {
              name: post.CATEGORY_NAME,
              url: `${siteUrl}/category/${encodeURIComponent(post.CATEGORY_NAME)}`,
            },
          ]
        : []),
      { name: post.TITLE, url: canonicalUrl },
    ];
    const breadcrumbsHtml = renderSsrBreadcrumbsHtml(breadcrumbs);

    const tagsHtml =
      tags.length > 0
        ? `<p style="font-size:0.85rem;color:#555;">タグ: ${tags
            .map(
              (tag) =>
                `<a href="/tags/${encodeURIComponent(tag)}">#${escapeHtml(tag)}</a>`
            )
            .join(" ")}</p>`
        : "";

    const categoryHtml = post.CATEGORY_NAME
      ? `<a href="/category/${encodeURIComponent(post.CATEGORY_NAME)}">${escapeHtml(post.CATEGORY_NAME)}</a>`
      : "未分類";

    const coverImgHtml = ogImageInfo.hasCoverImage
      ? `<p><img src="${escapeHtml(ogImageInfo.ogImageUrl)}" alt="${escapeHtml(post.TITLE)}" style="max-width:100%;height:auto;" /></p>`
      : "";

    const articleBodyHtml = wrapSsrPageShell(
      `
      ${breadcrumbsHtml}
      <article>
        <p style="font-size:0.85rem;color:#666;">カテゴリ: ${categoryHtml} / 更新日: <time datetime="${escapeHtml(post.UPDATE_DATE_ISO)}">${escapeHtml(post.UPDATE_DATE_DISP)}</time></p>
        <h1>${escapeHtml(post.TITLE)}</h1>
        ${tagsHtml}
        ${coverImgHtml}
        ${tocHtml}
        <div class="ssr-article-content">
          ${articleContentHtml}
        </div>
      </article>
    `,
      navCategories
    );

    await sendSsrResponse(res, 200, {
      title: post.TITLE,
      description: post.EXCERPT || SITE_DESCRIPTION,
      canonicalUrl,
      ogType: "article",
      ogImage: ogImageInfo.ogImageUrl,
      jsonLd: [
        {
          "@context": "https://schema.org",
          "@type": "BlogPosting",
          headline: post.TITLE,
          description: post.EXCERPT || SITE_DESCRIPTION,
          image: [ogImageInfo.ogImageUrl],
          datePublished: post.CREATE_DATE_ISO,
          dateModified: post.UPDATE_DATE_ISO,
          author: {
            "@type": "Person",
            name: "ちゃそママ",
            url: `${siteUrl}/about`,
          },
          publisher: {
            "@type": "Organization",
            name: SITE_NAME,
          },
          mainEntityOfPage: {
            "@type": "WebPage",
            "@id": canonicalUrl,
          },
          inLanguage: "ja",
        },
        buildBreadcrumbListJsonLd(breadcrumbs),
      ],
      bodyHtml: articleBodyHtml,
    });
  } catch (error) {
    console.error("SSR 記事ページ描画エラー:", error);
    res.status(503).type("text/plain").send("Service Unavailable");
  }
}

router.get("/post/:category_name/:id", handlePostPage);
router.get("/post/:id", handlePostPage);

// カテゴリ別記事一覧（公開記事0件・存在しないカテゴリは 404 + noindex とし空カテゴリを残さない）
router.get("/category/:categoryName", async (req, res) => {
  try {
    await ensurePostExcerptColumn();
    const categoryName = String(req.params.categoryName ?? "").trim();
    const siteUrl = getSiteUrl();

    const [posts, navCategories] = await Promise.all([
      categoryName
        ? fetchAll<SsrPostListRow>(
            `
            SELECT
              p.ID,
              p.TITLE,
              c.NAME AS CATEGORY_NAME,
              COALESCE(NULLIF(TRIM(p.EXCERPT), ''), p.MAIN_TEXT) AS EXCERPT,
              STRFTIME('%Y-%m-%d', p.CREATE_DATE) AS CREATE_DATE
            FROM
              POSTS p
            JOIN CATEGORIES c
              ON p.CATEGORY_ID = c.ID
            WHERE
              p.STATUS = 'released' AND c.NAME = ?
            ORDER BY
              p.CREATE_DATE DESC, p.ID DESC
            LIMIT 30
            `,
            [categoryName]
          )
        : Promise.resolve<SsrPostListRow[]>([]),
      fetchActiveCategoryNames(),
    ]);

    const canonicalUrl = `${siteUrl}/category/${encodeURIComponent(categoryName)}`;

    if (!categoryName || posts.length === 0) {
      await sendSsrResponse(res, 404, {
        title: "ページが見つかりません",
        description: "お探しのページは見つかりませんでした。",
        canonicalUrl,
        robots: "noindex, follow",
        bodyHtml: wrapSsrPageShell(
          "<section><h1>ページが見つかりません</h1><p>お探しのカテゴリは存在しないか、現在公開中の記事がありません。</p><p><a href=\"/\">トップページへ戻る</a></p></section>",
          navCategories
        ),
      });
      return;
    }

    const breadcrumbs: BreadcrumbItem[] = [
      { name: "ホーム", url: `${siteUrl}/` },
      { name: categoryName, url: canonicalUrl },
    ];
    const bodyHtml = wrapSsrPageShell(
      `
      ${renderSsrBreadcrumbsHtml(breadcrumbs)}
      ${renderPostListSection(`カテゴリ「${categoryName}」の記事一覧`, posts)}
    `,
      navCategories
    );

    await sendSsrResponse(res, 200, {
      title: `${categoryName}の記事一覧`,
      description: `${SITE_NAME}の「${categoryName}」カテゴリに属する記事一覧です。`,
      canonicalUrl,
      ogType: "website",
      jsonLd: buildBreadcrumbListJsonLd(breadcrumbs),
      bodyHtml,
    });
  } catch (error) {
    console.error("SSR カテゴリページ描画エラー:", error);
    res.status(503).type("text/plain").send("Service Unavailable");
  }
});

// タグ別記事一覧
router.get("/tags/:tagName", async (req, res) => {
  try {
    await ensurePostExcerptColumn();
    const tagName = String(req.params.tagName ?? "").trim();
    const siteUrl = getSiteUrl();

    const [posts, navCategories] = await Promise.all([
      fetchAll<SsrPostListRow>(
        `
        SELECT
          p.ID,
          p.TITLE,
          c.NAME AS CATEGORY_NAME,
          COALESCE(NULLIF(TRIM(p.EXCERPT), ''), p.MAIN_TEXT) AS EXCERPT,
          STRFTIME('%Y-%m-%d', p.CREATE_DATE) AS CREATE_DATE
        FROM
          POSTS p
        LEFT JOIN CATEGORIES c
          ON p.CATEGORY_ID = c.ID
        JOIN POST_TAGS pt
          ON pt.POST_ID = p.ID
        JOIN TAGS t
          ON t.ID = pt.TAG_ID
        WHERE
          p.STATUS = 'released' AND t.NAME = ?
        ORDER BY
          p.CREATE_DATE DESC, p.ID DESC
        LIMIT 30
        `,
        [tagName]
      ),
      fetchActiveCategoryNames(),
    ]);

    const canonicalUrl = `${siteUrl}/tags/${encodeURIComponent(tagName)}`;
    const breadcrumbs: BreadcrumbItem[] = [
      { name: "ホーム", url: `${siteUrl}/` },
      { name: `#${tagName}`, url: canonicalUrl },
    ];
    const bodyHtml = wrapSsrPageShell(
      `
      ${renderSsrBreadcrumbsHtml(breadcrumbs)}
      ${renderPostListSection(`タグ「#${tagName}」の記事一覧`, posts)}
    `,
      navCategories
    );

    await sendSsrResponse(res, 200, {
      title: `#${tagName}の記事一覧`,
      description: `${SITE_NAME}の「#${tagName}」タグが付いた記事一覧です。`,
      canonicalUrl,
      ogType: "website",
      jsonLd: buildBreadcrumbListJsonLd(breadcrumbs),
      bodyHtml,
    });
  } catch (error) {
    console.error("SSR タグページ描画エラー:", error);
    res.status(503).type("text/plain").send("Service Unavailable");
  }
});

// 運営者情報（/about）
router.get("/about", async (_req, res) => {
  try {
    const siteUrl = getSiteUrl();
    const navCategories = await fetchActiveCategoryNames();
    const canonicalUrl = `${siteUrl}/about`;
    const breadcrumbs: BreadcrumbItem[] = [
      { name: "ホーム", url: `${siteUrl}/` },
      { name: "当ブログについて", url: canonicalUrl },
    ];
    const bodyHtml = wrapSsrPageShell(
      `
      ${renderSsrBreadcrumbsHtml(breadcrumbs)}
      <article>
        <h1>当ブログについて・運営者情報</h1>
        <h2>運営者プロフィール</h2>
        <p><strong>ちゃそママ</strong>（一児のママ×パート主婦）</p>
        <p>はじめまして！ちゃそママです。一児の子育てに奮闘中な主婦です。日々の暮らしの様子や子連れ旅行レポなどを実体験をもとに発信しています。</p>
        <h2>このブログで発信していること</h2>
        <ul>
          <li>日々の子育て・暮らしの様子</li>
          <li>子連れ旅行レポ・お出かけ記録</li>
          <li>趣味や日常のちょっとした記録</li>
        </ul>
        <h2>運営情報</h2>
        <ul>
          <li>サイト名：${SITE_NAME}</li>
          <li>運営者：ちゃそママ</li>
          <li>サイトURL：${escapeHtml(siteUrl)}</li>
          <li>お問い合わせ：<a href="/contact">お問い合わせフォーム</a></li>
          <li>プライバシーポリシー：<a href="/privacy">プライバシーポリシー</a></li>
        </ul>
      </article>
    `,
      navCategories
    );

    await sendSsrResponse(res, 200, {
      title: "当ブログについて",
      description: `${SITE_NAME}の運営者プロフィールと、日々の子育て・暮らしの様子・子連れ旅行レポなどの発信内容について紹介しています。`,
      canonicalUrl,
      ogType: "website",
      jsonLd: buildBreadcrumbListJsonLd(breadcrumbs),
      bodyHtml,
    });
  } catch (error) {
    console.error("SSR About ページ描画エラー:", error);
    res.status(503).type("text/plain").send("Service Unavailable");
  }
});

// お問い合わせ（/contact）
router.get("/contact", async (_req, res) => {
  try {
    const siteUrl = getSiteUrl();
    const navCategories = await fetchActiveCategoryNames();
    const canonicalUrl = `${siteUrl}/contact`;
    const breadcrumbs: BreadcrumbItem[] = [
      { name: "ホーム", url: `${siteUrl}/` },
      { name: "お問い合わせ", url: canonicalUrl },
    ];
    const bodyHtml = wrapSsrPageShell(
      `
      ${renderSsrBreadcrumbsHtml(breadcrumbs)}
      <article>
        <h1>お問い合わせ</h1>
        <p>${SITE_NAME}に関するご質問・ご感想・記事内容に関するご連絡・お仕事のご依頼などは、本ページのお問い合わせフォームよりご連絡ください。</p>
        <p>お送りいただいた個人情報は、お問い合わせへの回答および必要なご連絡のみに使用いたします。詳しくは<a href="/privacy">プライバシーポリシー</a>をご確認ください。</p>
      </article>
    `,
      navCategories
    );

    await sendSsrResponse(res, 200, {
      title: "お問い合わせ",
      description: `${SITE_NAME}へのお問い合わせフォームページです。記事に関するご質問やご連絡はこちらからお送りください。`,
      canonicalUrl,
      ogType: "website",
      jsonLd: buildBreadcrumbListJsonLd(breadcrumbs),
      bodyHtml,
    });
  } catch (error) {
    console.error("SSR Contact ページ描画エラー:", error);
    res.status(503).type("text/plain").send("Service Unavailable");
  }
});

// プライバシーポリシー（/privacy）
router.get("/privacy", async (_req, res) => {
  try {
    const siteUrl = getSiteUrl();
    const navCategories = await fetchActiveCategoryNames();
    const canonicalUrl = `${siteUrl}/privacy`;
    const breadcrumbs: BreadcrumbItem[] = [
      { name: "ホーム", url: `${siteUrl}/` },
      { name: "プライバシーポリシー", url: canonicalUrl },
    ];
    const bodyHtml = wrapSsrPageShell(
      `
      ${renderSsrBreadcrumbsHtml(breadcrumbs)}
      <article>
        <h1>プライバシーポリシー</h1>
        <p>当ブログ「${SITE_NAME}」（以下、「当ブログ」といいます）では、以下の方針に基づき、個人情報の保護および適切な取り扱いに努めています。</p>
        <h2>1. 個人情報の取得と利用目的</h2>
        <p>当ブログでは、お問い合わせフォームを通じてお名前・メールアドレス等の個人情報をご提供いただく場合があります。これらの情報は、お問い合わせへの回答や必要なご連絡のためにのみ使用いたします。</p>
        <h2>2. 広告の配信について（Google アドセンス）</h2>
        <p>当ブログでは、第三者配信の広告サービス「Google アドセンス（Google AdSense）」を利用しています。Google などの第三者配信事業者は、ユーザーの興味に応じたパーソナライズ広告を表示するために Cookie を使用することがあります。</p>
        <p>ユーザーは <a href="https://adssettings.google.com/" rel="noopener noreferrer">Google の広告設定</a> によりパーソナライズ広告を無効にできます。また、<a href="https://www.aboutads.info/choices/" rel="noopener noreferrer">www.aboutads.info</a> にアクセスすることで第三者配信事業者の Cookie を無効にできます。Google による広告でのデータ利用の詳細は <a href="https://policies.google.com/technologies/ads?hl=ja" rel="noopener noreferrer">Google ポリシーと規約</a> をご覧ください。</p>
        <h2>3. Cookie の使用について</h2>
        <p>当ブログでは、広告配信やアクセス解析、利便性向上のために Cookie を使用する場合があります。Cookie はブラウザ設定または同意バナーから管理・無効化できます。</p>
        <h2>4. アクセス解析について</h2>
        <p>当ブログでは、サイトの利用状況把握と記事改善のためにアクセス解析を行っています。収集する情報は匿名化されており、個人を特定するものではありません。</p>
        <h2>5. 免責事項・著作権</h2>
        <p>当ブログからのリンクやバナーなどで移動したサイトで提供される情報、サービス等について一切の責任を負いません。記事内容は可能な限り正確な情報を掲載するよう努めておりますが、誤情報や情報の古さにより生じた損害等の責任は負いかねます。</p>
        <h2>6. お問い合わせ</h2>
        <p>当ブログの個人情報の取り扱いに関するお問い合わせは、<a href="/contact">お問い合わせページ</a>よりご連絡ください。</p>
      </article>
    `,
      navCategories
    );

    await sendSsrResponse(res, 200, {
      title: "プライバシーポリシー",
      description: `${SITE_NAME}のプライバシーポリシー。個人情報の取り扱い、Google アドセンスの広告配信・Cookie 利用、免責事項について記載しています。`,
      canonicalUrl,
      ogType: "website",
      jsonLd: buildBreadcrumbListJsonLd(breadcrumbs),
      bodyHtml,
    });
  } catch (error) {
    console.error("SSR Privacy ページ描画エラー:", error);
    res.status(503).type("text/plain").send("Service Unavailable");
  }
});

const previewPageLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { trustProxy: false },
  keyGenerator: (req) => ipKeyGenerator(req.ip || ""),
});

// 下書きプレビュー共有ページ（/preview/:token — 常に noindex, nofollow かつトークン非ログ出力）
router.get("/preview/:token", previewPageLimiter, async (req, res) => {
  res.set("Content-Type", "text/html; charset=utf-8");
  res.set("X-Robots-Tag", "noindex, nofollow");
  res.set("Cache-Control", "no-store");
  res.set("Referrer-Policy", "no-referrer");

  try {
    const siteUrl = getSiteUrl();
    const token = String(req.params.token ?? "");
    const [post, templateHtml, navCategories] = await Promise.all([
      resolveValidPreviewPost(token),
      getFrontendIndexHtml(),
      fetchActiveCategoryNames(),
    ]);

    if (!post) {
      const html = injectSeoAndBody(templateHtml, {
        title: "プレビューページが見つかりません",
        description:
          "このプレビューリンクは無効か、有効期限が切れています。",
        canonicalUrl: `${siteUrl}/preview`,
        robots: "noindex, nofollow",
        includeRssLink: false,
        ogType: "website",
        bodyHtml: wrapSsrPageShell(
          "<section><h1>プレビューページが見つかりません</h1><p>このプレビューリンクは無効か、有効期限が切れています。</p><p><a href=\"/\">トップページへ戻る</a></p></section>",
          navCategories
        ),
      });
      return res.status(404).send(html);
    }

    const html = injectSeoAndBody(templateHtml, {
      title: `【プレビュー】${post.title}`,
      description: "公開前の下書きプレビューページです。",
      canonicalUrl: `${siteUrl}/preview`,
      robots: "noindex, nofollow",
      includeRssLink: false,
      ogType: "article",
      bodyHtml: wrapSsrPageShell(
        `<section><p>下書きプレビュー（公開前の確認用ページです）</p><h1>${escapeHtml(post.title)}</h1></section>`,
        navCategories
      ),
    });

    return res.status(200).send(html);
  } catch {
    // トークン文字列がログに出力されないよう例外詳細は出さない
    console.error("SSR 下書きプレビューページ描画エラー");
    return res.status(503).type("text/plain").send("Service Unavailable");
  }
});

// 記事検索ページ（/search — 薄いページのインデックス防止のため常に noindex）
router.get("/search", async (req, res) => {
  try {
    const siteUrl = getSiteUrl();
    const rawQuery =
      typeof req.query.q === "string"
        ? req.query.q.replace(/\u3000/g, " ").trim().slice(0, 100)
        : "";
    const pageTitle = rawQuery ? `「${rawQuery}」の検索結果` : "記事検索";
    const description = rawQuery
      ? `${SITE_NAME}で「${rawQuery}」を含む記事の検索結果ページです。`
      : `${SITE_NAME}の記事をキーワードで検索できます。`;

    const navCategories = await fetchActiveCategoryNames();
    const bodyHtml = wrapSsrPageShell(
      `
      <section>
        <h1>${escapeHtml(pageTitle)}</h1>
        <p>${escapeHtml(description)}</p>
        <p><a href="/">トップページへ戻る</a></p>
      </section>
    `,
      navCategories
    );

    const templateHtml = await getFrontendIndexHtml();
    const html = injectSeoAndBody(templateHtml, {
      title: pageTitle,
      description,
      canonicalUrl: `${siteUrl}/search`,
      robots: "noindex, follow",
      ogType: "website",
      bodyHtml,
    });

    res.set("Content-Type", "text/html; charset=utf-8");
    res.set("X-Robots-Tag", "noindex, follow");
    res.set("Cache-Control", "no-store");
    res.status(200).send(html);
  } catch (error) {
    console.error("SSR 検索ページ描画エラー:", error);
    res.status(503).type("text/plain").send("Service Unavailable");
  }
});

export default router;
