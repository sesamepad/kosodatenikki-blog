#!/usr/bin/env node
/**
 * デザイン統一（Issue #49）向け Playwright スクリーンショット撮影＆機械レイアウトチェックツール。
 *
 * 使い方:
 *   node scripts/design-audit.mjs --phase before --out-dir <dir>
 *   node scripts/design-audit.mjs --phase after  --out-dir <dir>
 *
 * 前提:
 *   - backend / frontend がビルド済み（npm run build）であること
 *   - playwright-core（または playwright）が解決可能であること（PLAYWRIGHT_MODULE 環境変数で外部パス指定可）
 *   - システムに Chrome / Edge（CHROME_PATH 環境変数で指定可）がインストールされていること
 */
import fs from "fs";
import http from "http";
import { createRequire } from "module";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..");
const backendRoot = path.join(repoRoot, "backend");
const frontendRoot = path.join(repoRoot, "frontend");

function parseArgs(argv) {
  const args = { phase: "after", outDir: path.join(os.tmpdir(), "kosodate-design-audit") };
  for (let i = 2; i < argv.length; i += 1) {
    if (argv[i] === "--phase" && argv[i + 1]) {
      args.phase = argv[++i];
    } else if (argv[i] === "--out-dir" && argv[i + 1]) {
      args.outDir = path.resolve(argv[++i]);
    }
  }
  return args;
}

function resolvePlaywright() {
  const candidates = [
    process.env.PLAYWRIGHT_MODULE,
    "playwright-core",
    "playwright",
  ].filter(Boolean);

  for (const mod of candidates) {
    try {
      return require(mod);
    } catch {
      // try next
    }
  }
  throw new Error(
    "playwright-core が見つかりません。PLAYWRIGHT_MODULE 環境変数または npm install playwright-core で指定してください。"
  );
}

function resolveChromeExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
  ].filter(Boolean);

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return undefined;
}

