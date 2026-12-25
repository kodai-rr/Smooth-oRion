const sessionPunch = new Map<string, number>();

export function sessionFeedPunch(kind: string, count: number) {
  if (count <= 0) return 0;
  const cached = sessionPunch.get(kind);
  if (cached != null) return cached % count;
  if (typeof window === "undefined") return 0;
  const key = `smooth-orion-feed-punch:${kind}`;
  let prev = -1;
  try {
    const parsed = JSON.parse(window.localStorage.getItem(key) || "-1");
    prev = typeof parsed === "number" && Number.isFinite(parsed) ? parsed : -1;
  } catch {
    prev = -1;
  }
  const next = (prev + 1) % count;
  window.localStorage.setItem(key, JSON.stringify(next));
  sessionPunch.set(kind, next);
  return next;
}

export function resetFeedPunchSession() {
  sessionPunch.clear();
}
