import crypto from "crypto";

export type DeviceType = "mobile" | "tablet" | "desktop" | "other";

export const ANALYTICS_TIMEZONE = "Asia/Tokyo";
export const ANALYTICS_RETENTION_DAYS = 400;
export const RAW_LOG_RETENTION_DAYS = 7;

const VALID_DEVICE_TYPES: ReadonlySet<string> = new Set<DeviceType>([
  "mobile",
  "tablet",
  "desktop",
  "other",
]);

const JST_DATE_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: ANALYTICS_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const BOT_USER_AGENT_PATTERN =
  /bot|crawler|spider|slurp|curl|wget|python-requests|python-urllib|httpx|aiohttp|axios|node-fetch|undici|go-http-client|java\/|okhttp|ruby|php\/|libwww-perl|headless|phantomjs|puppeteer|playwright|selenium|lighthouse|pagespeed|gtmetrix|facebookexternalhit|facebot|twitterbot|line-poker|slackbot|discordbot|telegrambot|whatsapp|skypeuripreview|linkedinbot|pinterest|googleother|google-inspectiontool|bingpreview|yandex|baiduspider|duckduckbot|semrush|ahrefs|mj12bot|dotbot|petalbot|bytespider|gptbot|oai-searchbot|claudebot|anthropic-ai|ccbot|applebot|uptimerobot|pingdom|statuscake|datadog|newrelic|monitoring|healthcheck|check_http/i;

/**
 * 指定日時（既定: 現在時刻）の Asia/Tokyo での日付文字列（YYYY-MM-DD）を返す。
 */
export function getJstDateString(date: Date = new Date()): string {
  return JST_DATE_FORMATTER.format(date);
}

/**
 * YYYY-MM-DD 形式の日付文字列に日数を加算・減算して YYYY-MM-DD で返す。
 */
export function addDaysToDateString(dateStr: string, deltaDays: number): string {
  const [yearStr, monthStr, dayStr] = dateStr.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  const utcDate = new Date(Date.UTC(year, month - 1, day + deltaDays));
  const y = utcDate.getUTCFullYear();
  const m = String(utcDate.getUTCMonth() + 1).padStart(2, "0");
  const d = String(utcDate.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * 本日（Asia/Tokyo）を終端とする直近 days 日分の日付配列（昇順）を返す。
 */
export function getJstDateRange(
  days: number,
  now: Date = new Date()
): string[] {
  const today = getJstDateString(now);
  const dates: string[] = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    dates.push(addDaysToDateString(today, -i));
  }
  return dates;
}

/**
 * ボット・クローラー・監視ツール等の User-Agent を判定する。
 * 空の User-Agent も自動リクエストとみなして除外対象とする。
 */
export function isBotUserAgent(userAgent: string): boolean {
  const trimmed = userAgent.trim();
  if (!trimmed) return true;
  return BOT_USER_AGENT_PATTERN.test(trimmed);
}

/**
 * User-Agent からデバイス種別を判定する。
 */
export function detectDeviceType(userAgent: string): DeviceType {
  const ua = userAgent.trim();
  if (!ua) return "other";

  // タブレット判定をモバイルより先に行う（Android タブレット・iPad 対応）
  if (
    /ipad|tablet|playbook|silk|kindle|sm-t|gt-p|nexus 7|nexus 9|nexus 10/i.test(
      ua
    ) ||
    (/android/i.test(ua) && !/mobile/i.test(ua))
  ) {
    return "tablet";
  }

  if (
    /iphone|ipod|android.*mobile|windows phone|blackberry|bb10|mobile|webos|opera mini|iemobile/i.test(
      ua
    )
  ) {
    return "mobile";
  }

  if (/windows nt|macintosh|mac os x|linux|cros|x11|ubuntu|fedora/i.test(ua)) {
    return "desktop";
  }

  return "other";
}

function getInternalHosts(siteUrl?: string): Set<string> {
  const hosts = new Set<string>(["kosodatenikki.jp", "www.kosodatenikki.jp"]);
  const candidate = siteUrl ?? process.env.FRONTEND_URL;
  if (candidate) {
    try {
      const parsed = new URL(candidate);
      if (parsed.hostname) {
        hosts.add(parsed.hostname.toLowerCase());
      }
    } catch {
      // 不正な FRONTEND_URL は無視
    }
  }
  return hosts;
}

/**
 * Referrer URL からパス・クエリを除いたホスト名のみを正規化して返す。
 * 参照元なしは "(direct)"、自サイト内遷移は "(internal)" を返す。
 */
export function normalizeReferrerHost(
  rawReferrer: string | undefined,
  siteUrl?: string
): string {
  if (!rawReferrer) return "(direct)";
  const trimmed = rawReferrer.trim();
  if (!trimmed) return "(direct)";

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return "(direct)";
    }
    const hostname = parsed.hostname.toLowerCase();
    if (!hostname) return "(direct)";

    const internalHosts = getInternalHosts(siteUrl);
    for (const internalHost of internalHosts) {
      if (
        hostname === internalHost ||
        hostname.endsWith(`.${internalHost}`)
      ) {
        return "(internal)";
      }
    }

    return hostname.slice(0, 255);
  } catch {
    return "(direct)";
  }
}

function normalizeIp(ip: string): string {
  const trimmed = ip.trim();
  return trimmed.startsWith("::ffff:") ? trimmed.slice(7) : trimmed;
}

function getAnalyticsSalt(): string {
  return (
    process.env.ACCESS_LOG_SALT?.trim() ||
    process.env.JWT_SECRET?.trim() ||
    "kosodatenikki-analytics-default-salt"
  );
}

