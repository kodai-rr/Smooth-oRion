import { inflateRawSync } from "node:zlib";
import {
  baselinePicture,
  baselineZones,
  circleRing,
  classifyGdelt,
  classifyQuake,
  classifyReliefCause,
  classifyStorm,
  classifyVolcano,
  mergeSafetyZones,
  type SafetyPicture,
  type SafetyZone,
} from "./safety-zones";

const UA = { Accept: "application/json, text/plain, */*", "User-Agent": "SmoothOrion/1.0" };

const VOLCANO_FIX: Record<string, { lat: number; lon: number }> = {
  kilauea: { lat: 19.421, lon: -155.287 },
  "great sitkin": { lat: 52.076, lon: -176.13 },
  "ahyi seamount": { lat: 20.42, lon: 145.03 },
  "mount spurr": { lat: 61.299, lon: -152.251 },
  shishaldin: { lat: 54.756, lon: -163.97 },
  cleveland: { lat: 52.825, lon: -169.944 },
  atka: { lat: 52.331, lon: -174.139 },
  semisopchnoi: { lat: 51.93, lon: 179.58 },
  takawangha: { lat: 51.873, lon: -178.006 },
  "mauna loa": { lat: 19.475, lon: -155.608 },
};

let cached: { at: number; picture: SafetyPicture } | null = null;
let pending: Promise<SafetyPicture> | null = null;

async function readText(url: string, timeoutMs: number) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: UA,
    cache: "no-store",
    redirect: "follow",
  });
  if (!response.ok) throw new Error(String(response.status));
  return response.text();
}

async function readBuffer(url: string, timeoutMs: number) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: UA,
    cache: "no-store",
    redirect: "follow",
  });
  if (!response.ok) throw new Error(String(response.status));
  return Buffer.from(await response.arrayBuffer());
}

function unzipFirst(buffer: Buffer) {
  if (buffer.length < 30 || buffer.readUInt32LE(0) !== 0x04034b50) throw new Error("Not a zip");
  const method = buffer.readUInt16LE(8);
  const compressed = buffer.readUInt32LE(18);
  const nameLen = buffer.readUInt16LE(26);
  const extraLen = buffer.readUInt16LE(28);
  const start = 30 + nameLen + extraLen;
  const slice = buffer.subarray(start, start + compressed);
  if (method === 0) return slice.toString("utf8");
  if (method === 8) return inflateRawSync(slice).toString("utf8");
  throw new Error("Unsupported zip method");
}

function liveZone(
  id: string,
  name: string,
  level: SafetyZone["level"],
  cause: SafetyZone["cause"],
  summary: string,
  lat: number,
  lon: number,
  radiusKm: number,
  source: string,
  updatedAt: number,
): SafetyZone | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return {
    id,
    name,
    level,
    cause,
    summary,
    updatedAt,
    source,
    lat,
    lon,
    ring: circleRing(lat, lon, radiusKm),
    live: true,
  };
}

async function loadUsgsQuakes(): Promise<SafetyZone[]> {
  const payload = JSON.parse(await readText("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson", 4500)) as {
    features?: { id?: string; properties?: { mag?: number; place?: string; time?: number; updated?: number; title?: string }; geometry?: { coordinates?: number[] } }[];
  };
  return (payload.features ?? []).flatMap((feature) => {
    const [lon, lat] = feature.geometry?.coordinates ?? [];
    const mag = Number(feature.properties?.mag) || 0;
    if (mag < 5.5) return [];
    const level = classifyQuake(mag);
    const place = String(feature.properties?.place ?? "Earthquake").slice(0, 80);
    const zone = liveZone(
      `quake:${feature.id ?? `${lat}:${lon}`}`,
      `M ${mag.toFixed(1)} ${place}`,
      level,
      "seismic",
      `USGS reported a magnitude ${mag.toFixed(1)} earthquake near ${place}.`,
      lat,
      lon,
      mag >= 6.5 ? 220 : 140,
      "USGS Earthquake Hazards Program",
      Number(feature.properties?.updated || feature.properties?.time) || Date.now(),
    );
    return zone ? [zone] : [];
  }).slice(0, 12);
}

