export type EditorContentSnapshot = {
  title: string;
  categoryId: number | null;
  excerpt: string;
  tags: number[];
  markdown: string;
};

export type EditorAutosavePayload = EditorContentSnapshot & {
  version: 1;
  savedAt: string;
};

const STORAGE_PREFIX = "kosodate_editor_autosave";
export const NEW_POST_AUTOSAVE_KEY = `${STORAGE_PREFIX}:new`;

export function getAutosaveStorageKey(
  mode: "create" | "edit",
  postId: string | number | null,
  hasSavedToServer: boolean
): string {
  if (mode === "create" && !hasSavedToServer) {
    return NEW_POST_AUTOSAVE_KEY;
  }
  if (postId !== null && postId !== undefined && String(postId).trim() !== "") {
    return `${STORAGE_PREFIX}:post:${String(postId)}`;
  }
  return NEW_POST_AUTOSAVE_KEY;
}

export function hasMeaningfulEditorContent(
  snapshot: EditorContentSnapshot
): boolean {
  return (
    snapshot.title.trim().length > 0 ||
    snapshot.markdown.trim().length > 0 ||
    snapshot.excerpt.trim().length > 0 ||
    snapshot.categoryId !== null ||
    snapshot.tags.length > 0
  );
}

export function isSameEditorContent(
  a: EditorContentSnapshot,
  b: EditorContentSnapshot
): boolean {
  if (
    a.title !== b.title ||
    a.categoryId !== b.categoryId ||
    a.excerpt !== b.excerpt ||
    a.markdown !== b.markdown
  ) {
    return false;
  }
  const sortedA = [...a.tags].sort((x, y) => x - y);
  const sortedB = [...b.tags].sort((x, y) => x - y);
  if (sortedA.length !== sortedB.length) return false;
  return sortedA.every((val, idx) => val === sortedB[idx]);
}

function isValidPayload(raw: unknown): raw is EditorAutosavePayload {
  if (typeof raw !== "object" || raw === null) return false;
  const obj = raw as Record<string, unknown>;
  if (obj.version !== 1) return false;
  if (typeof obj.title !== "string") return false;
  if (obj.categoryId !== null && typeof obj.categoryId !== "number") {
    return false;
  }
  if (typeof obj.excerpt !== "string") return false;
  if (!Array.isArray(obj.tags) || !obj.tags.every((t) => typeof t === "number")) {
    return false;
  }
  if (typeof obj.markdown !== "string") return false;
  if (typeof obj.savedAt !== "string") return false;
  return true;
}

export function loadEditorAutosave(key: string): EditorAutosavePayload | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isValidPayload(parsed)) {
      window.localStorage.removeItem(key);
      return null;
    }
    return parsed;
  } catch {
    clearEditorAutosave(key);
    return null;
  }
}

export function saveEditorAutosave(
  key: string,
  snapshot: EditorContentSnapshot
): EditorAutosavePayload | null {
  try {
    const payload: EditorAutosavePayload = {
      version: 1,
      ...snapshot,
      savedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(key, JSON.stringify(payload));
    return payload;
  } catch {
    return null;
  }
}

export function clearEditorAutosave(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // localStorage が無効な環境でも処理を止めない
  }
}

export function formatAutosaveDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("ja-JP", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatAutosaveTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("ja-JP", {
    hour: "2-digit",
    minute: "2-digit",
  });
}
