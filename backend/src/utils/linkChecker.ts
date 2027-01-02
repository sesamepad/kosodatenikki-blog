import fs from "fs/promises";
import path from "path";
import { execute, executeWithResult, fetchAll, fetchOne } from "../db";
import { ensureLinkCheckTables } from "../db/migrations";
import { formatJstIso, parseJstDateTimeInput } from "./scheduledPosts";
import { getApiPublicUrl, getPostsBaseDir, getSiteUrl } from "./ssrHtml";

export const LINK_CHECK_USER_AGENT =
  "KosodatenikkiLinkChecker/1.0 (+https://kosodatenikki.jp/about)";

export const LINK_CHECK_DEFAULTS = {
  concurrency: 2,
  perHostIntervalMs: 1000,
  globalIntervalMs: 200,
  timeoutMs: 10000,
  maxRetries: 1,
  retryDelayMs: 1500,
  maxRedirects: 5,
  maxRunsRetention: 12,
  staleRunMinutes: 30,
} as const;

export type LinkCheckType =
  | "external_link"
  | "internal_link"
  | "external_image"
  | "local_image"
  | "cover_image";

export type LinkCheckIssueStatus = "broken" | "warning";

export type LinkCheckOutcome =
  | { status: "ok"; httpStatus: number | null }
  | {
      status: LinkCheckIssueStatus;
      httpStatus: number | null;
      reason: string;
    };

export type ExtractedTarget = {
  checkType: Exclude<LinkCheckType, "cover_image">;
  targetUrl: string;
};

export type LinkCheckRunOptions = {
  triggerType: "scheduled" | "manual";
  concurrency?: number;
  perHostIntervalMs?: number;
  globalIntervalMs?: number;
  timeoutMs?: number;
  maxRetries?: number;
  retryDelayMs?: number;
  maxRedirects?: number;
  allowPrivateHosts?: boolean;
  existingRunId?: number;
};

export type LinkCheckRunSummary = {
  id: number;
  triggerType: string;
  status: string;
  startedAt: string;
  finishedAt: string | null;
  postsChecked: number;
  totalItems: number;
  okCount: number;
  brokenCount: number;
  warningCount: number;
  errorMessage: string | null;
};

const LOCAL_IMAGE_FILENAME_REGEX =
  /^[^/\\]+\.(jpe?g|png|gif|webp|avif|svg)$/i;

const KNOWN_STATIC_INTERNAL_PATHS = new Set([
  "/",
  "/about",
  "/contact",
  "/privacy",
  "/search",
  "/feed.xml",
  "/sitemap.xml",
  "/robots.txt",
  "/ads.txt",
]);

const HEAD_FALLBACK_STATUSES = new Set([400, 403, 405, 406, 501]);
const WARNING_HTTP_STATUSES = new Set([401, 403, 429, 999]);

let activeInProcessRun = false;

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function stripCodeFromMarkdown(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const kept: string[] = [];
  let activeFence: { char: string; len: number } | null = null;

  for (const line of lines) {
    const trimmedRight = line.replace(/\s+$/, "");
    const fenceMatch = trimmedRight.match(/^ {0,3}(`{3,}|~{3,})/);
    if (fenceMatch) {
      const char = fenceMatch[1][0];
      const len = fenceMatch[1].length;
      if (!activeFence) {
        activeFence = { char, len };
        continue;
      }
      if (
        activeFence.char === char &&
        len >= activeFence.len &&
        trimmedRight.replace(/^ {0,3}/, "").slice(len).trim() === ""
      ) {
        activeFence = null;
        continue;
      }
    }
    if (activeFence) continue;

    // インラインコード（`...`）も除去してサンプルURLの誤検知を防止
    kept.push(line.replace(/`[^`]*`/g, ""));
  }

  return kept.join("\n");
}

function cleanExtractedUrl(raw: string): string {
  let cleaned = raw.trim();
  if (cleaned.startsWith("<") && cleaned.endsWith(">")) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  // Markdown のタイトル付き記法: (https://example.com "title")
  const spaceIdx = cleaned.search(/\s/);
  if (spaceIdx > 0) {
    cleaned = cleaned.slice(0, spaceIdx);
  }
  return cleaned.trim();
}

function isIgnorableUrl(url: string): boolean {
  if (!url) return true;
  if (url.startsWith("#")) return true;
  const lower = url.toLowerCase();
  return (
    lower.startsWith("mailto:") ||
    lower.startsWith("tel:") ||
    lower.startsWith("javascript:") ||
    lower.startsWith("data:")
  );
}

function classifyUrl(
  rawUrl: string,
  isImage: boolean,
  siteOrigin: string,
  apiOrigin: string
): ExtractedTarget | null {
  const url = cleanExtractedUrl(rawUrl);
  if (isIgnorableUrl(url)) return null;

  if (isImage) {
    if (LOCAL_IMAGE_FILENAME_REGEX.test(url)) {
      return { checkType: "local_image", targetUrl: url };
    }
    if (url.startsWith("/images/")) {
      return { checkType: "local_image", targetUrl: url };
    }
    try {
      const parsed = new URL(url);
      if (
        (parsed.origin === apiOrigin || parsed.origin === siteOrigin) &&
        parsed.pathname.startsWith("/images/")
      ) {
        return { checkType: "local_image", targetUrl: url };
      }
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return { checkType: "external_image", targetUrl: parsed.toString() };
      }
      return null;
    } catch {
      if (url.startsWith("/")) {
        return { checkType: "local_image", targetUrl: url };
      }
      return { checkType: "local_image", targetUrl: url };
    }
  }

  // リンク判定
  if (url.startsWith("/") && !url.startsWith("//")) {
    return { checkType: "internal_link", targetUrl: url };
  }

  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    if (parsed.origin === siteOrigin) {
      return { checkType: "internal_link", targetUrl: parsed.toString() };
    }
    return { checkType: "external_link", targetUrl: parsed.toString() };
  } catch {
    return null;
  }
}