async function loadNoaaStorms(): Promise<SafetyZone[]> {
  const payload = JSON.parse(await readText("https://www.nhc.noaa.gov/CurrentStorms.json", 4500)) as {
    activeStorms?: { id?: string; name?: string; classification?: string; latitude?: string; longitude?: string; intensity?: string; lastUpdate?: string }[];
  };
  return (payload.activeStorms ?? []).flatMap((storm) => {
    const lat = Number(String(storm.latitude ?? "").replace(/[^\d.+-]/g, ""));
    const lon = Number(String(storm.longitude ?? "").replace(/[^\d.+-]/g, ""));
    const wind = Number(storm.intensity) || 0;
    const kind = String(storm.classification ?? "Storm");
    const zone = liveZone(
      `storm:${storm.id ?? storm.name}`,
      storm.name || "Tropical storm",
      classifyStorm(kind, wind),
      "severe-storm",
      `${kind}${wind ? ` with winds near ${wind} kt` : ""} from the NOAA National Hurricane Center.`,
      lat,
      lon,
      280,
      "NOAA National Hurricane Center",
      storm.lastUpdate ? Date.parse(storm.lastUpdate) || Date.now() : Date.now(),
    );
    return zone ? [zone] : [];
  });
}

async function loadUsgsVolcanoes(): Promise<SafetyZone[]> {
  const payload = JSON.parse(await readText("https://volcanoes.usgs.gov/hans-public/api/volcano/getElevatedVolcanoes", 4500)) as {
    volcano_name?: string;
    alert_level?: string;
    color_code?: string;
    sent_utc?: string;
    vnum?: string;
  }[];
  return (Array.isArray(payload) ? payload : []).flatMap((item) => {
    const name = String(item.volcano_name ?? "Volcano");
    const fix = VOLCANO_FIX[name.toLowerCase()];
    if (!fix) return [];
    const alert = String(item.alert_level ?? "ADVISORY");
    const color = String(item.color_code ?? "");
    const zone = liveZone(
      `volcano:${item.vnum ?? name}`,
      name,
      classifyVolcano(alert, color),
      "volcanic",
      `USGS volcano alert ${alert}${color ? ` / ${color}` : ""} for ${name}.`,
      fix.lat,
      fix.lon,
      90,
      "USGS Volcano Hazards Program",
      item.sent_utc ? Date.parse(`${item.sent_utc}Z`) || Date.now() : Date.now(),
    );
    return zone ? [zone] : [];
  });
}

async function loadGdacs(): Promise<SafetyZone[]> {
  const payload = JSON.parse(await readText("https://www.gdacs.org/gdacsapi/api/events/geteventlist/EVENTS4APP", 5000)) as {
    features?: { properties?: { eventtype?: string; eventid?: number; name?: string; alertlevel?: string; fromdate?: string; description?: string; severitydata?: { severity?: number } }; geometry?: { coordinates?: number[] } }[];
  };
  return (payload.features ?? []).flatMap((feature) => {
    const type = String(feature.properties?.eventtype ?? "");
    if (type !== "TC" && type !== "VO" && type !== "EQ") return [];
    const [lon, lat] = feature.geometry?.coordinates ?? [];
    const alert = String(feature.properties?.alertlevel ?? "Green");
    const level = /red/i.test(alert) ? "danger" : /orange/i.test(alert) ? "caution" : type === "EQ" ? "caution" : "caution";
    if (type === "EQ" && !/orange|red/i.test(alert)) return [];
    const cause = type === "TC" ? "severe-storm" : type === "VO" ? "volcanic" : "seismic";
    const name = String(feature.properties?.name || feature.properties?.description || "GDACS event").slice(0, 80);
    const zone = liveZone(
      `gdacs:${type}:${feature.properties?.eventid ?? name}`,
      name,
      level,
      cause,
      `${name}. GDACS alert level ${alert}.`,
      lat,
      lon,
      type === "TC" ? 320 : 120,
      "GDACS / European Commission",
      feature.properties?.fromdate ? Date.parse(feature.properties.fromdate) || Date.now() : Date.now(),
    );
    return zone ? [zone] : [];
  }).slice(0, 10);
}

