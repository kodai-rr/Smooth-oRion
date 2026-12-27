import { degreesLat, degreesLong, eciToGeodetic, gstime, propagate, twoline2satrec } from "satellite.js";
import { publicFeeds } from "./feed-engine";

export type EyeBox = {
  id: string;
  label: string;
  lamin: number;
  lomin: number;
  lamax: number;
  lomax: number;
};

export const EYE_BOXES: EyeBox[] = [
  { id: "atlantic", label: "North Atlantic", lamin: 20, lomin: -80, lamax: 65, lomax: 10 },
  { id: "europe", label: "Europe", lamin: 35, lomin: -12, lamax: 62, lomax: 32 },
  { id: "pacific", label: "West Pacific", lamin: 10, lomin: 110, lamax: 50, lomax: 180 },
  { id: "americas", label: "Americas", lamin: -40, lomin: -130, lamax: 55, lomax: -35 },
];

export const EYE_LAYERS = ["flight", "military", "satellite", "quake", "storm", "launch", "event"] as const;
export type EyeLayer = (typeof EYE_LAYERS)[number];
export type SignalLayer = EyeLayer | "lane" | "camera";

export type Marker = {
  id: string;
  layer: SignalLayer;
  title: string;
  detail: string;
  lat: number;
  lon: number;
  heading?: number;
  orbit?: [number, number][];
  period?: number;
  epoch?: number;
  alt?: number;
  speed?: number;
  vertical?: number;
  country?: string;
  still?: string;
  credit?: string;
};

export type EyePicture = {
  box: string;
  label: string;
  at: number;
  markers: Marker[];
  counts: Record<EyeLayer, number>;
  notes: string[];
};

const SAT_GROUPS = [
  { id: "stations", cap: 40 },
  { id: "gps-ops", cap: 40 },
  { id: "visual", cap: 80 },
  { id: "science", cap: 40 },
  { id: "starlink", cap: 120 },
] as const;

const TELESCOPE = /HUBBLE|\bHST\b|CHANDRA|XMM|IXPE|\bTESS\b|FERMI|SWIFT|NUSTAR|INTEGRAL|SPEKTR/i;

export function eyeBox(id: string | null) {
  return EYE_BOXES.find((box) => box.id === id) ?? EYE_BOXES[0];
}

function sample<T>(items: T[], max: number) {
  if (items.length <= max) return items;
  const step = items.length / max;
  const picked: T[] = [];
  for (let index = 0; index < max; index += 1) picked.push(items[Math.floor(index * step)]);
  return picked;
}

function coordinatePair(value: unknown): number[] {
  let cursor = value;
  while (Array.isArray(cursor) && Array.isArray(cursor[0])) cursor = cursor[0];
  return Array.isArray(cursor) ? cursor : [];
}

async function readText(url: string, timeoutMs: number) {
  return publicFeeds.readText({
    id: `eye:${url}`,
    url,
    timeoutMs,
    ttlMs: Math.max(8_000, timeoutMs),
    staleMs: 90_000,
  });
}

function slot<T>(ttl: number) {
  let cached: { at: number; value: T } | null = null;
  let pending: Promise<T> | null = null;
  return async (load: () => Promise<T>, empty: T) => {
    if (cached && Date.now() - cached.at < ttl) return cached.value;
    if (pending) return pending;
    pending = load()
      .then((value) => {
        cached = { at: Date.now(), value };
        return value;
      })
      .catch(() => cached?.value ?? empty)
      .finally(() => {
        pending = null;
      });
    return pending;
  };
}

const flightsOf = new Map<string, ReturnType<typeof slot<Marker[]>>>();
const militaryOf = slot<Marker[]>(12_000);
const quakesOf = slot<Marker[]>(60_000);
const satsOf = slot<Marker[]>(45_000);
const stormsOf = slot<Marker[]>(120_000);
const launchesOf = slot<Marker[]>(180_000);
const eventsOf = slot<Marker[]>(120_000);