/**
 * 記事 Markdown からコードブロック・インラインコードを除外してリンクと画像を抽出する。
 */
export function extractTargetsFromMarkdown(
  markdown: string,
  siteUrl: string = getSiteUrl(),
  apiPublicUrl: string = getApiPublicUrl()
): ExtractedTarget[] {
  const cleaned = stripCodeFromMarkdown(markdown);
  let siteOrigin = "https://kosodatenikki.jp";
  let apiOrigin = "https://api.kosodatenikki.jp";
  try {
    siteOrigin = new URL(siteUrl).origin;
  } catch {
    // fallback
  }
  try {
    apiOrigin = new URL(apiPublicUrl).origin;
  } catch {
    // fallback
  }

  const results: ExtractedTarget[] = [];
  const seen = new Set<string>();

  const pushTarget = (target: ExtractedTarget | null) => {
    if (!target) return;
    const key = `${target.checkType}::${target.targetUrl}`;
    if (seen.has(key)) return;
    seen.add(key);
    results.push(target);
  };

  // 1. Markdown 画像 ![alt](url)
  const mdImgRegex = /!\[[^\]]*\]\(([^)]+)\)/g;
  for (const match of cleaned.matchAll(mdImgRegex)) {
    pushTarget(classifyUrl(match[1], true, siteOrigin, apiOrigin));
  }

  // 2. Markdown リンク [text](url)（直前が ! でないもの）
  const mdLinkRegex = /(?<!!)\[[^\]]*\]\(([^)]+)\)/g;
  for (const match of cleaned.matchAll(mdLinkRegex)) {
    pushTarget(classifyUrl(match[1], false, siteOrigin, apiOrigin));
  }

  // 3. オートリンク <https://...>
  const autoLinkRegex = /<(https?:\/\/[^>\s]+)>/gi;
  for (const match of cleaned.matchAll(autoLinkRegex)) {
    pushTarget(classifyUrl(match[1], false, siteOrigin, apiOrigin));
  }

  // 4. HTML <img src="...">
  const htmlImgRegex = /<img\b[^>]*?\bsrc=["']([^"']+)["'][^>]*>/gi;
  for (const match of cleaned.matchAll(htmlImgRegex)) {
    pushTarget(classifyUrl(match[1], true, siteOrigin, apiOrigin));
  }

  // 5. HTML <a href="...">
  const htmlLinkRegex = /<a\b[^>]*?\bhref=["']([^"']+)["'][^>]*>/gi;
  for (const match of cleaned.matchAll(htmlLinkRegex)) {
    pushTarget(classifyUrl(match[1], false, siteOrigin, apiOrigin));
  }

  return results;
}

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    lower === "localhost" ||
    lower === "::1" ||
    lower.endsWith(".localhost") ||
    lower.endsWith(".local")
  ) {
    return true;
  }
  const ipv4Match = lower.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
  }
  return false;
}

