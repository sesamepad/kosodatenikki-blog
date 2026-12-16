import { readFile } from "fs/promises";

const SITE_NAME = "ちゃそママ子育て日記";
const TEMPLATE_CACHE_TTL_MS = 60 * 1000;

let cachedTemplate: { html: string; fetchedAt: number } | null = null;

export function getSiteUrl(): string {
  return (
    process.env.FRONTEND_URL?.trim().replace(/\/+$/, "") ||
    "https://kosodatenikki.jp"
  );
}

export function getApiPublicUrl(): string {
  return (
    process.env.API_PUBLIC_URL?.trim().replace(/\/+$/, "") ||
    "https://api.kosodatenikki.jp"
  );
}

export function getPostsBaseDir(): string {
  return process.env.POSTS_DIR?.trim() || "/app/posts";
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}

function sanitizeUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function renderInlineMarkdown(rawLine: string): string {
  // コードスパンを先に退避して内側が強調・リンク展開されないようにする
  const codePlaceholders: string[] = [];
  let line = rawLine.replace(/`([^`]+)`/g, (_m, code: string) => {
    const idx = codePlaceholders.length;
    codePlaceholders.push(`<code>${escapeHtml(code)}</code>`);
    return `%%CODE_${idx}%%`;
  });

  // 画像 ![alt](url)
  const tokenPlaceholders: string[] = [];
  line = line.replace(
    /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g,
    (_m, alt: string, url: string) => {
      const safeUrl = sanitizeUrl(url);
      if (!safeUrl) return escapeHtml(alt);
      const idx = tokenPlaceholders.length;
      tokenPlaceholders.push(
        `<img src="${escapeHtml(safeUrl)}" alt="${escapeHtml(alt)}" loading="lazy" />`
      );
      return `%%TOK_${idx}%%`;
    }
  );

  // リンク [label](url)
  line = line.replace(
    /\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g,
    (_m, label: string, url: string) => {
      const safeUrl = sanitizeUrl(url);
      if (!safeUrl) return escapeHtml(label);
      const idx = tokenPlaceholders.length;
      tokenPlaceholders.push(
        `<a href="${escapeHtml(safeUrl)}">${escapeHtml(label)}</a>`
      );
      return `%%TOK_${idx}%%`;
    }
  );

  // 残りのテキストを HTML エスケープしてから強調構文を適用
  let escaped = escapeHtml(line);
  escaped = escaped.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  escaped = escaped.replace(/\*([^*]+)\*/g, "<em>$1</em>");

  escaped = escaped.replace(
    /%%TOK_(\d+)%%/g,
    (_m, idx: string) => tokenPlaceholders[Number(idx)] ?? ""
  );
  escaped = escaped.replace(
    /%%CODE_(\d+)%%/g,
    (_m, idx: string) => codePlaceholders[Number(idx)] ?? ""
  );

  return escaped;
}

/**
 * 記事 Markdown をクローラー向けの安全なセマンティック HTML に変換する。
 * 記事タイトルが <h1> のため、本文中の # 見出しは <h2>〜<h6> にシフトする。
 */
export function markdownToHtml(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const blocks: string[] = [];

  let inCodeBlock = false;
  let codeLines: string[] = [];
  let paragraphLines: string[] = [];
  let listType: "ul" | "ol" | null = null;
  let listItems: string[] = [];
  let quoteLines: string[] = [];

  const flushParagraph = () => {
    if (paragraphLines.length === 0) return;
    const html = paragraphLines
      .map((line) => renderInlineMarkdown(line))
      .join("<br />");
    blocks.push(`<p>${html}</p>`);
    paragraphLines = [];
  };

  const flushList = () => {
    if (!listType || listItems.length === 0) {
      listType = null;
      listItems = [];
      return;
    }
    const itemsHtml = listItems
      .map((item) => `<li>${renderInlineMarkdown(item)}</li>`)
      .join("");
    blocks.push(`<${listType}>${itemsHtml}</${listType}>`);
    listType = null;
    listItems = [];
  };

  const flushQuote = () => {
    if (quoteLines.length === 0) return;
    const html = quoteLines
      .map((line) => renderInlineMarkdown(line))
      .join("<br />");
    blocks.push(`<blockquote><p>${html}</p></blockquote>`);
    quoteLines = [];
  };

  for (const line of lines) {
    if (line.trim().startsWith("```")) {
      flushParagraph();
      flushList();
      flushQuote();
      if (inCodeBlock) {
        blocks.push(`<pre><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
        codeLines = [];
        inCodeBlock = false;
      } else {
        inCodeBlock = true;
      }
      continue;
    }

    if (inCodeBlock) {
      codeLines.push(line);
      continue;
    }

    const trimmed = line.trim();
    if (!trimmed) {
      flushParagraph();
      flushList();
      flushQuote();
      continue;
    }

    // 水平線
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      flushParagraph();
      flushList();
      flushQuote();
      blocks.push("<hr />");
      continue;
    }

    // 見出し
    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      flushParagraph();
      flushList();
      flushQuote();
      const rawLevel = headingMatch[1].length;
      const level = Math.min(6, Math.max(2, rawLevel === 1 ? 2 : rawLevel));
      blocks.push(`<h${level}>${renderInlineMarkdown(headingMatch[2])}</h${level}>`);
      continue;
    }

    // 引用
    const quoteMatch = trimmed.match(/^>\s?(.*)$/);
    if (quoteMatch) {
      flushParagraph();
      flushList();
      quoteLines.push(quoteMatch[1]);
      continue;
    }

    // 箇条書きリスト
    const ulMatch = trimmed.match(/^[-*+]\s+(.+)$/);
    if (ulMatch) {
      flushParagraph();
      flushQuote();
      if (listType && listType !== "ul") flushList();
      listType = "ul";
      listItems.push(ulMatch[1]);
      continue;
    }

    // 番号付きリスト
    const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      flushParagraph();
      flushQuote();
      if (listType && listType !== "ol") flushList();
      listType = "ol";
      listItems.push(olMatch[1]);
      continue;
    }

    flushList();
    flushQuote();
    paragraphLines.push(trimmed);
  }

  if (inCodeBlock && codeLines.length > 0) {
    blocks.push(`<pre><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
  }
  flushParagraph();
  flushList();
  flushQuote();

  return blocks.join("\n");
}

