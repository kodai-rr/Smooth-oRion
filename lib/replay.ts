const seen: string[] = [];
const have = new Set<string>();
const STORE = "smooth-orion-seen-seals";
const CAP = 8000;
let loaded = false;

function loadSeen() {
  if (loaded) return;
  loaded = true;
  try {
    if (typeof localStorage === "undefined") return;
    const parsed = JSON.parse(localStorage.getItem(STORE) || "[]") as unknown;
    if (!Array.isArray(parsed)) return;
    for (const item of parsed) {
      if (typeof item !== "string" || item.length !== 64) continue;
      if (have.has(item)) continue;
      have.add(item);
      seen.push(item);
    }
  } catch {
    // The page can still reject repeats until it is closed.
  }
}

function saveSeen() {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(STORE, JSON.stringify(seen));
  } catch {
    // A full store still rejects repeats in this session.
  }
}

/** Accept a sealed blob once, including after the page is opened again. */
export async function rememberSeal(token: string) {
  loadSeen();
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const id = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  if (have.has(id)) return false;
  have.add(id);
  seen.push(id);
  while (seen.length > CAP) {
    const drop = seen.shift();
    if (drop) have.delete(drop);
  }
  saveSeen();
  return true;
}