async function checkLocalImageFile(
  postId: number,
  targetUrl: string
): Promise<LinkCheckOutcome> {
  const postsBase = path.resolve(getPostsBaseDir());
  let targetPostId = String(postId);
  let filename = targetUrl;

  if (targetUrl.startsWith("http://") || targetUrl.startsWith("https://")) {
    try {
      const parsed = new URL(targetUrl);
      const m = parsed.pathname.match(/^\/images\/(\d+)\/([^/]+)$/);
      if (!m) {
        return {
          status: "broken",
          httpStatus: null,
          reason: "自サイト画像パス形式が不正です",
        };
      }
      targetPostId = m[1];
      filename = decodeURIComponent(m[2]);
    } catch {
      return {
        status: "broken",
        httpStatus: null,
        reason: "画像URLの解析に失敗しました",
      };
    }
  } else if (targetUrl.startsWith("/images/")) {
    const m = targetUrl.match(/^\/images\/(\d+)\/([^/?#]+)$/);
    if (!m) {
      return {
        status: "broken",
        httpStatus: null,
        reason: "自サイト画像パス形式が不正です",
      };
    }
    targetPostId = m[1];
    filename = decodeURIComponent(m[2]);
  } else if (targetUrl.startsWith("/")) {
    return {
      status: "broken",
      httpStatus: null,
      reason: "ローカル画像パスが見つかりません",
    };
  }

  const postDir = path.resolve(postsBase, targetPostId);
  const fullPath = path.resolve(postDir, filename);
  if (!fullPath.startsWith(`${postDir}${path.sep}`)) {
    return {
      status: "broken",
      httpStatus: null,
      reason: "不正なローカル画像パスです",
    };
  }

  try {
    const stat = await fs.stat(fullPath);
    if (!stat.isFile() || stat.size === 0) {
      return {
        status: "broken",
        httpStatus: null,
        reason: "ローカル画像ファイルが空または破損しています",
      };
    }
    return { status: "ok", httpStatus: null };
  } catch {
    return {
      status: "broken",
      httpStatus: null,
      reason: "ローカル画像ファイルが存在しません",
    };
  }
}

type InternalLookupSets = {
  releasedPostIds: Set<number>;
  categoryNames: Set<string>;
  tagNames: Set<string>;
};

async function checkInternalLink(
  postId: number,
  targetUrl: string,
  lookup: InternalLookupSets
): Promise<LinkCheckOutcome> {
  let pathname = targetUrl;
  try {
    if (targetUrl.startsWith("http://") || targetUrl.startsWith("https://")) {
      pathname = new URL(targetUrl).pathname;
    } else {
      pathname = new URL(targetUrl, "https://kosodatenikki.jp").pathname;
    }
  } catch {
    return {
      status: "broken",
      httpStatus: null,
      reason: "内部リンクURLの解析に失敗しました",
    };
  }

  const normalizedPath =
    pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;

  if (KNOWN_STATIC_INTERNAL_PATHS.has(normalizedPath)) {
    return { status: "ok", httpStatus: null };
  }

  // /images/:id/:file
  if (normalizedPath.startsWith("/images/")) {
    return checkLocalImageFile(postId, normalizedPath);
  }

  // /post/:id または /post/:category/:id
  const postWithCatMatch = normalizedPath.match(/^\/post\/[^/]+\/(\d+)$/);
  const postOnlyMatch = normalizedPath.match(/^\/post\/(\d+)$/);
  const matchedPostIdStr = postWithCatMatch?.[1] ?? postOnlyMatch?.[1];
  if (matchedPostIdStr) {
    const targetPostId = Number(matchedPostIdStr);
    if (lookup.releasedPostIds.has(targetPostId)) {
      return { status: "ok", httpStatus: null };
    }
    return {
      status: "broken",
      httpStatus: 404,
      reason: `リンク先記事（ID: ${targetPostId}）が公開されていないか存在しません`,
    };
  }

  // /category/:name
  const catMatch = normalizedPath.match(/^\/category\/([^/]+)$/);
  if (catMatch) {
    let catName = catMatch[1];
    try {
      catName = decodeURIComponent(catMatch[1]);
    } catch {
      // keep raw
    }
    if (lookup.categoryNames.has(catName)) {
      return { status: "ok", httpStatus: null };
    }
    return {
      status: "broken",
      httpStatus: 404,
      reason: `カテゴリ「${catName}」が存在しません`,
    };
  }

  // /tags/:name
  const tagMatch = normalizedPath.match(/^\/tags\/([^/]+)$/);
  if (tagMatch) {
    let tagName = tagMatch[1];
    try {
      tagName = decodeURIComponent(tagMatch[1]);
    } catch {
      // keep raw
    }
    if (lookup.tagNames.has(tagName)) {
      return { status: "ok", httpStatus: null };
    }
    return {
      status: "broken",
      httpStatus: 404,
      reason: `タグ「#${tagName}」が存在しません`,
    };
  }

  return {
    status: "broken",
    httpStatus: 404,
    reason: `サイト内に存在しないパスです（${normalizedPath}）`,
  };
}

class PoliteRateLimiter {
  private readonly hostLastAt = new Map<string, number>();
  private readonly hostChains = new Map<string, Promise<void>>();
  private globalLastAt = 0;

  constructor(
    private readonly perHostIntervalMs: number,
    private readonly globalIntervalMs: number
  ) {}

  async schedule<T>(host: string, task: () => Promise<T>): Promise<T> {
    const prev = this.hostChains.get(host) ?? Promise.resolve();
    let releaseCurrent!: () => void;
    const currentLock = new Promise<void>((resolve) => {
      releaseCurrent = resolve;
    });
    const chained = prev.then(() => currentLock);
    this.hostChains.set(host, chained);

    await prev;
    try {
      const now = Date.now();
      const hostLast = this.hostLastAt.get(host) ?? 0;
      const waitForHost = Math.max(0, hostLast + this.perHostIntervalMs - now);
      const waitForGlobal = Math.max(
        0,
        this.globalLastAt + this.globalIntervalMs - now
      );
      const waitMs = Math.max(waitForHost, waitForGlobal);
      if (waitMs > 0) {
        await sleep(waitMs);
      }
      const startStamp = Date.now();
      this.hostLastAt.set(host, startStamp);
      this.globalLastAt = startStamp;
      return await task();
    } finally {
      releaseCurrent();
      if (this.hostChains.get(host) === chained) {
        this.hostChains.delete(host);
      }
    }
  }
}

async function fetchOnceWithManualRedirects(
  initialUrl: string,
  method: "HEAD" | "GET",
  limiter: PoliteRateLimiter,
  timeoutMs: number,
  maxRedirects: number,
  allowPrivateHosts: boolean
): Promise<{ status: number; statusText: string }> {
  let currentUrl = initialUrl;

  for (let hops = 0; hops <= maxRedirects; hops += 1) {
    const parsed = new URL(currentUrl);
    if (!allowPrivateHosts && isPrivateOrLoopbackHost(parsed.hostname)) {
      throw new Error("PRIVATE_HOST_BLOCKED");
    }

    const hopHost = parsed.host.toLowerCase();
    const response = await limiter.schedule(hopHost, async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        return await fetch(currentUrl, {
          method,
          redirect: "manual",
          signal: controller.signal,
          headers: {
            "User-Agent": LINK_CHECK_USER_AGENT,
            Accept:
              method === "GET"
                ? "text/html,application/xhtml+xml,image/*,*/*;q=0.8"
                : "*/*",
          },
        });
      } finally {
        clearTimeout(timer);
      }
    });

    // レスポンスボディは読まずに即破棄（帯域節約）
    try {
      await response.body?.cancel();
    } catch {
      // ignore
    }

    if (
      response.status === 301 ||
      response.status === 302 ||
      response.status === 303 ||
      response.status === 307 ||
      response.status === 308
    ) {
      const location = response.headers.get("location");
      if (!location) {
        return {
          status: response.status,
          statusText: "Redirect without Location header",
        };
      }
      if (hops === maxRedirects) {
        throw new Error("TOO_MANY_REDIRECTS");
      }
      currentUrl = new URL(location, currentUrl).toString();
      continue;
    }

    return { status: response.status, statusText: response.statusText };
  }

  throw new Error("TOO_MANY_REDIRECTS");
}

function classifyHttpStatus(
  status: number,
  statusText: string
): LinkCheckOutcome {
  if (status >= 200 && status < 300) {
    return { status: "ok", httpStatus: status };
  }
  if (WARNING_HTTP_STATUSES.has(status)) {
    return {
      status: "warning",
      httpStatus: status,
      reason: `HTTP ${status}（ボット対策等で自動アクセスが制限されている可能性があります・要確認）`,
    };
  }
  return {
    status: "broken",
    httpStatus: status,
    reason: `HTTP ${status}${statusText ? ` ${statusText}` : ""}`,
  };
}

async function checkExternalUrl(
  url: string,
  limiter: PoliteRateLimiter,
  cfg: {
    timeoutMs: number;
    maxRetries: number;
    retryDelayMs: number;
    maxRedirects: number;
    allowPrivateHosts: boolean;
  }
): Promise<LinkCheckOutcome> {
  try {
    const parsed = new URL(url);
    if (!cfg.allowPrivateHosts && isPrivateOrLoopbackHost(parsed.hostname)) {
      return {
        status: "warning",
        httpStatus: null,
        reason: "ローカル／プライベートIP宛URLのためチェックをスキップしました",
      };
    }
  } catch {
    return {
      status: "broken",
      httpStatus: null,
      reason: "URL形式が不正です",
    };
  }

  const maxAttempts = cfg.maxRetries + 1;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const headRes = await fetchOnceWithManualRedirects(
        url,
        "HEAD",
        limiter,
        cfg.timeoutMs,
        cfg.maxRedirects,
        cfg.allowPrivateHosts
      );

      let finalRes = headRes;
      if (HEAD_FALLBACK_STATUSES.has(headRes.status)) {
        finalRes = await fetchOnceWithManualRedirects(
          url,
          "GET",
          limiter,
          cfg.timeoutMs,
          cfg.maxRedirects,
          cfg.allowPrivateHosts
        );
      }

      // 5xx は一時障害の可能性があるためリトライ対象
      if (finalRes.status >= 500 && attempt < maxAttempts) {
        await sleep(cfg.retryDelayMs);
        continue;
      }

      return classifyHttpStatus(finalRes.status, finalRes.statusText);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      if (message === "PRIVATE_HOST_BLOCKED") {
        return {
          status: "warning",
          httpStatus: null,
          reason:
            "リダイレクト先がプライベートIPのためチェックを中断しました（要確認）",
        };
      }
      if (message === "TOO_MANY_REDIRECTS") {
        return {
          status: "broken",
          httpStatus: null,
          reason: `リダイレクト回数が上限（${cfg.maxRedirects}回）を超過しました`,
        };
      }

      if (attempt < maxAttempts) {
        await sleep(cfg.retryDelayMs);
        continue;
      }

      const isTimeout =
        err instanceof Error &&
        (err.name === "AbortError" || message.toLowerCase().includes("abort"));
      return {
        status: "broken",
        httpStatus: null,
        reason: isTimeout
          ? `タイムアウト（${Math.round(cfg.timeoutMs / 1000)}秒以内に応答なし）`
          : `接続エラー（${message.slice(0, 120)}）`,
      };
    }
  }

  return {
    status: "broken",
    httpStatus: null,
    reason: "外部URLの確認に失敗しました",
  };
}

