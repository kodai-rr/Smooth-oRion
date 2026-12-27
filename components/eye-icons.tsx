"use client";

import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faCamera,
  faEarthAmericas,
  faFire,
  faHelicopter,
  faHouseCrack,
  faHurricane,
  faPlane,
  faRocket,
  faSatellite,
  faShip,
  faVolcano,
  faWind,
} from "@fortawesome/free-solid-svg-icons";
import type { Marker } from "@/lib/eye";

export const LAYER_INK: Record<string, string> = {
  flight: "#38bdf8",
  military: "#fbbf24",
  satellite: "#a855f7",
  quake: "#fb7185",
  storm: "#60a5fa",
  launch: "#e879f9",
  event: "#34d399",
  lane: "#fb923c",
  camera: "#2dd4bf",
  safety: "#22c55e",
  nuclear: "#f43f5e",
  bunker: "#14b8a6",
};

const LAYER_ICON: Record<string, IconDefinition> = {
  flight: faPlane,
  military: faHelicopter,
  satellite: faSatellite,
  quake: faHouseCrack,
  storm: faHurricane,
  launch: faRocket,
  event: faEarthAmericas,
  lane: faShip,
  camera: faCamera,
};

export const LEGEND: { label: string; icon: IconDefinition; color: string; layer: string }[] = [
  { label: "Plane", icon: faPlane, color: LAYER_INK.flight, layer: "flight" },
  { label: "Military", icon: faHelicopter, color: LAYER_INK.military, layer: "military" },
  { label: "Ship", icon: faShip, color: LAYER_INK.lane, layer: "lane" },
  { label: "Storm", icon: faHurricane, color: LAYER_INK.storm, layer: "storm" },
  { label: "Wind", icon: faWind, color: "#d8f6ff", layer: "storm" },
  { label: "Rocket", icon: faRocket, color: LAYER_INK.launch, layer: "launch" },
  { label: "Satellite", icon: faSatellite, color: LAYER_INK.satellite, layer: "satellite" },
  { label: "Quake", icon: faHouseCrack, color: LAYER_INK.quake, layer: "quake" },
  { label: "Earth", icon: faFire, color: LAYER_INK.event, layer: "event" },
  { label: "Camera", icon: faCamera, color: LAYER_INK.camera, layer: "camera" },
];

export function iconFor(marker: Pick<Marker, "layer" | "title" | "detail">) {
  const text = `${marker.title} ${marker.detail}`;
  if (marker.layer === "storm") return /wind|depression|disturbance/i.test(text) ? faWind : faHurricane;
  if (marker.layer === "event") {
    if (/volcano/i.test(text)) return faVolcano;
    if (/fire|wildfire/i.test(text)) return faFire;
    return faEarthAmericas;
  }
  return LAYER_ICON[marker.layer] ?? faEarthAmericas;
}

export function inkFor(marker: Pick<Marker, "layer" | "title" | "detail">) {
  if (marker.layer === "storm" && iconFor(marker) === faWind) return "#d8f6ff";
  return LAYER_INK[marker.layer] ?? "#ffffff";
}

export function iconTurn(marker: Pick<Marker, "layer" | "heading">) {
  if (marker.heading == null) return 0;
  if (marker.layer === "flight" || marker.layer === "military" || marker.layer === "lane") {
    return ((marker.heading - 90) * Math.PI) / 180;
  }
  return 0;
}

const drawn = new Map<IconDefinition, Path2D>();

export function drawFa(
  context: CanvasRenderingContext2D,
  icon: IconDefinition,
  x: number,
  y: number,
  size: number,
  color: string,
  rotation = 0,
) {
  let path = drawn.get(icon);
  if (!path) {
    path = new Path2D(String(icon.icon[4]));
    drawn.set(icon, path);
  }
  const [width, height] = icon.icon;
  context.save();
  context.translate(x, y);
  context.rotate(rotation);
  context.scale(size / height, size / height);
  context.translate(-width / 2, -height / 2);
  context.fillStyle = color;
  context.fill(path);
  context.restore();
}

export function LegendMark({ icon }: { icon: IconDefinition }) {
  return <FontAwesomeIcon icon={icon} style={{ width: 12, height: 12 }} />;
}

export function SignalIcon({ marker, size = 15 }: { marker: Pick<Marker, "layer" | "title" | "detail" | "heading">; size?: number }) {
  const turn = (iconTurn(marker) * 180) / Math.PI;
  return (
    <FontAwesomeIcon
      icon={iconFor(marker)}
      style={{ width: size, height: size, transform: turn ? `rotate(${turn}deg)` : undefined }}
    />
  );
}