async function loadFlights(box: EyeBox) {
  let load = flightsOf.get(box.id);
  if (!load) {
    load = slot<Marker[]>(12_000);
    flightsOf.set(box.id, load);
  }
  return load(async () => {
    const url = `https://opensky-network.org/api/states/all?lamin=${box.lamin}&lomin=${box.lomin}&lamax=${box.lamax}&lomax=${box.lomax}`;
    try {
      const payload = JSON.parse(await readText(url, 4500)) as { states?: unknown[][] | null };
      const rows = Array.isArray(payload.states) ? payload.states : [];
      const flights = sample(
        rows.flatMap((row) => {
          const lat = Number(row[6]);
          const lon = Number(row[5]);
          if (!Number.isFinite(lat) || !Number.isFinite(lon)) return [];
          const call = String(row[1] ?? "").trim() || String(row[0] ?? "flight");
          const alt = Math.round(Number(row[7]) || 0);
          const vel = Math.round(Number(row[9]) || 0);
          const heading = Number(row[10]);
          const head = Number.isFinite(heading) ? Math.round(heading) : undefined;
          const vertical = Number(row[11]);
          const country = String(row[2] ?? "").trim();
          return [{
            id: `flight:${row[0]}`,
            layer: "flight" as const,
            title: call,
            detail: `${alt} m · ${vel} m/s${head != null ? ` · ${head}°` : ""}`,
            lat,
            lon,
            heading: head,
            alt,
            speed: vel,
            vertical: Number.isFinite(vertical) ? Math.round(vertical * 10) / 10 : undefined,
            country: country || undefined,
          }];
        }),
        280,
      );
      if (flights.length) return flights;
    } catch {
      // OpenSky can be unreachable. The public ADS-B window below is the fallback.
    }
    const lat = (box.lamin + box.lamax) / 2;
    const lon = (box.lomin + box.lomax) / 2;
    const payload = JSON.parse(await readText(`https://api.adsb.lol/v2/lat/${lat.toFixed(2)}/lon/${lon.toFixed(2)}/dist/250`, 4500)) as { ac?: Record<string, unknown>[] };
    return sample(
      (payload.ac ?? []).flatMap((row) => {
        const plat = Number(row.lat);
        const plon = Number(row.lon);
        if (!Number.isFinite(plat) || !Number.isFinite(plon)) return [];
        if (plat < box.lamin || plat > box.lamax || plon < box.lomin || plon > box.lomax) return [];
        const call = String(row.flight ?? row.r ?? row.hex ?? "flight").trim();
        const feet = Number(row.alt_baro);
        const alt = Number.isFinite(feet) ? Math.round(feet * 0.3048) : 0;
        const knots = Number(row.gs);
        const vel = Number.isFinite(knots) ? Math.round(knots * 0.514444) : 0;
        const heading = Number(row.track);
        const head = Number.isFinite(heading) ? Math.round(heading) : undefined;
        const rate = Number(row.baro_rate);
        return [{
          id: `flight:${row.hex ?? call}`,
          layer: "flight" as const,
          title: call,
          detail: `${alt} m · ${vel} m/s${head != null ? ` · ${head}°` : ""}`,
          lat: plat,
          lon: plon,
          heading: head,
          alt,
          speed: vel,
          vertical: Number.isFinite(rate) ? Math.round((rate * 0.00508) * 10) / 10 : undefined,
        }];
      }),
      280,
    );
  }, []);
}

