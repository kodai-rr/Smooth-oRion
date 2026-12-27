export type MapStyle = "tactical" | "radar" | "night" | "minimal" | "satellite";

export const MAP_STYLES: { id: MapStyle; label: string }[] = [
  { id: "tactical", label: "Tactical" },
  { id: "radar", label: "Radar" },
  { id: "night", label: "Night" },
  { id: "satellite", label: "Satellite" },
  { id: "minimal", label: "Minimal" },
];

export const VECTOR_DARK_STYLE = "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";
export const VECTOR_LIGHT_STYLE = "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json";
export const CAMERA_STORE = "smooth-orion-sola-camera";

const ESRI_STREET = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile";
const ESRI_IMAGERY = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile";

export type MapStyleJson = {
  version: number;
  name?: string;
  sprite?: string;
  glyphs?: string;
  sources: Record<string, unknown>;
  layers: Array<Record<string, unknown> & { id: string; type?: string }>;
};

export function tileSources(style: MapStyle, z: number, x: number, y: number) {
  const imagery = style === "satellite";
  const href = imagery ? `${ESRI_IMAGERY}/${z}/${y}/${x}` : `${ESRI_STREET}/${z}/${y}/${x}`;
  return {
    href,
    fallback: href,
    proxy: `/api/tile?kind=${imagery ? "satellite" : "street"}&z=${z}&x=${x}&y=${y}`,
  };
}

export function tileCredit(style: MapStyle) {
  if (style === "satellite") return "Imagery © Esri, Maxar, Earthstar Geographics, and the GIS User Community";
  return "© OpenStreetMap contributors © CARTO";
}

export function tileKind(style: MapStyle) {
  return style === "satellite" ? "satellite" : "street";
}

export function tileUrlTemplate(style: MapStyle) {
  return `/api/tile?kind=${tileKind(style)}&z={z}&x={x}&y={y}`;
}

export function mapBackground(style: MapStyle) {
  if (style === "satellite") return "#0b1c28";
  if (style === "radar") return "#04140c";
  if (style === "night") return "#02060c";
  if (style === "minimal") return "#e6eef2";
  return "#07141c";
}

export function rasterPaint(style: MapStyle) {
  if (style === "satellite") {
    return {
      "raster-opacity": 1,
      "raster-saturation": 0,
      "raster-contrast": 0,
      "raster-brightness-min": 0,
      "raster-brightness-max": 1,
      "raster-hue-rotate": 0,
      "raster-fade-duration": 0,
      "raster-resampling": "linear" as const,
    };
  }
  return {
    "raster-opacity": 1,
    "raster-saturation": -0.52,
    "raster-contrast": 0.22,
    "raster-brightness-min": 0.02,
    "raster-brightness-max": 0.38,
    "raster-hue-rotate": 14,
    "raster-fade-duration": 0,
    "raster-resampling": "linear" as const,
  };
}

export function mapLibreStyle(style: MapStyle) {
  return {
    version: 8 as const,
    name: `sola-${style}`,
    sources: {
      basemap: {
        type: "raster" as const,
        tiles: [tileUrlTemplate(style === "satellite" ? "satellite" : "tactical")],
        tileSize: 256,
        maxzoom: 18,
        attribution: tileCredit(style),
      },
    },
    layers: [
      {
        id: "background",
        type: "background" as const,
        paint: { "background-color": mapBackground(style) },
      },
      {
        id: "basemap",
        type: "raster" as const,
        source: "basemap",
        paint: rasterPaint(style),
      },
    ],
  };
}

function hideLayer(layer: Record<string, unknown> & { id: string }, hidden: boolean) {
  const layout = { ...((layer.layout as Record<string, unknown> | undefined) ?? {}) };
  layout.visibility = hidden ? "none" : "visible";
  return { ...layer, layout };
}

export function mergeSolaStyle(dark: MapStyleJson, light: MapStyleJson, style: MapStyle = "tactical") {
  const satellite = style === "satellite";
  const minimal = style === "minimal";
  const darkLayers = dark.layers.map((layer) => hideLayer(layer, satellite || minimal));
  const lightLayers = light.layers.map((layer) => hideLayer({ ...layer, id: `min-${layer.id}` }, satellite || !minimal));
  return {
    version: 8 as const,
    name: "sola-vector",
    sprite: dark.sprite,
    glyphs: dark.glyphs,
    sources: {
      ...dark.sources,
      satellite: {
        type: "raster" as const,
        tiles: [tileUrlTemplate("satellite")],
        tileSize: 256,
        maxzoom: 18,
        attribution: tileCredit("satellite"),
      },
    },
    layers: [
      ...darkLayers,
      ...lightLayers,
      {
        id: "satellite",
        type: "raster" as const,
        source: "satellite",
        layout: { visibility: satellite ? "visible" : "none" },
        paint: rasterPaint("satellite"),
      },
    ],
  };
}

export function readSavedCamera() {
  if (typeof sessionStorage === "undefined") return null;
  try {
    const parsed = JSON.parse(sessionStorage.getItem(CAMERA_STORE) || "null") as { lat?: number; lon?: number; zoom?: number; bearing?: number } | null;
    if (!parsed || typeof parsed.lat !== "number" || typeof parsed.lon !== "number" || typeof parsed.zoom !== "number") return null;
    return { lat: parsed.lat, lon: parsed.lon, zoom: parsed.zoom, bearing: typeof parsed.bearing === "number" ? parsed.bearing : 0 };
  } catch {
    return null;
  }
}

export function saveCamera(camera: { lat: number; lon: number; zoom: number; bearing: number }) {
  if (typeof sessionStorage === "undefined") return;
  sessionStorage.setItem(CAMERA_STORE, JSON.stringify(camera));
}

export function focusZoom(layer: string) {
  if (layer === "camera") return 10;
  if (layer === "flight" || layer === "military") return 8;
  if (layer === "lane") return 7;
  return 7;
}
