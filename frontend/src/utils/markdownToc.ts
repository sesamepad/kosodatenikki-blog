export type TocHeading = {
  id: string;
  level: 2 | 3;
  text: string;
  line: number;
};

function stripInlineMarkdownForToc(raw: string): string {
  return raw
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/(\*\*|__|~~|\*|_)/g, "")
    .replace(/\s+#+\s*$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function matchFenceDelimiter(
  rawLine: string
): { char: string; len: number } | null {
  const m = rawLine.match(/^ {0,3}(`{3,}|~{3,})/);
  if (!m) return null;
  return { char: m[1][0], len: m[1].length };
}

/**
 * Markdown 本文から h2 / h3 見出しを抽出し、連番アンカー ID（section-1, section-2, ...）を付与する。
 * コードブロック（``` / ~~~）や 4 スペース以上のインデント行内の # は除外し、
 * 同一テキストの見出しが複数あっても ID が衝突しない。
 * バックエンドの SSR 側（backend/src/utils/ssrHtml.ts）と同一の抽出ルールを使用する。
 */
export function extractTocHeadings(markdown: string): TocHeading[] {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const headings: TocHeading[] = [];
  let activeFence: { char: string; len: number } | null = null;
  let seq = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const trimmedRight = lines[i].replace(/\s+$/, "");
    const fence = matchFenceDelimiter(trimmedRight);
    if (fence) {
      if (!activeFence) {
        activeFence = fence;
      } else if (
        activeFence.char === fence.char &&
        fence.len >= activeFence.len &&
        trimmedRight.replace(/^ {0,3}/, "").slice(fence.len).trim() === ""
      ) {
        activeFence = null;
      }
      continue;
    }

    if (activeFence) continue;

    const headingMatch = trimmedRight.match(/^ {0,3}(#{2,3})\s+(.+?)\s*#*\s*$/);
    if (!headingMatch) continue;

    const level = headingMatch[1].length as 2 | 3;
    const text = stripInlineMarkdownForToc(headingMatch[2]);
    if (!text) continue;

    seq += 1;
    headings.push({
      id: `section-${seq}`,
      level,
      text,
      line: i + 1,
    });
  }

  return headings;
}
