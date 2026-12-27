export type MapStyle = "tactical" | "radar" | "night" | "minimal" | "satellite";

export const MAP_STYLES: { id: MapStyle; label: string }[] = [
  { id: "tactical", label: "Tactical" },
  { id: "radar", label: "Radar" },
  { id: "night", label: "Night" },
  { id: "satellite", label: "Satellite" },
  { id: "minimal", label: "Minimal" },
];

const ESRI_STREET = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile";
const ESRI_IMAGERY = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile";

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
  return "© Esri, HERE, Garmin, OpenStreetMap contributors";
}

export function focusZoom(layer: string) {
  if (layer === "camera") return 10;
  if (layer === "flight" || layer === "military") return 8;
  if (layer === "lane") return 7;
  return 7;
}