async function loadEonetStorms(): Promise<SafetyZone[]> {
  const payload = JSON.parse(await readText("https://eonet.gsfc.nasa.gov/api/v3/events?status=open&category=severeStorms&limit=12", 4500)) as {
    events?: { id?: string; title?: string; geometry?: { date?: string; coordinates?: number[] }[] }[];
  };
  return (payload.events ?? []).flatMap((event) => {
    const geometry = event.geometry?.[event.geometry.length - 1];
    const [lon, lat] = geometry?.coordinates ?? [];
    const zone = liveZone(
      `eonet:${event.id}`,
      String(event.title ?? "Severe storm").slice(0, 80),
      classifyStorm(String(event.title ?? "storm")),
      "severe-storm",
      `${event.title ?? "Severe storm"} from NASA EONET open events.`,
      lat,
      lon,
      260,
      "NASA EONET",
      geometry?.date ? Date.parse(geometry.date) || Date.now() : Date.now(),
    );
    return zone ? [zone] : [];
  });
}

async function loadGdelt(): Promise<SafetyZone[]> {
  const listing = await readText("https://data.gdeltproject.org/gdeltv2/lastupdate.txt", 4500);
  const exportUrl = listing.split(/\s+/).find((part) => part.endsWith(".export.CSV.zip"));
  if (!exportUrl) return [];
  const csv = unzipFirst(await readBuffer(exportUrl.replace("http://", "https://"), 7000));
  const buckets = new Map<string, { lat: number; lon: number; name: string; level: SafetyZone["level"]; cause: SafetyZone["cause"]; count: number; gold: number }>();
  const stable = new Set(["US", "UK", "CA", "AS", "NZ", "JA", "KS", "EI", "GM", "FR", "SP", "IT", "NL", "BE", "SZ", "NO", "SW", "FI", "DA", "PO", "AU", "IN", "BR", "MX", "SF"]);
  for (const line of csv.split(/\n/)) {
    const cols = line.split("\t");
    if (cols.length < 58) continue;
    const mapped = classifyGdelt(cols[28] || "", cols[29] || "", Number(cols[30]) || 0);
    if (!mapped) continue;
    const mentions = Number(cols[31]) || 0;
    const country = String(cols[53] || "");
    if (mentions < 10) continue;
    if (!String(cols[52] || "").trim()) continue;
    if (mapped.level === "danger" && (cols[28] !== "19" && cols[28] !== "20" && cols[28] !== "18")) continue;
    if (mapped.level === "danger" && (Number(cols[30]) || 0) > -9) continue;
    if (mapped.level === "danger" && stable.has(country)) continue;
    if (mapped.cause === "civil-unrest" && stable.has(country) && mentions < 20) continue;
    const lat = Number(cols[56]);
    const lon = Number(cols[57]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const key = `${mapped.cause}:${lat.toFixed(0)}:${lon.toFixed(0)}`;
    const current = buckets.get(key);
    const name = String(cols[52] || "Conflict report").slice(0, 80);
    if (!current) buckets.set(key, { lat, lon, name, level: mapped.level, cause: mapped.cause, count: 1, gold: Number(cols[30]) || 0 });
    else {
      current.count += 1;
      if (mapped.level === "danger") current.level = "danger";
      if ((Number(cols[30]) || 0) < current.gold) {
        current.gold = Number(cols[30]) || 0;
        current.name = name;
        current.lat = lat;
        current.lon = lon;
      }
    }
  }
  return [...buckets.values()]
    .sort((left, right) => right.count - left.count || left.gold - right.gold)
    .slice(0, 16)
    .flatMap((item) => {
      const zone = liveZone(
        `gdelt:${item.cause}:${item.lat.toFixed(1)}:${item.lon.toFixed(1)}`,
        item.name,
        item.level,
        item.cause,
        `${item.count} public GDELT ${item.cause === "armed-conflict" ? "conflict" : "unrest"} reports clustered near ${item.name}.`,
        item.lat,
        item.lon,
        item.level === "danger" ? 160 : 120,
        "GDELT Project 15-minute event export",
        Date.now(),
      );
      return zone ? [zone] : [];
    });
}

async function loadReliefWeb(): Promise<SafetyZone[]> {
  const url = "https://api.reliefweb.int/v2/disasters?appname=smooth-orion&profile=list&preset=latest&limit=20&filter[field]=status&filter[value]=current";
  const payload = JSON.parse(await readText(url, 4500)) as {
    data?: { id?: string; fields?: { name?: string; type?: { name?: string }[]; primary_country?: { location?: { lat?: number; lon?: number }; name?: string }; date?: { changed?: string } } }[];
  };
  return (payload.data ?? []).flatMap((item) => {
    const fields = item.fields ?? {};
    const lat = Number(fields.primary_country?.location?.lat);
    const lon = Number(fields.primary_country?.location?.lon);
    const kind = `${fields.name ?? ""} ${(fields.type ?? []).map((entry) => entry.name).join(" ")}`;
    const mapped = classifyReliefCause(kind);
    const zone = liveZone(
      `reliefweb:${item.id ?? fields.name}`,
      String(fields.name ?? fields.primary_country?.name ?? "ReliefWeb disaster").slice(0, 80),
      mapped.level,
      mapped.cause,
      `${fields.name ?? "Current disaster"} listed by ReliefWeb for ${fields.primary_country?.name ?? "the affected country"}.`,
      lat,
      lon,
      240,
      "ReliefWeb / UN OCHA",
      fields.date?.changed ? Date.parse(fields.date.changed) || Date.now() : Date.now(),
    );
    return zone ? [zone] : [];
  });
}

async function settle<T>(load: () => Promise<T>, empty: T) {
  try {
    return await load();
  } catch {
    return empty;
  }
}

export async function safetyPicture(localOnly = false): Promise<SafetyPicture> {
  if (localOnly) return baselinePicture(["Local-only mode is on. Showing the built-in public regional baseline."]);
  if (cached && Date.now() - cached.at < 90_000) return cached.picture;
  if (pending) return pending;
  pending = (async () => {
    const notes: string[] = [];
    const sources = ["Built-in public regional baseline"];
    const [quakes, storms, volcanoes, gdacs, eonet, gdelt, relief] = await Promise.all([
      settle(loadUsgsQuakes, []),
      settle(loadNoaaStorms, []),
      settle(loadUsgsVolcanoes, []),
      settle(loadGdacs, []),
      settle(loadEonetStorms, []),
      settle(loadGdelt, []),
      settle(loadReliefWeb, []),
    ]);
    if (quakes.length) sources.push("USGS earthquakes");
    else notes.push("USGS earthquake feed did not add zones on this pass.");
    if (storms.length) sources.push("NOAA storms");
    if (volcanoes.length) sources.push("USGS volcano alerts");
    if (gdacs.length) sources.push("GDACS");
    if (eonet.length) sources.push("NASA EONET storms");
    if (gdelt.length) sources.push("GDELT conflict export");
    else notes.push("GDELT conflict export was slow or empty; baseline conflict regions stay on the map.");
    if (relief.length) sources.push("ReliefWeb");
    else notes.push("ReliefWeb needs an approved app name, so this pass uses GDELT, GDACS, USGS, NOAA, and the built-in baseline.");
    const live = [...quakes, ...storms, ...volcanoes, ...gdacs, ...eonet, ...gdelt, ...relief];
    const picture: SafetyPicture = {
      at: Date.now(),
      zones: mergeSafetyZones(baselineZones(), live),
      notes: notes.length ? notes : ["Live public safety feeds updated the Ground zones."],
      sources,
    };
    cached = { at: Date.now(), picture };
    return picture;
  })().finally(() => {
    pending = null;
  });
  return pending;
}
