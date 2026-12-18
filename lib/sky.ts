import { telescopeFixes } from "./eye";
import type { CometOrbit } from "./kepler";

export type SkyApproach = {
  name: string;
  when: string;
  distAu: number;
};

export type SkyTelescope = {
  name: string;
  lat: number;
  lon: number;
  altKm: number;
};

export type SkyFeed = {
  at: number;
  comets: CometOrbit[];
  approaches: SkyApproach[];
  telescopes: SkyTelescope[];
  note: string;
};

const COMETS = ["1P", "2P", "9P", "21P", "29P", "46P", "67P", "81P", "96P", "103P"];

let cached: { at: number; feed: SkyFeed } | null = null;

async function readJson(url: string, timeoutMs: number) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { Accept: "application/json", "User-Agent": "SmoothOrion/1.0" },
    cache: "no-store",
  });
  if (!response.ok) throw new Error(String(response.status));
  return response.json() as Promise<unknown>;
}

function dayStamp(date: Date) {
  return date.toISOString().slice(0, 10);
}

function numberFrom(elements: { name?: string; value?: string }[], name: string) {
  const value = Number(elements.find((item) => item.name === name)?.value);
  return Number.isFinite(value) ? value : null;
}

async function loadComet(id: string): Promise<CometOrbit | null> {
  const payload = (await readJson(`https://ssd-api.jpl.nasa.gov/sbdb.api?sstr=${encodeURIComponent(id)}&full-prec=true`, 8000)) as {
    object?: { fullname?: string };
    orbit?: { elements?: { name?: string; value?: string }[] };
  };
  const elements = payload.orbit?.elements ?? [];
  const e = numberFrom(elements, "e");
  const a = numberFrom(elements, "a");
  const i = numberFrom(elements, "i");
  const om = numberFrom(elements, "om");
  const w = numberFrom(elements, "w");
  const n = numberFrom(elements, "n");
  const tp = numberFrom(elements, "tp");
  if (e == null || a == null || i == null || om == null || w == null || n == null || tp == null) return null;
  if (!(e >= 0) || e >= 1 || !(a > 0) || !(n > 0)) return null;
  const name = String(payload.object?.fullname ?? id).trim();
  return { id, name, e, a, i, om, w, n, tp };
}

async function loadApproaches(): Promise<SkyApproach[]> {
  const start = new Date();
  const end = new Date(start.getTime() + 180 * 86_400_000);
  const url = `https://ssd-api.jpl.nasa.gov/cad.api?date-min=${dayStamp(start)}&date-max=${dayStamp(end)}&dist-max=2&body=Earth&comet=true`;
  const payload = (await readJson(url, 8000)) as { data?: string[][] };
  return (payload.data ?? [])
    .flatMap((row) => {
      const dist = Number(row[4]);
      if (!row[0] || !row[3] || !Number.isFinite(dist)) return [];
      return [{ name: row[0], when: row[3], distAu: dist }];
    })
    .sort((left, right) => left.distAu - right.distAu)
    .slice(0, 8);
}

async function loadTelescopes(): Promise<SkyTelescope[]> {
  const response = await fetch("https://celestrak.org/NORAD/elements/gp.php?GROUP=science&FORMAT=tle", {
    signal: AbortSignal.timeout(8000),
    headers: { Accept: "text/plain", "User-Agent": "SmoothOrion/1.0" },
    cache: "no-store",
  });
  if (!response.ok) throw new Error(String(response.status));
  return telescopeFixes(await response.text());
}

export async function skyFeed(): Promise<SkyFeed> {
  if (cached && Date.now() - cached.at < 15 * 60 * 1000) return cached.feed;
  const [comets, approaches, telescopes] = await Promise.all([
    Promise.all(COMETS.map(async (id) => {
      try {
        return await loadComet(id);
      } catch {
        return null;
      }
    })),
    loadApproaches().then((rows) => ({ ok: true as const, rows })).catch(() => ({ ok: false as const, rows: [] as SkyApproach[] })),
    loadTelescopes().catch(() => [] as SkyTelescope[]),
  ]);
  const note = [
    comets.some(Boolean) ? "" : "JPL comet elements have not arrived.",
    approaches.ok
      ? (approaches.rows.length ? "" : "No comet passes inside 2 AU of Earth in the next 180 days.")
      : "The JPL close-approach list has not arrived.",
    telescopes.length ? "" : "Telescope elements have not arrived.",
  ].filter(Boolean).join(" ");
  const feed: SkyFeed = {
    at: Date.now(),
    comets: comets.filter((orbit): orbit is CometOrbit => Boolean(orbit)),
    approaches: approaches.rows,
    telescopes,
    note,
  };
  if (feed.comets.length) cached = { at: Date.now(), feed };
  return feed;
}
