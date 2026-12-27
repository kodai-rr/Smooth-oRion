export type BriefPin = {
  kind: "headline" | "stream" | "sky";
  id: string;
  title: string;
  detail: string;
  href?: string;
};

const KEY = "smooth-orion-mission-brief";
export const BRIEF_EVENT = "orion-mission-brief";

export function loadBrief(): BriefPin[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(KEY) || "[]") as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const row = item as BriefPin;
      if (row.kind !== "headline" && row.kind !== "stream" && row.kind !== "sky") return [];
      if (typeof row.id !== "string" || typeof row.title !== "string") return [];
      return [{ kind: row.kind, id: row.id, title: row.title, detail: typeof row.detail === "string" ? row.detail : "", href: typeof row.href === "string" ? row.href : undefined }];
    }).slice(0, 6);
  } catch {
    return [];
  }
}

export function saveBrief(pins: BriefPin[]) {
  if (typeof window === "undefined") return pins;
  const next = pins.slice(0, 6);
  window.localStorage.setItem(KEY, JSON.stringify(next));
  if (typeof window.dispatchEvent === "function") window.dispatchEvent(new CustomEvent(BRIEF_EVENT, { detail: next }));
  return next;
}

export function pinBrief(pin: BriefPin) {
  const current = loadBrief().filter((item) => !(item.kind === pin.kind && item.id === pin.id));
  return saveBrief([pin, ...current]);
}

export function unpinBrief(kind: BriefPin["kind"], id: string) {
  return saveBrief(loadBrief().filter((item) => !(item.kind === kind && item.id === id)));
}
