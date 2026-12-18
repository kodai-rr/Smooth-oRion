import { Body, GeoVector, HelioVector, JupiterMoons } from "astronomy-engine";

export type WorldId =
  | "Sun"
  | "Mercury"
  | "Venus"
  | "Earth"
  | "Moon"
  | "Mars"
  | "Jupiter"
  | "Saturn"
  | "Uranus"
  | "Neptune"
  | "Pluto";

export type WorldKind = "star" | "planet" | "moon" | "dwarf";
export type WorldLook = "sun" | "rock" | "cloud" | "earth" | "dust" | "band" | "ring" | "ice";

export type Dossier = {
  radiusKm: number;
  look: WorldLook;
  light: string;
  shade: string;
  limb: string;
  atmosphere: string;
  moons: string;
  surface: string;
};

export type World = {
  id: WorldId;
  label: string;
  kind: WorldKind;
  color: string;
  days: number;
  span: number;
};

export const WORLDS: World[] = [
  { id: "Sun", label: "Sun", kind: "star", color: "#ffd27a", days: 0, span: 50 },
  { id: "Mercury", label: "Mercury", kind: "planet", color: "#c8beb2", days: 87.969, span: 0.48 },
  { id: "Venus", label: "Venus", kind: "planet", color: "#f0d7a2", days: 224.701, span: 0.73 },
  { id: "Earth", label: "Earth", kind: "planet", color: "#5ce1ff", days: 365.256, span: 1.02 },
  { id: "Moon", label: "Moon", kind: "moon", color: "#f4f0e8", days: 27.322, span: 0.0027 },
  { id: "Mars", label: "Mars", kind: "planet", color: "#e07a4c", days: 686.98, span: 1.67 },
  { id: "Jupiter", label: "Jupiter", kind: "planet", color: "#e2b07a", days: 4332.59, span: 5.46 },
  { id: "Saturn", label: "Saturn", kind: "planet", color: "#ead7a8", days: 10759.22, span: 10.12 },
  { id: "Uranus", label: "Uranus", kind: "planet", color: "#9be7e0", days: 30688.5, span: 20.1 },
  { id: "Neptune", label: "Neptune", kind: "planet", color: "#6aa4ff", days: 60195, span: 30.3 },
  { id: "Pluto", label: "Pluto", kind: "dwarf", color: "#d7c6b4", days: 90560, span: 49.3 },
];

export const DOSSIER: Record<WorldId, Dossier> = {
  Sun: {
    radiusKm: 695700,
    look: "sun",
    light: "#fff6d8",
    shade: "#e08a1e",
    limb: "rgba(255, 186, 72, 0.72)",
    atmosphere: "Photosphere, chromosphere, and a hot corona.",
    moons: "None",
    surface: "The photosphere is the visible surface.",
  },
  Mercury: {
    radiusKm: 2439.4,
    look: "rock",
    light: "#d9d3cb",
    shade: "#6e675f",
    limb: "",
    atmosphere: "A thin exosphere of oxygen, sodium, hydrogen, helium, and potassium.",
    moons: "None",
    surface: "A cratered rocky surface.",
  },
  Venus: {
    radiusKm: 6051.8,
    look: "cloud",
    light: "#fff4d2",
    shade: "#c4a36a",
    limb: "rgba(255, 226, 164, 0.82)",
    atmosphere: "A thick carbon-dioxide atmosphere with sulfuric-acid clouds.",
    moons: "None",
    surface: "Hidden by a global cloud deck. The globe map is Magellan radar.",
  },
  Earth: {
    radiusKm: 6371,
    look: "earth",
    light: "#9fd4ff",
    shade: "#0c3d66",
    limb: "rgba(126, 198, 255, 0.8)",
    atmosphere: "Nitrogen and oxygen, with water clouds.",
    moons: "The Moon",
    surface: "Street map, with published street-level photos where a frame exists.",
  },
  Moon: {
    radiusKm: 1737.4,
    look: "dust",
    light: "#f3f1ec",
    shade: "#8a8680",
    limb: "",
    atmosphere: "No substantial atmosphere.",
    moons: "None",
    surface: "Maria, highlands, and impact craters.",
  },
  Mars: {
    radiusKm: 3389.5,
    look: "dust",
    light: "#e7a07a",
    shade: "#7a3118",
    limb: "rgba(232, 146, 104, 0.55)",
    atmosphere: "A thin carbon-dioxide atmosphere.",
    moons: "Phobos and Deimos.",
    surface: "A rocky surface with ice caps and a thin atmosphere.",
  },
  Jupiter: {
    radiusKm: 69911,
    look: "band",
    light: "#f3d2a8",
    shade: "#8a5a32",
    limb: "rgba(236, 196, 146, 0.5)",
    atmosphere: "Hydrogen and helium, with cloud bands.",
    moons: "This model follows Io, Europa, Ganymede, and Callisto.",
    surface: "No solid surface. The visible face is cloud bands.",
  },
  Saturn: {
    radiusKm: 58232,
    look: "ring",
    light: "#f3e6c4",
    shade: "#b08a52",
    limb: "rgba(236, 214, 160, 0.48)",
    atmosphere: "Hydrogen and helium, wrapped by a bright ring system.",
    moons: "Not tracked in this model.",
    surface: "No solid surface. A broad ring system orbits the planet.",
  },
  Uranus: {
    radiusKm: 25362,
    look: "ice",
    light: "#d7fffb",
    shade: "#3a9e9a",
    limb: "rgba(176, 245, 236, 0.62)",
    atmosphere: "Hydrogen, helium, and methane.",
    moons: "Not tracked in this model.",
    surface: "No solid surface. Methane in the atmosphere colors the planet.",
  },
  Neptune: {
    radiusKm: 24622,
    look: "ice",
    light: "#9eb6ff",
    shade: "#1a2f88",
    limb: "rgba(120, 156, 255, 0.62)",
    atmosphere: "Hydrogen, helium, and methane.",
    moons: "Not tracked in this model.",
    surface: "No solid surface. Methane in the atmosphere colors the planet.",
  },
  Pluto: {
    radiusKm: 1188.3,
    look: "dust",
    light: "#f0e4d4",
    shade: "#8d715c",
    limb: "rgba(226, 196, 166, 0.35)",
    atmosphere: "A thin nitrogen atmosphere when Pluto is nearer the Sun.",
    moons: "Not tracked in this model.",
    surface: "Ice, nitrogen plains, and a thin atmosphere near perihelion.",
  },
};

