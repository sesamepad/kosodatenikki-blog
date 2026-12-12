import { GoogleGenAI, Type, type Schema } from "@google/genai";

const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
const MAX_EXCERPT_LENGTH = 120;

export type RiskLevel = "low" | "medium" | "high";

export type AdsenseIssue = {
  category: string;
  severity: RiskLevel;
  detail: string;
};

export type ExcerptSuggestion = {
  label: string;
  text: string;
};

export type ArticleCheckResult = {
  seo: {
    score: number;
    summary: string;
    titleReview: string;
    headingReview: string;
    searchIntentReview: string;
    suggestions: string[];
  };
  adsense: {
    riskLevel: RiskLevel;
    summary: string;
    issues: AdsenseIssue[];
    passedChecks: string[];
  };
  excerpts: ExcerptSuggestion[];
  model: string;
};

export type ArticleCheckInput = {
  title: string;
  content: string;
  categoryName?: string;
};

export class GeminiConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GeminiConfigError";
  }
}

const ARTICLE_CHECK_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    seo: {
      type: Type.OBJECT,
      properties: {
        score: {
          type: Type.INTEGER,
          description: "SEO総合スコア（0〜100の整数）",
        },
        summary: {
          type: Type.STRING,
          description: "SEO全体評価の簡潔な要約",
        },
        titleReview: {
          type: Type.STRING,
          description: "タイトルの長さ（32文字目安）・キーワード配置・魅力度の評価と改善案",
        },
        headingReview: {
          type: Type.STRING,
          description: "Markdown見出し（H2/H3階層・網羅性）の評価と改善案",
        },
        searchIntentReview: {
          type: Type.STRING,
          description: "読者の検索意図との整合性・体験談や具体性の評価",
        },
        suggestions: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: "優先度の高い具体的なSEO改善アクション（2〜4件）",
        },
      },
      required: [
        "score",
        "summary",
        "titleReview",
        "headingReview",
        "searchIntentReview",
        "suggestions",
      ],
    },
    adsense: {
      type: Type.OBJECT,
      properties: {
        riskLevel: {
          type: Type.STRING,
          enum: ["low", "medium", "high"],
          description: "Google AdSense プログラムポリシー違反の総合リスクレベル",
        },
        summary: {
          type: Type.STRING,
          description: "AdSense ポリシー観点での総評",
        },
        issues: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              category: {
                type: Type.STRING,
                description:
                  "懸念カテゴリ（例: 禁止コンテンツ / 独自性・情報量 / 医療・健康(YMYL) / プライバシー・個人情報 / 著作権）",
              },
              severity: {
                type: Type.STRING,
                enum: ["low", "medium", "high"],
                description: "指摘の深刻度",
              },
              detail: {
                type: Type.STRING,
                description: "具体的な懸念箇所と安全な書き換え・改善アドバイス",
              },
            },
            required: ["category", "severity", "detail"],
          },
          description: "懸念点や注意点のリスト（問題がなければ空配列）",
        },
        passedChecks: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: "ポリシー上問題が見られなかった観点のリスト（2〜4件）",
        },
      },
      required: ["riskLevel", "summary", "issues", "passedChecks"],
    },
    excerpts: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          label: {
            type: Type.STRING,
            description: "提案パターンのラベル（例: バランス型（おすすめ）、共感・ストーリー型）",
          },
          text: {
            type: Type.STRING,
            description:
              "記事一覧カードに表示する抜粋文（必ず80〜115文字・最大120文字厳守の日本語プレーンテキスト、Markdown記号禁止）",
          },
        },
        required: ["label", "text"],
      },
      description: "記事カード用のおすすめ抜粋文（必ず2パターン）",
    },
  },
  required: ["seo", "adsense", "excerpts"],
};

const SYSTEM_INSTRUCTION = `あなたは日本語の子育て日記ブログ（kosodatenikki.jp）の専属SEO編集者兼、Google AdSense プログラムポリシー審査アドバイザーです。
送信されたブログ記事のタイトル・カテゴリ・Markdown本文を分析し、以下の3観点で実用的かつ丁寧な日本語の診断結果をJSONで返してください。

1. SEO評価・改善提案:
   - タイトルの検索キーワード配置・魅力度・長さ（32文字前後が目安）
   - 見出し構成（## / ### の階層構造、読みやすさ、情報の網羅性）
   - 子育て層・読者の検索意図との整合性や一次体験の具体性
   - 0〜100点の客観スコアと、すぐ実行できる具体的な改善アクションを提示してください。

2. Google AdSense プログラムポリシー違反リスク診断:
   - 禁止コンテンツ（危険・暴力・アダルト・著作権侵害・差別的表現）
   - プライバシー配慮（子どもの本名・通園/通学先・住所など個人特定につながる過度な情報）
   - 有用性の低いコンテンツ（独自体験や情報量の不足、内容の薄さ）
   - YMYL領域（乳幼児の医療・病気・薬に関する断定的な医療アドバイス表現への注意喚起）
   - 総合リスクを low / medium / high で判定し、懸念があれば具体的な言い換え案を提示してください。

3. 記事カード用のおすすめ抜粋文の提案（2パターン）:
   - 記事一覧カードで読者が「続きを読む」を押したくなる自然な日本語の要約を2パターン（「バランス型（おすすめ）」「共感・ストーリー型」など）作成してください。
   - 各抜粋文は必ずプレーンテキスト（Markdown記号・改行を含めない）で、80〜115文字を目安に【最大120文字以内】に収めてください。`;

