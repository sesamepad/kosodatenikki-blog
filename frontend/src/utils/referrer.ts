const INITIAL_PATHNAME =
  typeof window !== "undefined" ? window.location.pathname : "";
let navigatedInternally = false;

/**
 * SPA 内で別パスへ遷移したことを記録する。
 * 初回ランディング時の document.referrer が後続の内部遷移に引き継がれるのを防ぐ。
 */
export function markInternalNavigation(currentPathname: string): void {
  if (currentPathname !== INITIAL_PATHNAME) {
    navigatedInternally = true;
  }
}

/**
 * 現在のページ表示に対する参照元 URL を返す。
 * 初回ランディング時は document.referrer、SPA 内遷移後は自サイトオリジンを返す。
 */
export function getPageReferrer(currentPathname: string): string {
  if (typeof window === "undefined") return "";
  if (navigatedInternally || currentPathname !== INITIAL_PATHNAME) {
    return window.location.origin;
  }
  return document.referrer || "";
}
