const FOLLOW_PEOPLE = "smooth-orion-global-follow-people";

function readPeople(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(FOLLOW_PEOPLE) || "[]") as unknown;
    return Array.isArray(parsed) ? parsed.map((item) => String(item)) : [];
  } catch {
    return [];
  }
}

function writePeople(names: string[]) {
  window.localStorage.setItem(FOLLOW_PEOPLE, JSON.stringify(names));
}

function displayName(name: string) {
  return name.replace(/\s+/g, " ").trim().slice(0, 32);
}

export function followPersonKey(name: string) {
  return displayName(name).toLowerCase();
}

export function loadFollowedPeople(): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const item of readPeople()) {
    const name = displayName(item);
    const key = followPersonKey(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  return names;
}

export function followsPerson(name: string, followed = loadFollowedPeople()) {
  const key = followPersonKey(name);
  return Boolean(key) && followed.some((item) => followPersonKey(item) === key);
}

export function toggleFollowPerson(name: string) {
  const clean = displayName(name);
  const key = followPersonKey(clean);
  if (!key) return loadFollowedPeople();
  const current = loadFollowedPeople();
  const next = current.some((item) => followPersonKey(item) === key)
    ? current.filter((item) => followPersonKey(item) !== key)
    : [...current, clean];
  writePeople(next);
  return next;
}