function toRiskLevel(value: unknown): RiskLevel {
  if (value === "low" || value === "medium" || value === "high") {
    return value;
  }
  return "low";
}

function toSafeString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value.trim() : fallback;
}

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function sanitizeExcerptText(value: unknown): string {
  const cleaned = toSafeString(value)
    .replace(/\r?\n+/g, " ")
    .replace(/[*_`#>~]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const chars = [...cleaned];
  if (chars.length <= MAX_EXCERPT_LENGTH) {
    return cleaned;
  }
  return chars.slice(0, MAX_EXCERPT_LENGTH).join("");
}

export function normalizeArticleCheckResult(
  raw: unknown,
  model: string
): ArticleCheckResult {
  const obj =
    typeof raw === "object" && raw !== null
      ? (raw as Record<string, unknown>)
      : {};
  const rawSeo =
    typeof obj.seo === "object" && obj.seo !== null
      ? (obj.seo as Record<string, unknown>)
      : {};
  const rawAdsense =
    typeof obj.adsense === "object" && obj.adsense !== null
      ? (obj.adsense as Record<string, unknown>)
      : {};

  const parsedScore = Number(rawSeo.score);
  const clampedScore = Number.isFinite(parsedScore)
    ? Math.max(0, Math.min(100, Math.round(parsedScore)))
    : 0;

  const rawIssues = Array.isArray(rawAdsense.issues) ? rawAdsense.issues : [];
  const issues: AdsenseIssue[] = rawIssues
    .filter(
      (item): item is Record<string, unknown> =>
        typeof item === "object" && item !== null
    )
    .map((item) => ({
      category: toSafeString(item.category, "全般"),
      severity: toRiskLevel(item.severity),
      detail: toSafeString(item.detail),
    }))
    .filter((item) => item.detail.length > 0);

  const rawExcerpts = Array.isArray(obj.excerpts) ? obj.excerpts : [];
  const excerpts: ExcerptSuggestion[] = rawExcerpts
    .filter(
      (item): item is Record<string, unknown> =>
        typeof item === "object" && item !== null
    )
    .map((item, idx) => ({
      label: toSafeString(item.label, `提案 ${idx + 1}`),
      text: sanitizeExcerptText(item.text),
    }))
    .filter((item) => item.text.length > 0);

  return {
    seo: {
      score: clampedScore,
      summary: toSafeString(rawSeo.summary),
      titleReview: toSafeString(rawSeo.titleReview),
      headingReview: toSafeString(rawSeo.headingReview),
      searchIntentReview: toSafeString(rawSeo.searchIntentReview),
      suggestions: toStringArray(rawSeo.suggestions),
    },
    adsense: {
      riskLevel: toRiskLevel(rawAdsense.riskLevel),
      summary: toSafeString(rawAdsense.summary),
      issues,
      passedChecks: toStringArray(rawAdsense.passedChecks),
    },
    excerpts,
    model,
  };
}

export async function checkArticleWithGemini(
  input: ArticleCheckInput
): Promise<ArticleCheckResult> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiConfigError(
      "GEMINI_API_KEY が設定されていません。サーバーの環境変数（backend/.env.production）に GEMINI_API_KEY を設定してください。"
    );
  }

  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const ai = new GoogleGenAI({ apiKey });

  const promptParts = [
    `【記事タイトル】\n${input.title || "（未入力）"}`,
    input.categoryName ? `【カテゴリ】\n${input.categoryName}` : null,
    `【記事本文（Markdown）】\n${input.content || "（未入力）"}`,
  ].filter(Boolean);

  const response = await ai.models.generateContent({
    model,
    contents: promptParts.join("\n\n"),
    config: {
      systemInstruction: SYSTEM_INSTRUCTION,
      responseMimeType: "application/json",
      responseSchema: ARTICLE_CHECK_SCHEMA,
      temperature: 0.3,
    },
  });

  if (!response.text) {
    throw new Error("Gemini API から有効な診断結果が返却されませんでした");
  }

  const parsed: unknown = JSON.parse(response.text);
  return normalizeArticleCheckResult(parsed, model);
}