async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<void>
): Promise<void> {
  const limit = Math.max(1, Math.min(concurrency, items.length || 1));
  let cursor = 0;

  const runners = Array.from({ length: limit }, async () => {
    while (cursor < items.length) {
      const idx = cursor;
      cursor += 1;
      await worker(items[idx]);
    }
  });

  await Promise.all(runners);
}

type DbRunRow = {
  ID: number;
  TRIGGER_TYPE: string;
  STATUS: string;
  STARTED_AT: string;
  FINISHED_AT: string | null;
  POSTS_CHECKED: number;
  TOTAL_ITEMS: number;
  OK_COUNT: number;
  BROKEN_COUNT: number;
  WARNING_COUNT: number;
  ERROR_MESSAGE: string | null;
};

function mapRunRow(row: DbRunRow): LinkCheckRunSummary {
  return {
    id: row.ID,
    triggerType: row.TRIGGER_TYPE,
    status: row.STATUS,
    startedAt: row.STARTED_AT,
    finishedAt: row.FINISHED_AT,
    postsChecked: row.POSTS_CHECKED,
    totalItems: row.TOTAL_ITEMS,
    okCount: row.OK_COUNT,
    brokenCount: row.BROKEN_COUNT,
    warningCount: row.WARNING_COUNT,
    errorMessage: row.ERROR_MESSAGE,
  };
}

