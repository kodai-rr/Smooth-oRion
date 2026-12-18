/** Drag a side panel from its inner edge. "grow-right" means the panel sits on the left. */
export function dragPane(
  event: { clientX: number; pointerId: number; currentTarget: HTMLElement },
  start: number,
  min: number,
  max: number,
  direction: "grow-right" | "grow-left",
  onChange: (width: number) => void,
) {
  const startX = event.clientX;
  const handle = event.currentTarget;
  const widthOf = (x: number) => {
    const delta = direction === "grow-right" ? x - startX : startX - x;
    return Math.min(max, Math.max(min, Math.round(start + delta)));
  };
  const move = (ev: PointerEvent) => onChange(widthOf(ev.clientX));
  const up = (ev: PointerEvent) => {
    handle.removeEventListener("pointermove", move);
    handle.removeEventListener("pointerup", up);
    onChange(widthOf(ev.clientX));
  };
  handle.setPointerCapture(event.pointerId);
  handle.addEventListener("pointermove", move);
  handle.addEventListener("pointerup", up);
}

export function readPane(key: string, min: number, max: number, fallback: number) {
  if (typeof window === "undefined") return fallback;
  const saved = Number(window.localStorage.getItem(key));
  return saved >= min && saved <= max ? saved : fallback;
}

export function keepPane(key: string, width: number) {
  window.localStorage.setItem(key, String(width));
}
