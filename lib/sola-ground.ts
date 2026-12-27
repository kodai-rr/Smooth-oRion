import type { SolaCam } from "./sola-view";

export const GROUND_MIN_ZOOM_2D = 2;
export const GROUND_MIN_ZOOM_3D = 1.35;
export const GROUND_MAX_PITCH_3D = 56;

export function groundProjection(cam: SolaCam) {
  return cam === "2d" ? "mercator" : "globe";
}

export function groundMinZoom(cam: SolaCam) {
  return cam === "2d" ? GROUND_MIN_ZOOM_2D : GROUND_MIN_ZOOM_3D;
}

export function groundMaxPitch(cam: SolaCam) {
  return cam === "2d" ? 0 : GROUND_MAX_PITCH_3D;
}

export function groundSky(cam: SolaCam) {
  if (cam === "2d") {
    return { "atmosphere-blend": 0 };
  }
  return {
    "sky-color": "#020814",
    "horizon-color": "#8fd4ff",
    "fog-color": "#07141c",
    "fog-ground-blend": 0.4,
    "horizon-fog-blend": 0.7,
    "sky-horizon-blend": 0.6,
    "atmosphere-blend": [
      "interpolate",
      ["linear"],
      ["zoom"],
      0,
      1,
      5,
      0.7,
      7,
      0,
    ],
  };
}