async function cleanupStaleRunningRuns(now: Date = new Date()): Promise<void> {
  await ensureLinkCheckTables();
  const runningRows = await fetchAll<{ ID: number; STARTED_AT: string }>(
    "SELECT ID, STARTED_AT FROM LINK_CHECK_RUNS WHERE STATUS = 'running'"
  );
  const staleThresholdMs = LINK_CHECK_DEFAULTS.staleRunMinutes * 60 * 1000;
  const nowIso = formatJstIso(now);

  for (const row of runningRows) {
    const parsed = parseJstDateTimeInput(row.STARTED_AT);
    const elapsedMs = parsed ? now.getTime() - parsed.epochMs : staleThresholdMs + 1;
    if (elapsedMs > staleThresholdMs) {
      await execute(
        `
        UPDATE LINK_CHECK_RUNS
        SET STATUS = 'failed',
            FINISHED_AT = ?,
            ERROR_MESSAGE = '前回の実行がタイムアウトまたは異常終了しました'
        WHERE ID = ? AND STATUS = 'running'
        `,
        [nowIso, row.ID]
      );
    }
  }
}

export async function isLinkCheckRunning(): Promise<boolean> {
  if (activeInProcessRun) return true;
  await cleanupStaleRunningRuns();
  const row = await fetchOne<{ ID: number }>(
    "SELECT ID FROM LINK_CHECK_RUNS WHERE STATUS = 'running' LIMIT 1"
  );
  return Boolean(row);
}

