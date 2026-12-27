import {
  baselineBunkers,
  baselineNuclearPicture,
  mergeBunkers,
  overpassQuery,
  parseOverpassBunkers,
  validBBox,
  type Bunker,
  type NuclearPicture,
} from "./nuclear-risk";

const UA = { Accept: "application/json, text/plain, */*", "User-Agent": "SmoothOrion/1.0 (public bunker overlay)" };
const ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];

const cache = new Map<string, { at: number; bunkers: Bunker[] }>();

function cacheKey(south: number, west: number, north: number, east: number) {
  return [south, west, north, east].map((value) => value.toFixed(2)).join(":");
}

async function readOverpass(query: string) {
  let lastError: unknown;
  for (const endpoint of ENDPOINTS) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { ...UA, "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(12_000),
        cache: "no-store",
      });
      if (response.status === 429 || response.status === 504) throw new Error(String(response.status));
      if (!response.ok) throw new Error(String(response.status));
      return await response.json();
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Overpass unavailable");
}

export async function nuclearPicture(options: {
  localOnly?: boolean;
  south?: number;
  west?: number;
  north?: number;
  east?: number;
} = {}): Promise<NuclearPicture> {
  const picture = baselineNuclearPicture();
  if (options.localOnly) {
    return baselineNuclearPicture(["Local-only mode is on. Showing the built-in public nuclear-risk model and bunker baseline."]);
  }
  const south = Number(options.south);
  const west = Number(options.west);
  const north = Number(options.north);
  const east = Number(options.east);
  if (!validBBox(south, west, north, east)) return picture;

  const key = cacheKey(south, west, north, east);
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < 10 * 60_000) {
    return {
      ...picture,
      bunkers: mergeBunkers(baselineBunkers(), cached.bunkers),
      notes: ["OpenStreetMap bunker enrichment is cached for this view."],
      sources: [...picture.sources, "OpenStreetMap Overpass"],
    };
  }

  try {
    const payload = await readOverpass(overpassQuery(south, west, north, east));
    const live = parseOverpassBunkers(payload);
    cache.set(key, { at: Date.now(), bunkers: live });
    while (cache.size > 40) {
      const oldest = cache.keys().next().value;
      if (oldest) cache.delete(oldest);
    }
    return {
      ...picture,
      at: Date.now(),
      bunkers: mergeBunkers(baselineBunkers(), live),
      notes: live.length
        ? [`Enriched ${live.length} public OpenStreetMap shelter or bunker features in this view.`]
        : ["OpenStreetMap returned no extra bunkers in this view. Built-in public hubs stay on the map."],
      sources: live.length ? [...picture.sources, "OpenStreetMap Overpass"] : picture.sources,
    };
  } catch {
    return baselineNuclearPicture(["OpenStreetMap Overpass was rate-limited or offline. Showing the built-in public bunker baseline."]);
  }
}