/**
 * フロントエンドコンテナ（またはテスト用ローカルファイル）からビルド済み index.html を取得する。
 */
export async function getFrontendIndexHtml(): Promise<string> {
  const localPath = process.env.FRONTEND_INDEX_HTML_PATH?.trim();
  if (localPath) {
    return readFile(localPath, "utf8");
  }

  const now = Date.now();
  if (cachedTemplate && now - cachedTemplate.fetchedAt < TEMPLATE_CACHE_TTL_MS) {
    return cachedTemplate.html;
  }

  const frontendInternalUrl =
    process.env.FRONTEND_INTERNAL_URL?.trim().replace(/\/+$/, "") ||
    "http://frontend";

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2000);
    try {
      const response = await fetch(`${frontendInternalUrl}/index.html`, {
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const html = await response.text();
      if (!html.includes("<div id=\"root\"></div>") && !html.includes("<head>")) {
        throw new Error("Invalid index.html template");
      }
      cachedTemplate = { html, fetchedAt: now };
      return html;
    } finally {
      clearTimeout(timeout);
    }
  } catch (err) {
    if (cachedTemplate) {
      return cachedTemplate.html;
    }
    throw err;
  }
}

export function wrapSsrPageShell(mainHtml: string): string {
  return `
<div class="ssr-shell" style="max-width:960px;margin:0 auto;padding:16px;font-family:'Noto Sans JP',sans-serif;line-height:1.8;">
  <header style="border-bottom:1px solid #e5e7eb;padding-bottom:12px;margin-bottom:20px;">
    <p style="margin:0 0 8px;font-size:1.25rem;font-weight:700;"><a href="/" style="color:inherit;text-decoration:none;">${SITE_NAME}</a></p>
    <nav aria-label="サイトナビゲーション" style="display:flex;gap:14px;flex-wrap:wrap;font-size:0.9rem;">
      <a href="/">記事一覧</a>
      <a href="/category/${encodeURIComponent("日記")}">日記</a>
      <a href="/category/${encodeURIComponent("旅行")}">旅行</a>
      <a href="/category/${encodeURIComponent("料理")}">料理</a>
      <a href="/category/${encodeURIComponent("趣味")}">趣味</a>
      <a href="/about">当ブログについて</a>
      <a href="/contact">お問い合わせ</a>
      <a href="/privacy">プライバシーポリシー</a>
    </nav>
  </header>
  <main>
${mainHtml}
  </main>
  <footer style="border-top:1px solid #e5e7eb;margin-top:32px;padding-top:16px;font-size:0.85rem;color:#555;">
    <nav aria-label="フッターナビゲーション" style="display:flex;gap:14px;flex-wrap:wrap;margin-bottom:8px;">
      <a href="/about">当ブログについて</a>
      <a href="/contact">お問い合わせ</a>
      <a href="/privacy">プライバシーポリシー</a>
    </nav>
    <small>&copy; 2025-2026 ${SITE_NAME}. All rights reserved.</small>
  </footer>
</div>`.trim();
}