export async function reserveLinkCheckRun(
  triggerType: "scheduled" | "manual"
): Promise<{ ok: true; runId: number } | { ok: false }> {
  if (activeInProcessRun) {
    return { ok: false };
  }
  await cleanupStaleRunningRuns();
  const existing = await fetchOne<{ ID: number }>(
    "SELECT ID FROM LINK_CHECK_RUNS WHERE STATUS = 'running' LIMIT 1"
  );
  if (existing) {
    return { ok: false };
  }

  const startedAt = formatJstIso();
  const inserted = await executeWithResult(
    `
    INSERT INTO LINK_CHECK_RUNS (
      TRIGGER_TYPE, STATUS, STARTED_AT
    ) VALUES (?, 'running', ?)
    `,
    [triggerType, startedAt]
  );

  return { ok: true, runId: Number(inserted.lastID ?? 0) };
}

async function pruneOldLinkCheckRuns(maxKeep: number): Promise<void> {
  const oldRuns = await fetchAll<{ ID: number }>(
    `
    SELECT ID
    FROM LINK_CHECK_RUNS
    WHERE STATUS != 'running'
    ORDER BY ID DESC
    LIMIT -1 OFFSET ?
    `,
    [maxKeep]
  );

  for (const run of oldRuns) {
    await execute("DELETE FROM LINK_CHECK_RESULTS WHERE RUN_ID = ?", [run.ID]);
    await execute("DELETE FROM LINK_CHECK_RUNS WHERE ID = ?", [run.ID]);
  }
}

type ReleasedPostRow = {
  ID: number;
  TITLE: string;
};

/**
 * 公開記事（STATUS = 'released'）内のリンク・画像の到達性をチェックし、
 * 問題（broken）および要確認（warning）の結果のみを DB へ保存する。
 * 個別のチェック失敗で全体が停止しないよう例外を捕捉して結果に記録する。
 */