const BODY: Record<Exclude<WorldId, "Sun">, Body> = {
  Mercury: Body.Mercury,
  Venus: Body.Venus,
  Earth: Body.Earth,
  Moon: Body.Moon,
  Mars: Body.Mars,
  Jupiter: Body.Jupiter,
  Saturn: Body.Saturn,
  Uranus: Body.Uranus,
  Neptune: Body.Neptune,
  Pluto: Body.Pluto,
};

const AU_KM = 149_597_870.7;
const LIGHT_KM_S = 299_792.458;
const OBLIQUITY = (23.4392911 * Math.PI) / 180;
const COS_OBL = Math.cos(OBLIQUITY);
const SIN_OBL = Math.sin(OBLIQUITY);

export type SkyPoint = { x: number; y: number; z: number };

export type SolarReading = {
  id: WorldId;
  label: string;
  kind: WorldKind;
  color: string;
  periodDays: number;
  sunAu: number;
  earthAu: number;
  sunKm: number;
  earthKm: number;
  longitude: number;
  latitude: number;
  speed: number;
  lightMinutes: number;
  at: Date;
};

function length(point: SkyPoint) {
  return Math.hypot(point.x, point.y, point.z);
}

function frameOf(vector: { x: number; y: number; z: number }): SkyPoint {
  return {
    x: vector.x,
    y: vector.y * COS_OBL + vector.z * SIN_OBL,
    z: -vector.y * SIN_OBL + vector.z * COS_OBL,
  };
}

export function worldById(id: WorldId) {
  return WORLDS.find((world) => world.id === id) ?? WORLDS[0];
}

export function helioPoint(id: WorldId, date: Date): SkyPoint {
  if (id === "Sun") return { x: 0, y: 0, z: 0 };
  return frameOf(HelioVector(BODY[id], date));
}

export function geoPoint(id: WorldId, date: Date): SkyPoint {
  if (id === "Earth") return { x: 0, y: 0, z: 0 };
  if (id === "Sun") return frameOf(GeoVector(Body.Sun, date, false));
  if (id === "Moon") return frameOf(GeoVector(Body.Moon, date, false));
  const here = helioPoint(id, date);
  const earth = helioPoint("Earth", date);
  return { x: here.x - earth.x, y: here.y - earth.y, z: here.z - earth.z };
}

export function jovianMoons(date: Date) {
  const info = JupiterMoons(date);
  return (
    [
      ["io", "Io"],
      ["europa", "Europa"],
      ["ganymede", "Ganymede"],
      ["callisto", "Callisto"],
    ] as const
  ).map(([key, label]) => ({ label, ...frameOf(info[key]) }));
}

export function trajectory(id: WorldId, date: Date, steps = 180): SkyPoint[] {
  const world = worldById(id);
  if (world.days <= 0) return [];
  const span = world.days * 86_400_000;
  const points: SkyPoint[] = [];
  for (let step = 0; step < steps; step += 1) {
    const when = new Date(date.getTime() - span / 2 + (step / steps) * span);
    points.push(id === "Moon" ? geoPoint("Moon", when) : helioPoint(id, when));
  }
  return points;
}

export function solarReading(id: WorldId, date: Date): SolarReading {
  const world = worldById(id);
  const here = helioPoint(id, date);
  const later = helioPoint(id, new Date(date.getTime() + 3_600_000));
  const sunAu = length(here);
  const earthAu = length(geoPoint(id, date));
  const step = length({ x: later.x - here.x, y: later.y - here.y, z: later.z - here.z });
  const longitude = sunAu === 0 ? 0 : ((Math.atan2(here.y, here.x) * 180) / Math.PI + 360) % 360;
  const latitude = sunAu === 0 ? 0 : (Math.asin(Math.max(-1, Math.min(1, here.z / sunAu))) * 180) / Math.PI;
  return {
    id,
    label: world.label,
    kind: world.kind,
    color: world.color,
    periodDays: world.days,
    sunAu,
    earthAu,
    sunKm: sunAu * AU_KM,
    earthKm: earthAu * AU_KM,
    longitude,
    latitude,
    speed: (step * AU_KM) / 3600,
    lightMinutes: (earthAu * AU_KM) / LIGHT_KM_S / 60,
    at: date,
  };
}
