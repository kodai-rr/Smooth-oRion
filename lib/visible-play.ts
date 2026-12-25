export const ON_SCREEN_RATIO = 0.45;

export function screenIsActive(doc: { visibilityState?: string } | null | undefined = typeof document === "undefined" ? null : document) {
  return !doc || doc.visibilityState !== "hidden";
}

export function visibleRatio(
  rect: { top: number; bottom: number; left: number; right: number; width: number; height: number },
  view: { width: number; height: number },
) {
  if (rect.width < 2 || rect.height < 2) return 0;
  const visibleH = Math.min(rect.bottom, view.height) - Math.max(rect.top, 0);
  const visibleW = Math.min(rect.right, view.width) - Math.max(rect.left, 0);
  if (visibleH <= 0 || visibleW <= 0) return 0;
  return (visibleH * visibleW) / (rect.width * rect.height);
}

export function nodeIsOnScreen(node: Element | null, minRatio = ON_SCREEN_RATIO) {
  if (!node || typeof window === "undefined" || !screenIsActive()) return false;
  if (node.closest("[hidden]")) return false;
  const style = window.getComputedStyle(node);
  if (style.display === "none" || style.visibility === "hidden") return false;
  return visibleRatio(node.getBoundingClientRect(), { width: window.innerWidth, height: window.innerHeight }) >= minRatio;
}