/**
 * IP アドレス + User-Agent + 日付（JST）+ ソルトから日別ユニーク判定用ハッシュを生成する。
 * 生 IP は DB に保存しない。
 */
export function createVisitorHash(
  ip: string,
  userAgent: string,
  accessDate: string
): string {
  const salt = getAnalyticsSalt();
  const normalizedIp = normalizeIp(ip);
  const payload = `${salt}|${accessDate}|${normalizedIp}|${userAgent.trim()}`;
  return crypto.createHash("sha256").update(payload).digest("hex");
}

export type RawAccessLogRow = {
  ID: number;
  POST_ID: number;
  USER_AGENT: string | null;
  IP_ADDRESS: string | null;
  ACCESS_DATE: string | null;
  VISITOR_HASH: string | null;
  REFERRER_HOST: string | null;
  DEVICE_TYPE: string | null;
};

export type CountPair = {
  pv: number;
  uu: number;
};

export type DayAggregationStats = {
  site: CountPair;
  posts: Map<number, CountPair>;
  referrers: Map<string, CountPair>;
  devices: Map<DeviceType, CountPair>;
};

function sanitizeDeviceType(
  rawDeviceType: string | null,
  rawUserAgent: string | null
): DeviceType {
  if (rawDeviceType && VALID_DEVICE_TYPES.has(rawDeviceType)) {
    return rawDeviceType as DeviceType;
  }
  if (rawUserAgent && rawUserAgent.trim().length > 0) {
    return detectDeviceType(rawUserAgent);
  }
  return "other";
}

function sanitizeReferrerHost(rawReferrerHost: string | null): string {
  const trimmed = rawReferrerHost?.trim();
  return trimmed && trimmed.length > 0 ? trimmed.slice(0, 255) : "(direct)";
}

/**
 * 生ログ配列（旧形式: 生IPのみ / 新形式: VISITOR_HASH の混在に対応）から
 * 1日分のサイト全体・記事別・参照元別・デバイス別の PV / UU を集計する。
 */
export function aggregateRawLogRows(
  rows: RawAccessLogRow[],
  accessDate: string
): DayAggregationStats {
  let sitePv = 0;
  const siteVisitors = new Set<string>();

  const postPvMap = new Map<number, number>();
  const postVisitorsMap = new Map<number, Set<string>>();

  const refPvMap = new Map<string, number>();
  const refVisitorsMap = new Map<string, Set<string>>();

  const devPvMap = new Map<DeviceType, number>();
  const devVisitorsMap = new Map<DeviceType, Set<string>>();

  for (const row of rows) {
    const isLegacy = !row.VISITOR_HASH || row.VISITOR_HASH.trim() === "";

    // 旧形式ログで明示的なボット UA が記録されていた場合は除外
    // （旧形式で USER_AGENT が NULL の「生IPのみ」レコードは除外しない）
    if (
      isLegacy &&
      row.USER_AGENT &&
      row.USER_AGENT.trim().length > 0 &&
      isBotUserAgent(row.USER_AGENT)
    ) {
      continue;
    }

    let visitorKey: string;
    if (!isLegacy && row.VISITOR_HASH) {
      visitorKey = `h:${row.VISITOR_HASH.trim()}`;
    } else if (row.IP_ADDRESS && row.IP_ADDRESS.trim().length > 0) {
      visitorKey = `h:${createVisitorHash(
        row.IP_ADDRESS,
        row.USER_AGENT ?? "",
        accessDate
      )}`;
    } else {
      visitorKey = `id:${row.ID}`;
    }

    const postId = Number(row.POST_ID);
    const referrerHost = sanitizeReferrerHost(row.REFERRER_HOST);
    const deviceType = sanitizeDeviceType(row.DEVICE_TYPE, row.USER_AGENT);

    sitePv += 1;
    siteVisitors.add(visitorKey);

    if (Number.isFinite(postId) && postId > 0) {
      postPvMap.set(postId, (postPvMap.get(postId) ?? 0) + 1);
      let postSet = postVisitorsMap.get(postId);
      if (!postSet) {
        postSet = new Set<string>();
        postVisitorsMap.set(postId, postSet);
      }
      postSet.add(visitorKey);
    }

    refPvMap.set(referrerHost, (refPvMap.get(referrerHost) ?? 0) + 1);
    let refSet = refVisitorsMap.get(referrerHost);
    if (!refSet) {
      refSet = new Set<string>();
      refVisitorsMap.set(referrerHost, refSet);
    }
    refSet.add(visitorKey);

    devPvMap.set(deviceType, (devPvMap.get(deviceType) ?? 0) + 1);
    let devSet = devVisitorsMap.get(deviceType);
    if (!devSet) {
      devSet = new Set<string>();
      devVisitorsMap.set(deviceType, devSet);
    }
    devSet.add(visitorKey);
  }

  const posts = new Map<number, CountPair>();
  for (const [postId, pv] of postPvMap.entries()) {
    posts.set(postId, {
      pv,
      uu: postVisitorsMap.get(postId)?.size ?? 0,
    });
  }

  const referrers = new Map<string, CountPair>();
  for (const [host, pv] of refPvMap.entries()) {
    referrers.set(host, {
      pv,
      uu: refVisitorsMap.get(host)?.size ?? 0,
    });
  }

  const devices = new Map<DeviceType, CountPair>();
  for (const [dev, pv] of devPvMap.entries()) {
    devices.set(dev, {
      pv,
      uu: devVisitorsMap.get(dev)?.size ?? 0,
    });
  }

  return {
    site: { pv: sitePv, uu: siteVisitors.size },
    posts,
    referrers,
    devices,
  };
}
