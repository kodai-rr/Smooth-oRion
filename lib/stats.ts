import type { DayCount, SessionData, Stats } from "./types";

function dayKey(date = new Date()) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function emptyStats(): Stats {
  return { replies: 0, drafts: 0, posts: 0, days: {} };
}

export function bump(session: SessionData, key: keyof DayCount) {
  if (!session.stats) session.stats = emptyStats();
  session.stats[key] += 1;
  const today = dayKey();
  const row = session.stats.days[today] ?? { replies: 0, drafts: 0, posts: 0 };
  row[key] += 1;
  session.stats.days[today] = row;
  const keys = Object.keys(session.stats.days).sort();
  for (const old of keys.slice(0, Math.max(0, keys.length - 30))) {
    delete session.stats.days[old];
  }
}