export type SsrRenderOptions = {
  title: string;
  isTopPage?: boolean;
  description: string;
  canonicalUrl: string;
  ogType?: "website" | "article";
  ogImage?: string;
  robots?: string;
  jsonLd?: Record<string, unknown>;
  bodyHtml: string;
};

/**
 * ビルド済み index.html にページごとの title / description / OGP / canonical / JSON-LD と
 * クローラー可視の初期コンテンツ HTML を注入して返す。
 * 既存の AdSense コード・Cookiebot・Vite アセット参照は一切変更しない。
 */
export function injectSeoAndBody(
  templateHtml: string,
  options: SsrRenderOptions
): string {
  const fullTitle = options.isTopPage
    ? options.title
    : `${options.title} | ${SITE_NAME}`;
  const cleanDescription = options.description
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
  const ogType = options.ogType ?? "website";
  const twitterCard = options.ogImage ? "summary_large_image" : "summary";

  const metaTags: string[] = [
    `<meta name="description" content="${escapeHtml(cleanDescription)}" />`,
    `<link rel="canonical" href="${escapeHtml(options.canonicalUrl)}" />`,
    ...(options.robots
      ? [`<meta name="robots" content="${escapeHtml(options.robots)}" />`]
      : []),
    `<meta property="og:site_name" content="${SITE_NAME}" />`,
    `<meta property="og:locale" content="ja_JP" />`,
    `<meta property="og:type" content="${ogType}" />`,
    `<meta property="og:title" content="${escapeHtml(options.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(cleanDescription)}" />`,
    `<meta property="og:url" content="${escapeHtml(options.canonicalUrl)}" />`,
    ...(options.ogImage
      ? [`<meta property="og:image" content="${escapeHtml(options.ogImage)}" />`]
      : []),
    `<meta name="twitter:card" content="${twitterCard}" />`,
    `<meta name="twitter:title" content="${escapeHtml(options.title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(cleanDescription)}" />`,
    ...(options.ogImage
      ? [
          `<meta name="twitter:image" content="${escapeHtml(options.ogImage)}" />`,
        ]
      : []),
  ];

  if (options.jsonLd) {
    metaTags.push(
      `<script type="application/ld+json">${escapeJsonLd(options.jsonLd)}</script>`
    );
  }

  let output = templateHtml.replace(
    /<title>[\s\S]*?<\/title>/i,
    () => `<title>${escapeHtml(fullTitle)}</title>`
  );

  output = output.replace(
    /<\/head>/i,
    () => `    ${metaTags.join("\n    ")}\n  </head>`
  );

  output = output.replace(
    /<div\s+id=["']root["']\s*><\/div>/i,
    () => `<div id="root">${options.bodyHtml}</div>`
  );

  return output;
}
