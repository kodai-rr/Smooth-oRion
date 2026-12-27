export type WatchedStation = { id: string; title: string; group: string; kind: string };

const RECENT_KEY = "smooth-orion-recent";

export function readWatched(limit = 6): WatchedStation[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(RECENT_KEY) || "[]") as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const row = item as { id?: unknown; title?: unknown; group?: unknown; kind?: unknown };
      if (typeof row.id !== "string" || typeof row.title !== "string") return [];
      return [{
        id: row.id,
        title: row.title,
        group: typeof row.group === "string" ? row.group : "",
        kind: typeof row.kind === "string" ? row.kind : "",
      }];
    }).slice(0, limit);
  } catch {
    return [];
  }
}