async function loadMilitary() {
  return militaryOf(async () => {
    const payload = JSON.parse(await readText("https://api.adsb.lol/v2/mil", 4500)) as { ac?: Record<string, unknown>[] };
    return (payload.ac ?? []).flatMap((row) => {
      const lat = Number(row.lat);
      const lon = Number(row.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return [];
      const call = String(row.flight ?? row.r ?? row.hex ?? "military").trim();
      const alt = Math.round(Number(row.alt_baro) || 0);
      const heading = Number(row.track);
      const head = Number.isFinite(heading) ? Math.round(heading) : undefined;
      return [{ id: `mil:${row.hex ?? call}`, layer: "military" as const, title: call, detail: `${alt} ft · public ADS-B${head != null ? ` · ${head}°` : ""}`, lat, lon, heading: head }];
    });
  }, []);
}

function parseLatLon(lat: string, lon: string) {
  const latMatch = /^(-?\d+(?:\.\d+)?)([NS])$/i.exec(lat.trim());
  const lonMatch = /^(-?\d+(?:\.\d+)?)([EW])$/i.exec(lon.trim());
  if (!latMatch || !lonMatch) return null;
  const latitude = Number(latMatch[1]) * (latMatch[2].toUpperCase() === "S" ? -1 : 1);
  const longitude = Number(lonMatch[1]) * (lonMatch[2].toUpperCase() === "W" ? -1 : 1);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  return { lat: latitude, lon: longitude };
}

function tleRecords(text: string) {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const records: { name: string; one: string; two: string }[] = [];
  for (let index = 0; index < lines.length; ) {
    if (lines[index].startsWith("1 ") && lines[index + 1]?.startsWith("2 ")) {
      records.push({ name: "Satellite", one: lines[index], two: lines[index + 1] });
      index += 2;
    } else if (lines[index + 1]?.startsWith("1 ") && lines[index + 2]?.startsWith("2 ")) {
      records.push({ name: lines[index].slice(0, 24).trim(), one: lines[index + 1], two: lines[index + 2] });
      index += 3;
    } else {
      index += 1;
    }
  }
  return records;
}

function placeSatellites(text: string, cap: number, group: string) {
  const now = new Date();
  const placed: Marker[] = [];
  const steps = group === "starlink" ? 12 : group === "visual" ? 20 : 32;
  const records = tleRecords(text);
  const scopes = records.filter((record) => TELESCOPE.test(record.name));
  const rest = records.filter((record) => !TELESCOPE.test(record.name));
  for (const record of [...scopes, ...sample(rest, cap)]) {
    try {
      const satrec = twoline2satrec(record.one, record.two);
      if (!satrec.no) continue;
      const periodMin = (2 * Math.PI) / satrec.no;
      if (!Number.isFinite(periodMin) || periodMin < 10 || periodMin > 24 * 60) continue;
      const orbit: [number, number][] = [];
      for (let step = 0; step < steps; step += 1) {
        const when = new Date(now.getTime() + (step / steps) * periodMin * 60_000);
        const propagated = propagate(satrec, when);
        if (!propagated || typeof propagated.position === "boolean" || !propagated.position) continue;
        const geo = eciToGeodetic(propagated.position, gstime(when));
        const lat = degreesLat(geo.latitude);
        const lon = degreesLong(geo.longitude);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
        orbit.push([Math.round(lat * 100) / 100, Math.round(lon * 100) / 100]);
      }
      if (!orbit.length) continue;
      const [lat, lon] = orbit[0];
      const next = orbit[1] ?? orbit[0];
      const heading = orbit.length > 1
        ? Math.round((Math.atan2(next[1] - lon, next[0] - lat) * 180) / Math.PI + 360) % 360
        : undefined;
      placed.push({
        id: `sat:${group}:${record.two.slice(2, 7).trim()}`,
        layer: "satellite",
        title: record.name,
        detail: `${TELESCOPE.test(record.name) ? "Telescope" : group} · ${Math.round(periodMin)} min orbit`,
        lat,
        lon,
        heading,
        orbit,
        period: periodMin,
        epoch: now.getTime(),
      });
    } catch {
      // A bad element line is skipped. The rest of the group still plots.
    }
  }
  return placed;
}

export function telescopeFixes(text: string) {
  const now = new Date();
  const angle = gstime(now);
  return tleRecords(text).flatMap((record) => {
    if (!TELESCOPE.test(record.name)) return [];
    try {
      const satrec = twoline2satrec(record.one, record.two);
      const propagated = propagate(satrec, now);
      if (!propagated || typeof propagated.position === "boolean" || !propagated.position) return [];
      const geo = eciToGeodetic(propagated.position, angle);
      const lat = degreesLat(geo.latitude);
      const lon = degreesLong(geo.longitude);
      const altKm = geo.height;
      if (![lat, lon, altKm].every(Number.isFinite)) return [];
      return [{ name: record.name, lat, lon, altKm: Math.round(altKm) }];
    } catch {
      return [];
    }
  });
}

export function satelliteFix(marker: Marker, now = Date.now()) {
  const orbit = marker.orbit;
  if (!orbit || orbit.length < 2 || !marker.period || !marker.epoch) return { lat: marker.lat, lon: marker.lon };
  const span = marker.period * 60_000;
  const elapsed = ((now - marker.epoch) % span + span) % span;
  const scaled = (elapsed / span) * orbit.length;
  const index = Math.floor(scaled) % orbit.length;
  const next = (index + 1) % orbit.length;
  const blend = scaled - Math.floor(scaled);
  const start = orbit[index];
  const end = orbit[next];
  let dlon = end[1] - start[1];
  if (dlon > 180) dlon -= 360;
  if (dlon < -180) dlon += 360;
  const lon = ((((start[1] + dlon * blend + 180) % 360) + 360) % 360) - 180;
  return { lat: start[0] + (end[0] - start[0]) * blend, lon };
}

async function loadSatellites() {
  return satsOf(async () => {
    const groups = await Promise.all(
      SAT_GROUPS.map(async (group) => {
        try {
          const text = await readText(`https://celestrak.org/NORAD/elements/gp.php?GROUP=${group.id}&FORMAT=tle`, group.id === "starlink" ? 6000 : 4000);
          return placeSatellites(text, group.cap, group.id);
        } catch {
          return [];
        }
      }),
    );
    return groups.flat();
  }, []);
}

async function loadQuakes() {
  return quakesOf(async () => {
    const payload = JSON.parse(await readText("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson", 4500)) as {
      features?: { id?: string; properties?: { mag?: number; place?: string }; geometry?: { coordinates?: number[] } }[];
    };
    return (payload.features ?? [])
      .flatMap((feature) => {
        const [lon, lat] = feature.geometry?.coordinates ?? [];
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) return [];
        const mag = Math.round((Number(feature.properties?.mag) || 0) * 10) / 10;
        return [{ id: `quake:${feature.id}`, layer: "quake" as const, title: `M ${mag}`, detail: String(feature.properties?.place ?? "Earthquake").slice(0, 80), lat, lon }];
      })
      .sort((left, right) => Number(right.title.slice(2)) - Number(left.title.slice(2)))
      .slice(0, 24);
  }, []);
}