export async function runLinkCheck(
  options: LinkCheckRunOptions
): Promise<LinkCheckRunSummary> {
  await ensureLinkCheckTables();

  let runId = options.existingRunId;
  if (!runId) {
    const reserved = await reserveLinkCheckRun(options.triggerType);
    if (!reserved.ok) {
      throw new Error("LINK_CHECK_ALREADY_RUNNING");
    }
    runId = reserved.runId;
  }

  activeInProcessRun = true;

  const cfg = {
    concurrency: options.concurrency ?? LINK_CHECK_DEFAULTS.concurrency,
    perHostIntervalMs:
      options.perHostIntervalMs ?? LINK_CHECK_DEFAULTS.perHostIntervalMs,
    globalIntervalMs:
      options.globalIntervalMs ?? LINK_CHECK_DEFAULTS.globalIntervalMs,
    timeoutMs: options.timeoutMs ?? LINK_CHECK_DEFAULTS.timeoutMs,
    maxRetries: options.maxRetries ?? LINK_CHECK_DEFAULTS.maxRetries,
    retryDelayMs: options.retryDelayMs ?? LINK_CHECK_DEFAULTS.retryDelayMs,
    maxRedirects: options.maxRedirects ?? LINK_CHECK_DEFAULTS.maxRedirects,
    allowPrivateHosts: options.allowPrivateHosts ?? false,
  };

  try {
    const releasedPosts = await fetchAll<ReleasedPostRow>(
      `
      SELECT ID, TITLE
      FROM POSTS
      WHERE STATUS = 'released'
      ORDER BY ID ASC
      `
    );

    const [categories, tags] = await Promise.all([
      fetchAll<{ NAME: string }>(`
        SELECT DISTINCT c.NAME
        FROM CATEGORIES c
        JOIN POSTS p
          ON p.CATEGORY_ID = c.ID
        WHERE p.STATUS = 'released'
      `),
      fetchAll<{ NAME: string }>("SELECT NAME FROM TAGS"),
    ]);

    const lookup: InternalLookupSets = {
      releasedPostIds: new Set(releasedPosts.map((p) => p.ID)),
      categoryNames: new Set(categories.map((c) => c.NAME)),
      tagNames: new Set(tags.map((t) => t.NAME)),
    };

    type PendingItem = {
      postId: number;
      postTitle: string;
      checkType: LinkCheckType;
      targetUrl: string;
    };

    const localItems: PendingItem[] = [];
    const externalItems: PendingItem[] = [];
    const postsBase = path.resolve(getPostsBaseDir());

    for (const post of releasedPosts) {
      const mdPath = path.resolve(postsBase, String(post.ID), `${post.ID}.md`);
      let markdown = "";
      try {
        markdown = await fs.readFile(mdPath, "utf8");
      } catch {
        // Markdown ファイル欠落自体は警告対象にせず続行（画像・リンク抽出は空）
      }

      // cover.jpg は任意（未設定時は自動OGP画像のため欠落扱いにしない）。
      // 存在する場合のみ 0 バイト破損ファイルでないかをチェックする。
      const coverPath = path.resolve(postsBase, String(post.ID), "cover.jpg");
      try {
        const stat = await fs.stat(coverPath);
        if (stat.isFile()) {
          localItems.push({
            postId: post.ID,
            postTitle: post.TITLE,
            checkType: "cover_image",
            targetUrl: "cover.jpg",
          });
        }
      } catch {
        // cover.jpg 未設定は正常仕様
      }

      const extracted = extractTargetsFromMarkdown(markdown);
      for (const item of extracted) {
        const pending: PendingItem = {
          postId: post.ID,
          postTitle: post.TITLE,
          checkType: item.checkType,
          targetUrl: item.targetUrl,
        };
        if (
          item.checkType === "external_link" ||
          item.checkType === "external_image"
        ) {
          externalItems.push(pending);
        } else {
          localItems.push(pending);
        }
      }
    }

    let okCount = 0;
    let brokenCount = 0;
    let warningCount = 0;

    type RecordedIssue = {
      postId: number;
      postTitle: string;
      checkType: LinkCheckType;
      targetUrl: string;
      resultStatus: LinkCheckIssueStatus;
      httpStatus: number | null;
      reason: string;
      checkedAt: string;
    };
    const issues: RecordedIssue[] = [];

    const recordOutcome = (item: PendingItem, outcome: LinkCheckOutcome) => {
      if (outcome.status === "ok") {
        okCount += 1;
      } else {
        if (outcome.status === "broken") brokenCount += 1;
        else warningCount += 1;
        issues.push({
          postId: item.postId,
          postTitle: item.postTitle,
          checkType: item.checkType,
          targetUrl: item.targetUrl,
          resultStatus: outcome.status,
          httpStatus: outcome.httpStatus,
          reason: outcome.reason,
          checkedAt: formatJstIso(),
        });
      }
    };

    // 1. ローカル画像・アイキャッチ・内部リンクを自サイト内実在確認でチェック（HTTPアクセスなし）
    for (const item of localItems) {
      let outcome: LinkCheckOutcome;
      if (item.checkType === "internal_link") {
        outcome = await checkInternalLink(item.postId, item.targetUrl, lookup);
      } else {
        outcome = await checkLocalImageFile(item.postId, item.targetUrl);
      }
      recordOutcome(item, outcome);
    }

    // 2. 外部リンク・外部画像をユニーク URL 単位でキャッシュしながら丁寧にチェック
    const uniqueExternalUrls = Array.from(
      new Set(externalItems.map((i) => i.targetUrl))
    );
    const externalOutcomeCache = new Map<string, LinkCheckOutcome>();
    const limiter = new PoliteRateLimiter(
      cfg.perHostIntervalMs,
      cfg.globalIntervalMs
    );

    await runWithConcurrency(
      uniqueExternalUrls,
      cfg.concurrency,
      async (url) => {
        const outcome = await checkExternalUrl(url, limiter, cfg);
        externalOutcomeCache.set(url, outcome);
      }
    );

    for (const item of externalItems) {
      const outcome = externalOutcomeCache.get(item.targetUrl) ?? {
        status: "broken" as const,
        httpStatus: null,
        reason: "チェック結果を取得できませんでした",
      };
      recordOutcome(item, outcome);
    }

    // 問題・要確認のみ DB に保存（正常項目は保存しない）
    for (const issue of issues) {
      await execute(
        `
        INSERT INTO LINK_CHECK_RESULTS (
          RUN_ID, POST_ID, POST_TITLE, CHECK_TYPE, TARGET_URL,
          RESULT_STATUS, HTTP_STATUS, REASON, CHECKED_AT
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
        [
          runId,
          issue.postId,
          issue.postTitle,
          issue.checkType,
          issue.targetUrl,
          issue.resultStatus,
          issue.httpStatus,
          issue.reason,
          issue.checkedAt,
        ]
      );
    }

    const totalItems = localItems.length + externalItems.length;
    const finishedAt = formatJstIso();

    await execute(
      `
      UPDATE LINK_CHECK_RUNS
      SET
        STATUS = 'completed',
        FINISHED_AT = ?,
        POSTS_CHECKED = ?,
        TOTAL_ITEMS = ?,
        OK_COUNT = ?,
        BROKEN_COUNT = ?,
        WARNING_COUNT = ?,
        ERROR_MESSAGE = NULL
      WHERE ID = ?
      `,
      [
        finishedAt,
        releasedPosts.length,
        totalItems,
        okCount,
        brokenCount,
        warningCount,
        runId,
      ]
    );

    await pruneOldLinkCheckRuns(LINK_CHECK_DEFAULTS.maxRunsRetention);

    const savedRun = await fetchOne<DbRunRow>(
      "SELECT * FROM LINK_CHECK_RUNS WHERE ID = ?",
      [runId]
    );
    if (!savedRun) {
      throw new Error("リンクチェック結果の保存確認に失敗しました");
    }
    return mapRunRow(savedRun);
  } catch (err: unknown) {
    const finishedAt = formatJstIso();
    const errorMessage =
      err instanceof Error ? err.message.slice(0, 300) : String(err).slice(0, 300);
    await execute(
      `
      UPDATE LINK_CHECK_RUNS
      SET STATUS = 'failed',
          FINISHED_AT = ?,
          ERROR_MESSAGE = ?
      WHERE ID = ?
      `,
      [finishedAt, errorMessage, runId]
    );
    throw err;
  } finally {
    activeInProcessRun = false;
  }
}

export type LinkCheckResultItem = {
  id: number;
  runId: number;
  postId: number;
  postTitle: string;
  checkType: LinkCheckType;
  targetUrl: string;
  resultStatus: LinkCheckIssueStatus;
  httpStatus: number | null;
  reason: string;
  checkedAt: string;
};

type DbResultRow = {
  ID: number;
  RUN_ID: number;
  POST_ID: number;
  POST_TITLE: string;
  CHECK_TYPE: LinkCheckType;
  TARGET_URL: string;
  RESULT_STATUS: LinkCheckIssueStatus;
  HTTP_STATUS: number | null;
  REASON: string;
  CHECKED_AT: string;
};

export async function getLatestLinkCheckReport(
  statusFilter: "all" | "broken" | "warning" = "all"
): Promise<{
  isRunning: boolean;
  latestRun: LinkCheckRunSummary | null;
  latestCompletedRun: LinkCheckRunSummary | null;
  results: LinkCheckResultItem[];
  recentRuns: LinkCheckRunSummary[];
}> {
  await ensureLinkCheckTables();
  await cleanupStaleRunningRuns();

  const recentRows = await fetchAll<DbRunRow>(
    "SELECT * FROM LINK_CHECK_RUNS ORDER BY ID DESC LIMIT 10"
  );
  const recentRuns = recentRows.map(mapRunRow);
  const latestRun = recentRuns[0] ?? null;
  const isRunning =
    activeInProcessRun || (latestRun?.status === "running");

  const completedRow = await fetchOne<DbRunRow>(
    "SELECT * FROM LINK_CHECK_RUNS WHERE STATUS = 'completed' ORDER BY ID DESC LIMIT 1"
  );
  const latestCompletedRun = completedRow ? mapRunRow(completedRow) : null;

  let results: LinkCheckResultItem[] = [];
  if (latestCompletedRun) {
    const filterSql =
      statusFilter === "broken" || statusFilter === "warning"
        ? "AND RESULT_STATUS = ?"
        : "";
    const params =
      statusFilter === "broken" || statusFilter === "warning"
        ? [latestCompletedRun.id, statusFilter]
        : [latestCompletedRun.id];

    const rows = await fetchAll<DbResultRow>(
      `
      SELECT *
      FROM LINK_CHECK_RESULTS
      WHERE RUN_ID = ? ${filterSql}
      ORDER BY
        CASE WHEN RESULT_STATUS = 'broken' THEN 0 ELSE 1 END ASC,
        POST_ID ASC,
        ID ASC
      `,
      params
    );

    results = rows.map((r) => ({
      id: r.ID,
      runId: r.RUN_ID,
      postId: r.POST_ID,
      postTitle: r.POST_TITLE,
      checkType: r.CHECK_TYPE,
      targetUrl: r.TARGET_URL,
      resultStatus: r.RESULT_STATUS,
      httpStatus: r.HTTP_STATUS,
      reason: r.REASON,
      checkedAt: r.CHECKED_AT,
    }));
  }

  return {
    isRunning,
    latestRun,
    latestCompletedRun,
    results,
    recentRuns,
  };
}
