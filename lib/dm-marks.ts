const PIN = "smooth-orion-dm-pin";
const STAR = "smooth-orion-dm-star";
const REPORT = "smooth-orion-dm-report";

export type DmReport = {
  id: string;
  at: number;
  room: string;
  messageId: string;
  sender: string;
  text: string;
  reason: string;
};

function readMap(key: string): Record<string, string> {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(key) || "{}") as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const next: Record<string, string> = {};
    for (const [room, id] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof id === "string" && id) next[room] = id;
    }
    return next;
  } catch {
    return {};
  }
}

function readStars(): Record<string, string[]> {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STAR) || "{}") as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const next: Record<string, string[]> = {};
    for (const [room, ids] of Object.entries(parsed as Record<string, unknown>)) {
      if (Array.isArray(ids)) next[room] = ids.filter((id): id is string => typeof id === "string" && Boolean(id)).slice(-200);
    }
    return next;
  } catch {
    return {};
  }
}

export function loadPinned(room: string) {
  return readMap(PIN)[room] || "";
}

export function savePinned(room: string, id: string) {
  const next = readMap(PIN);
  if (id) next[room] = id;
  else delete next[room];
  window.localStorage.setItem(PIN, JSON.stringify(next));
  return id;
}

export function loadStarred(room: string) {
  return readStars()[room] || [];
}

export function toggleStarred(room: string, id: string) {
  const all = readStars();
  const current = all[room] || [];
  const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id].slice(-200);
  all[room] = next;
  window.localStorage.setItem(STAR, JSON.stringify(all));
  return next;
}

export function loadDmReports(): DmReport[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(REPORT) || "[]") as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is DmReport => Boolean(item && typeof item === "object" && typeof (item as DmReport).id === "string"));
  } catch {
    return [];
  }
}

export function saveDmReport(report: DmReport) {
  const next = [...loadDmReports(), report].slice(-100);
  window.localStorage.setItem(REPORT, JSON.stringify(next));
  return next;
}