async function loadStorms() {
  return stormsOf(async () => {
    const payload = JSON.parse(await readText("https://www.nhc.noaa.gov/CurrentStorms.json", 4500)) as {
      activeStorms?: { id?: string; name?: string; classification?: string; latitude?: string; longitude?: string; intensity?: string }[];
    };
    return (payload.activeStorms ?? []).flatMap((storm) => {
      const point = parseLatLon(String(storm.latitude ?? ""), String(storm.longitude ?? ""));
      if (!point) return [];
      return [{
        id: `storm:${storm.id ?? storm.name}`,
        layer: "storm" as const,
        title: storm.name || "Storm",
        detail: `${storm.classification ?? "Storm"}${storm.intensity ? ` · ${storm.intensity} kt` : ""}`,
        ...point,
      }];
    });
  }, []);
}

async function loadLaunches() {
  return launchesOf(async () => {
    const payload = JSON.parse(await readText("https://ll.thespacedevs.com/2.2.0/launch/upcoming/?limit=8", 4500)) as {
      results?: { id?: string; name?: string; net?: string; pad?: { latitude?: number | string; longitude?: number | string; name?: string } }[];
    };
    return (payload.results ?? []).flatMap((launch) => {
      const lat = Number(launch.pad?.latitude);
      const lon = Number(launch.pad?.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return [];
      const net = launch.net ? Date.parse(launch.net) : Number.NaN;
      return [{
        id: `launch:${launch.id ?? launch.name}`,
        layer: "launch" as const,
        title: String(launch.name ?? "Launch").slice(0, 80),
        detail: launch.net ? new Date(launch.net).toUTCString() : launch.pad?.name || "Upcoming",
        lat,
        lon,
        heading: 78,
        epoch: Number.isFinite(net) ? net : undefined,
      }];
    });
  }, []);
}

async function loadEvents() {
  return eventsOf(async () => {
    const payload = JSON.parse(await readText("https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=24", 4500)) as {
      events?: { id?: string; title?: string; categories?: { title?: string }[]; geometry?: { coordinates?: number[] }[] }[];
    };
    return (payload.events ?? []).flatMap((event) => {
      const geometry = event.geometry?.[event.geometry.length - 1];
      const [lon, lat] = coordinatePair(geometry?.coordinates);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return [];
      return [{
        id: `event:${event.id}`,
        layer: "event" as const,
        title: String(event.title ?? "Event").slice(0, 80),
        detail: event.categories?.[0]?.title || "Earth event",
        lat,
        lon,
      }];
    });
  }, []);
}

export async function eyePicture(boxId: string | null): Promise<EyePicture> {
  const box = eyeBox(boxId);
  const [flights, military, satellites, quakes, storms, launches, events] = await Promise.all([
    loadFlights(box),
    loadMilitary(),
    loadSatellites(),
    loadQuakes(),
    loadStorms(),
    loadLaunches(),
    loadEvents(),
  ]);
  const groups: Record<EyeLayer, Marker[]> = { flight: flights, military, satellite: satellites, quake: quakes, storm: storms, launch: launches, event: events };
  const notes: string[] = [];
  if (!flights.length) notes.push("Civil flights are quiet in this window.");
  if (!military.length) notes.push("No military ADS-B right now.");
  if (!satellites.length) notes.push("Orbital elements have not arrived yet.");
  const markers = EYE_LAYERS.flatMap((layer) => groups[layer]);
  return {
    box: box.id,
    label: box.label,
    at: Date.now(),
    markers,
    counts: {
      flight: flights.length,
      military: military.length,
      satellite: satellites.length,
      quake: quakes.length,
      storm: storms.length,
      launch: launches.length,
      event: events.length,
    },
    notes,
  };
}