async function setupMockServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kosodate-audit-srv-"));
  const dbPath = path.join(tmpDir, "blog.db");
  const postsDir = path.join(tmpDir, "posts");
  const dataDir = path.join(tmpDir, "data");
  fs.mkdirSync(postsDir, { recursive: true });
  fs.mkdirSync(dataDir, { recursive: true });

  const testJwtSecret = "design-audit-test-jwt-secret";
  process.env.DB_PATH = dbPath;
  process.env.POSTS_DIR = postsDir;
  process.env.FRONTEND_URL = "http://127.0.0.1";
  process.env.API_PUBLIC_URL = "http://127.0.0.1";
  process.env.JWT_SECRET = testJwtSecret;

  const Database = require(path.join(backendRoot, "node_modules", "better-sqlite3"));
  const express = require(path.join(backendRoot, "node_modules", "express"));
  const sharp = require(path.join(backendRoot, "node_modules", "sharp"));
  const jwt = require(path.join(backendRoot, "node_modules", "jsonwebtoken"));

  const schemaSql = fs.readFileSync(
    path.join(backendRoot, "src", "db", "schema.sql"),
    "utf8"
  );
  const db = new Database(dbPath);
  db.exec(schemaSql);

  const categories = [
    [1, "日記", "diary"],
    [2, "旅行", "travel"],
    [3, "料理", "cooking"],
    [4, "趣味", "hobby"],
  ];
  for (const [id, name, nameEn] of categories) {
    db.prepare("INSERT INTO CATEGORIES (ID, NAME, NAME_EN) VALUES (?, ?, ?)").run(
      id,
      name,
      nameEn
    );
  }

  const tags = [
    [1, "公園", "park"],
    [2, "1歳児", "age1"],
    [3, "お出かけ", "outing"],
    [4, "レシピ", "recipe"],
  ];
  for (const [id, name, nameEn] of tags) {
    db.prepare("INSERT INTO TAGS (ID, NAME, NAME_EN) VALUES (?, ?, ?)").run(
      id,
      name,
      nameEn
    );
  }

  const samplePosts = [
    {
      id: 1,
      catId: 1,
      title: "1歳児と行く春の公園ピクニック準備リスト",
      slug: "diary/1",
      excerpt:
        "暖かい日に子どもと公園へお出かけするときに役立った持ち物や、お昼ごはんの工夫をまとめました。",
      createDate: "2026-12-20 01:00:00",
      md: [
        "春らしい陽気の日が増えてきたので、家族で近くの大きな公園へピクニックに行ってきました。",
        "",
        "## 持って行ってよかった持ち物",
        "",
        "レジャーシートは少し厚手のものが安心です。着替えとウェットティッシュは多めに用意しておくと慌てずに済みます。",
        "",
        "### お弁当とおやつの工夫",
        "",
        "一口サイズのおにぎりとカットフルーツをタッパーに詰めていきました。外で食べると子どももよく食べてくれます。",
        "",
        "## 遊具エリアでの過ごし方",
        "",
        "1歳でも安全に遊べる幼児向けエリアを中心に楽しみました。詳しくは[当ブログについて](/about)もご覧ください。",
        "",
        "## まとめ",
        "",
        "事前のちょっとした準備で、親も子どももリラックスして公園時間を楽しめました。",
      ].join("\n"),
      tags: [1, 2, 3],
    },
    {
      id: 2,
      catId: 2,
      title: "子連れ温泉旅行で気をつけたい宿選びのポイント",
      slug: "travel/2",
      excerpt:
        "初めての家族旅行でも安心して過ごせる和室・貸切風呂・ベビーグッズ貸出のチェックポイントを紹介します。",
      createDate: "2026-12-18 01:00:00",
      md: "## 宿選びの基準\n\n畳のお部屋と貸切風呂があると安心です。\n\n## 持ち物チェック\n\nおむつと常備薬を忘れずに。",
      tags: [2, 3],
    },
    {
      id: 3,
      catId: 3,
      title: "取り分けできる野菜たっぷり味噌スープのレシピ",
      slug: "cooking/3",
      excerpt:
        "大人も子どもも一緒においしく食べられる、だし香る簡単野菜スープの作り方を紹介します。",
      createDate: "2026-12-15 01:00:00",
      md: "## 材料\n\nにんじん・大根・豆腐・だし汁。\n\n## 作り方\n\nやわらかく煮てから味噌を溶きます。",
      tags: [2, 4],
    },
  ];

  const coverBuf = await sharp({
    create: {
      width: 800,
      height: 450,
      channels: 3,
      background: { r: 226, g: 245, b: 196 },
    },
  })
    .jpeg({ quality: 85 })
    .toBuffer();

  for (const p of samplePosts) {
    db.prepare(
      `INSERT INTO POSTS (ID, CATEGORY_ID, TITLE, SLUG, MAIN_TEXT, EXCERPT, STATUS, CREATE_DATE, UPDATE_DATE)
       VALUES (?, ?, ?, ?, ?, ?, 'released', ?, ?)`
    ).run(p.id, p.catId, p.title, p.slug, p.excerpt, p.excerpt, p.createDate, p.createDate);

    for (const tagId of p.tags) {
      db.prepare("INSERT INTO POST_TAGS (POST_ID, TAG_ID) VALUES (?, ?)").run(p.id, tagId);
    }

    const dir = path.join(postsDir, String(p.id));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${p.id}.md`), p.md, "utf8");
    fs.writeFileSync(path.join(dir, "cover.jpg"), coverBuf);
  }

  // Insert sample link check run & issues for /admin/link-check screenshot
  db.prepare(
    `INSERT INTO LINK_CHECK_RUNS
      (ID, TRIGGER_TYPE, STATUS, STARTED_AT, FINISHED_AT, POSTS_CHECKED, TOTAL_ITEMS, OK_COUNT, BROKEN_COUNT, WARNING_COUNT)
     VALUES
      (1, 'scheduled', 'completed', '2027-01-01T03:00:00+09:00', '2027-01-01T03:00:42+09:00', 3, 12, 10, 1, 1)`
  ).run();
  db.prepare(
    `INSERT INTO LINK_CHECK_RESULTS
      (RUN_ID, POST_ID, POST_TITLE, CHECK_TYPE, TARGET_URL, RESULT_STATUS, HTTP_STATUS, REASON, CHECKED_AT)
     VALUES
      (1, 1, '1歳児と行く春の公園ピクニック準備リスト', 'external_link', 'https://example.invalid/old-page', 'broken', 404, 'HTTP 404 Not Found', '2027-01-01T03:00:20+09:00'),
      (1, 2, '子連れ温泉旅行で気をつけたい宿選びのポイント', 'external_link', 'https://example.com/protected', 'warning', 403, 'HTTP 403（ボット対策等で自動アクセスが制限されている可能性があります・要確認）', '2027-01-01T03:00:35+09:00')`
  ).run();

  db.close();

  // Static JSON files expected by frontend sidebar (/data/*.json)
  fs.writeFileSync(
    path.join(dataDir, "categories.json"),
    JSON.stringify(
      [
        { id: 1, name: "日記", count: 1 },
        { id: 2, name: "旅行", count: 1 },
        { id: 3, name: "料理", count: 1 },
      ],
      null,
      2
    ),
    "utf8"
  );
  fs.writeFileSync(
    path.join(dataDir, "tags.json"),
    JSON.stringify(
      [
        { id: 1, name: "公園", count: 1 },
        { id: 2, name: "1歳児", count: 3 },
        { id: 3, name: "お出かけ", count: 2 },
        { id: 4, name: "レシピ", count: 1 },
      ],
      null,
      2
    ),
    "utf8"
  );
  fs.writeFileSync(
    path.join(dataDir, "popularPosts.json"),
    JSON.stringify(
      {
        daily: [
          { rank: 1, id: 1, title: samplePosts[0].title, category: "日記" },
          { rank: 2, id: 2, title: samplePosts[1].title, category: "旅行" },
        ],
        weekly: [
          { rank: 1, id: 1, title: samplePosts[0].title, category: "日記" },
          { rank: 2, id: 3, title: samplePosts[2].title, category: "料理" },
        ],
        monthly: [
          { rank: 1, id: 1, title: samplePosts[0].title, category: "日記" },
        ],
      },
      null,
      2
    ),
    "utf8"
  );

  const postsRouter = require(path.join(backendRoot, "dist", "routes", "posts.js")).default;
  const postRouter = require(path.join(backendRoot, "dist", "routes", "post.js")).default;
  const relationPostsRouter = require(path.join(backendRoot, "dist", "routes", "relationPosts.js")).default;
  const adminRoutes = require(path.join(backendRoot, "dist", "routes", "admin", "index.js")).default;
  const ogpRouter = require(path.join(backendRoot, "dist", "routes", "ogp.js")).default;

  const app = express();
  app.use(express.json());
  app.use("/images", express.static(postsDir));
  app.use("/data", express.static(dataDir));
  app.use("/api/posts", postsRouter);
  app.use("/api/post", postRouter);
  app.use("/api/relation-posts", relationPostsRouter);
  app.use("/api/admin", adminRoutes);
  app.use("/api/ogp", ogpRouter);

  const distDir = path.join(frontendRoot, "dist");
  app.use(express.static(distDir));
  app.get("/{*splat}", (_req, res) => {
    res.sendFile(path.join(distDir, "index.html"));
  });

  const server = await new Promise((resolve) => {
    const s = http.createServer(app);
    s.listen(0, "127.0.0.1", () => resolve(s));
  });
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;
  process.env.FRONTEND_URL = baseUrl;
  process.env.API_PUBLIC_URL = baseUrl;

  const adminToken = jwt.sign({ id: 1, username: "admin" }, testJwtSecret, {
    expiresIn: "2h",
  });

  return {
    baseUrl,
    adminToken,
    async close() {
      await new Promise((resolve) => server.close(resolve));
      try {
        const dbMod = require(path.join(backendRoot, "dist", "db.js"));
        if (dbMod.default && typeof dbMod.default.close === "function") {
          dbMod.default.close();
        }
      } catch {
        // ignore
      }
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    },
  };
}

const PAGES = [
  { name: "top", path: "/", auth: false },
  { name: "post", path: `/post/${encodeURIComponent("日記")}/1`, auth: false },
  { name: "category", path: `/category/${encodeURIComponent("日記")}`, auth: false },
  { name: "search", path: `/search?q=${encodeURIComponent("公園")}`, auth: false },
  { name: "about", path: "/about", auth: false },
  { name: "admin-dashboard", path: "/admin/dashboard", auth: true },
  { name: "admin-link-check", path: "/admin/link-check", auth: true },
];

const VIEWPORTS = [
  { name: "pc", width: 1280, height: 800 },
  { name: "mobile", width: 390, height: 844 },
];

const THEMES = ["light", "dark"];

async function runMechanicalChecks(page) {
  return page.evaluate(() => {
    const vw = window.innerWidth;

    function parseRgba(str) {
      if (!str || str === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
      const m = str.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)/i);
      if (!m) return { r: 0, g: 0, b: 0, a: 0 };
      return {
        r: Number(m[1]),
        g: Number(m[2]),
        b: Number(m[3]),
        a: m[4] !== undefined ? Number(m[4]) : 1,
      };
    }

    function composite(fg, bg) {
      const a = fg.a + bg.a * (1 - fg.a);
      if (a === 0) return { r: 255, g: 255, b: 255, a: 1 };
      return {
        r: (fg.r * fg.a + bg.r * bg.a * (1 - fg.a)) / a,
        g: (fg.g * fg.a + bg.g * bg.a * (1 - fg.a)) / a,
        b: (fg.b * fg.a + bg.b * bg.a * (1 - fg.a)) / a,
        a,
      };
    }

    function relLum({ r, g, b }) {
      const conv = (v) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
      };
      return 0.2126 * conv(r) + 0.7152 * conv(g) + 0.0722 * conv(b);
    }

    function contrastRatio(fg, bg) {
      const l1 = relLum(fg);
      const l2 = relLum(bg);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    }

    function getEffectiveBg(el) {
      const chain = [];
      let cur = el;
      while (cur && cur.nodeType === 1) {
        const bg = parseRgba(getComputedStyle(cur).backgroundColor);
        if (bg.a > 0) chain.unshift(bg);
        cur = cur.parentElement;
      }
      const isDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
      let acc = isDark ? { r: 23, g: 26, b: 23, a: 1 } : { r: 250, g: 250, b: 247, a: 1 };
      for (const layer of chain) {
        acc = composite(layer, acc);
      }
      return acc;
    }

    function isVisible(el) {
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) {
        return false;
      }
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    }

    function isClippedByScrollableAncestor(el) {
      let cur = el.parentElement;
      while (cur && cur !== document.body) {
        const st = getComputedStyle(cur);
        if (
          st.overflowX === "auto" ||
          st.overflowX === "scroll" ||
          st.overflowX === "hidden"
        ) {
          return true;
        }
        cur = cur.parentElement;
      }
      return false;
    }

    function describeEl(el) {
      const tag = el.tagName.toLowerCase();
      const cls =
        typeof el.className === "string" && el.className.trim()
          ? `.${el.className.trim().split(/\s+/).slice(0, 2).join(".")}`
          : "";
      const txt = (el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 30);
      return `${tag}${cls}${txt ? `("${txt}")` : ""}`;
    }

    // 1. Horizontal scroll
    const horizontalScrollPx = Math.max(0, document.documentElement.scrollWidth - vw);

    // 2. Elements overflowing viewport horizontally
    const overflowingElements = [];
    for (const el of document.querySelectorAll("body *")) {
      if (!isVisible(el)) continue;
      if (isClippedByScrollableAncestor(el)) continue;
      const rect = el.getBoundingClientRect();
      if (rect.right > vw + 2 || rect.left < -2) {
        overflowingElements.push({
          el: describeEl(el),
          left: Math.round(rect.left),
          right: Math.round(rect.right),
          vw,
        });
      }
    }

    // 3. Text overflowing container boxes
    const textOverflow = [];
    for (const el of document.querySelectorAll("h1,h2,h3,h4,p,a,button,span,li,td,th")) {
      if (!isVisible(el)) continue;
      if (el.closest("pre, code, table")) continue;
      const st = getComputedStyle(el);
      if (
        st.overflowX === "auto" ||
        st.overflowX === "scroll" ||
        st.textOverflow === "ellipsis" ||
        st.display === "inline"
      ) {
        continue;
      }
      if (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 3) {
        textOverflow.push({
          el: describeEl(el),
          scrollWidth: Math.round(el.scrollWidth),
          clientWidth: Math.round(el.clientWidth),
        });
      }
    }

    // 4. Tap targets < 44x44px
    const smallTapTargets = [];
    const inlineSmallLinks = [];
    for (const el of document.querySelectorAll(
      "a[href], button:not(:disabled), [role='button'], input[type='submit'], input[type='button']"
    )) {
      if (!isVisible(el)) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width < 43.5 || rect.height < 43.5) {
        const isInlineInProse =
          el.tagName === "A" &&
          Boolean(el.closest("p, li > p, .markdown-body p, .mobile-markdown-body p, .about-container p, .privacy-container p"));
        const info = {
          el: describeEl(el),
          w: Math.round(rect.width),
          h: Math.round(rect.height),
        };
        if (isInlineInProse) inlineSmallLinks.push(info);
        else smallTapTargets.push(info);
      }
    }

    // 5. Contrast ratio < 4.5:1
    const lowContrast = [];
    const seenContrast = new Set();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const text = (node.nodeValue || "").trim();
      if (!text) continue;
      const el = node.parentElement;
      if (!el || !isVisible(el)) continue;
      const st = getComputedStyle(el);
      const fg = parseRgba(st.color);
      const bg = getEffectiveBg(el);
      const blendedFg = fg.a < 1 ? composite(fg, bg) : fg;
      const ratio = contrastRatio(blendedFg, bg);
      if (ratio < 4.5) {
        const key = `${describeEl(el)}|${st.color}|${Math.round(bg.r)},${Math.round(bg.g)},${Math.round(bg.b)}`;
        if (!seenContrast.has(key)) {
          seenContrast.add(key);
          lowContrast.push({
            el: describeEl(el),
            ratio: Number(ratio.toFixed(2)),
            fg: st.color,
            bg: `rgb(${Math.round(bg.r)}, ${Math.round(bg.g)}, ${Math.round(bg.b)})`,
          });
        }
      }
    }

    // 6. Fixed / sticky elements overlapping visible headings or body text (at landing & after scroll)
    const fixedOverlaps = [];
    const seenOverlap = new Set();

    function collectFixedOverlaps(scrollLabel) {
      const vh = window.innerHeight;
      const fixedEls = [];
      for (const el of document.querySelectorAll("*")) {
        if (!isVisible(el)) continue;
        const st = getComputedStyle(el);
        if (st.position !== "fixed" && st.position !== "sticky") continue;
        if (st.pointerEvents === "none") continue;
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;
        // Skip full-viewport modal backdrops
        if (rect.width >= vw * 0.9 && rect.height >= vh * 0.9) continue;
        fixedEls.push({ el, rect, pos: st.position });
      }
      if (fixedEls.length === 0) return;

      const textTargets = document.querySelectorAll(
        "h1, h2, h3, h4, p, li, td, th, blockquote, pre"
      );
      for (const target of textTargets) {
        if (!isVisible(target)) continue;
        for (const f of fixedEls) {
          if (f.el === target || f.el.contains(target) || target.contains(f.el)) continue;
          const tRect = target.getBoundingClientRect();
          if (tRect.bottom <= 0 || tRect.top >= vh) continue;
          const quickW = Math.min(f.rect.right, tRect.right) - Math.max(f.rect.left, tRect.left);
          const quickH = Math.min(f.rect.bottom, tRect.bottom) - Math.max(f.rect.top, tRect.top);
          if (quickW <= 4 || quickH <= 4) continue;

          // Verify actual rendered text glyph rects overlap the fixed/sticky element
          let glyphOverlap = false;
          const tw = document.createTreeWalker(target, NodeFilter.SHOW_TEXT);
          let tn;
          while ((tn = tw.nextNode())) {
            if (!(tn.nodeValue || "").trim()) continue;
            const range = document.createRange();
            range.selectNodeContents(tn);
            for (const r of range.getClientRects()) {
              const ow = Math.min(f.rect.right, r.right) - Math.max(f.rect.left, r.left);
              const oh = Math.min(f.rect.bottom, r.bottom) - Math.max(f.rect.top, r.top);
              if (ow > 4 && oh > 4) {
                glyphOverlap = true;
                break;
              }
            }
            if (glyphOverlap) break;
          }
          if (glyphOverlap) {
            const key = `${scrollLabel}|${describeEl(f.el)}|${describeEl(target)}`;
            if (!seenOverlap.has(key)) {
              seenOverlap.add(key);
              fixedOverlaps.push({
                at: scrollLabel,
                fixed: describeEl(f.el),
                target: describeEl(target),
              });
            }
          }
        }
      }
    }

    const origScrollY = window.scrollY;
    collectFixedOverlaps("landing");
    if (document.documentElement.scrollHeight > window.innerHeight + 100) {
      window.scrollTo(0, 240);
      collectFixedOverlaps("scrolled-240px");
      window.scrollTo(0, origScrollY);
    }

    return {
      horizontalScrollPx,
      overflowingCount: overflowingElements.length,
      overflowingSample: overflowingElements.slice(0, 5),
      textOverflowCount: textOverflow.length,
      textOverflowSample: textOverflow.slice(0, 5),
      smallTapTargetCount: smallTapTargets.length,
      smallTapTargetSample: smallTapTargets.slice(0, 10),
      inlineSmallLinkCount: inlineSmallLinks.length,
      lowContrastCount: lowContrast.length,
      lowContrastSample: lowContrast.slice(0, 10),
      fixedOverlapCount: fixedOverlaps.length,
      fixedOverlapSample: fixedOverlaps.slice(0, 10),
    };
  });
}

async function main() {
  const args = parseArgs(process.argv);
  const playwright = resolvePlaywright();
  const executablePath = resolveChromeExecutable();
  const shotDir = path.join(args.outDir, args.phase);
  fs.mkdirSync(shotDir, { recursive: true });

  const srv = await setupMockServer();
  const browser = await playwright.chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
    args: ["--no-sandbox", "--disable-gpu"],
  });

  const report = {
    phase: args.phase,
    generatedAt: new Date().toISOString(),
    entries: [],
    totals: {
      horizontalScrollPages: 0,
      overflowingElements: 0,
      textOverflow: 0,
      smallTapTargets: 0,
      inlineSmallLinks: 0,
      lowContrast: 0,
      fixedOverlaps: 0,
    },
  };

  try {
    for (const vp of VIEWPORTS) {
      for (const theme of THEMES) {
        const context = await browser.newContext({
          viewport: { width: vp.width, height: vp.height },
          colorScheme: theme,
        });

        // 外部広告・同意バナー等を遮断し、決定的な撮影・計測にする
        await context.route("**/*", async (route) => {
          const url = route.request().url();
          if (
            url.includes("googlesyndication.com") ||
            url.includes("cookiebot.com") ||
            url.includes("doubleclick.net") ||
            url.includes("google-analytics.com")
          ) {
            return route.abort();
          }
          // 本番 api.kosodatenikki.jp 参照（VITE_API_BASE_URL がビルドに埋め込まれる場合）をローカルモックへリライト
          if (url.startsWith("https://api.kosodatenikki.jp/")) {
            const rewritten = url.replace("https://api.kosodatenikki.jp", srv.baseUrl);
            try {
              const req = route.request();
              const headers = { ...req.headers() };
              delete headers.host;
              const resp = await fetch(rewritten, {
                method: req.method(),
                headers,
                body:
                  req.method() !== "GET" && req.method() !== "HEAD"
                    ? req.postDataBuffer()
                    : undefined,
              });
              const body = Buffer.from(await resp.arrayBuffer());
              return route.fulfill({
                status: resp.status,
                contentType: resp.headers.get("content-type") || undefined,
                body,
              });
            } catch {
              return route.abort();
            }
          }
          return route.continue();
        });

        const page = await context.newPage();

        for (const target of PAGES) {
          if (target.auth) {
            await page.addInitScript((token) => {
              window.localStorage.setItem("admin_token", token);
            }, srv.adminToken);
          }

          await page.goto(`${srv.baseUrl}${target.path}`, {
            waitUntil: "networkidle",
            timeout: 20000,
          });
          await page.waitForTimeout(400);

          const checks = await runMechanicalChecks(page);
          const shotName = `${target.name}_${vp.name}_${theme}.png`;
          await page.screenshot({
            path: path.join(shotDir, shotName),
            fullPage: true,
          });

          report.entries.push({
            page: target.name,
            viewport: vp.name,
            theme,
            screenshot: shotName,
            ...checks,
          });

          if (checks.horizontalScrollPx > 0) report.totals.horizontalScrollPages += 1;
          report.totals.overflowingElements += checks.overflowingCount;
          report.totals.textOverflow += checks.textOverflowCount;
          report.totals.smallTapTargets += checks.smallTapTargetCount;
          report.totals.inlineSmallLinks += checks.inlineSmallLinkCount;
          report.totals.lowContrast += checks.lowContrastCount;
          report.totals.fixedOverlaps += checks.fixedOverlapCount;
        }

        await context.close();
      }
    }

    const reportPath = path.join(args.outDir, `audit_${args.phase}.json`);
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), "utf8");
    console.log(`[${args.phase}] Audit complete -> ${reportPath}`);
    console.log(`[${args.phase}] Totals:`, JSON.stringify(report.totals));
  } finally {
    await browser.close();
    await srv.close();
  }
}

main().catch((err) => {
  console.error("DESIGN AUDIT FAILED:", err);
  process.exit(1);
});
