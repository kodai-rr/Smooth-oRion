"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import type { GeoJSONSource, Map as MapLibreMap, Marker as MapLibreMarker, RasterTileSource, SkySpecification, StyleSpecification } from "maplibre-gl";
import { cameraStillUrl } from "@/lib/broadcast";
import { satelliteFix, type Marker } from "@/lib/eye";
import { COUNTRY_LABELS, LAND_RINGS } from "@/lib/land";
import { clusterPins } from "@/lib/map-cluster";
import {
  MAP_STYLES,
  VECTOR_DARK_STYLE,
  VECTOR_LIGHT_STYLE,
  mapBackground,
  mapLibreStyle,
  mergeSolaStyle,
  readSavedCamera,
  saveCamera,
  tileCredit,
  tileUrlTemplate,
  type MapStyle,
  type MapStyleJson,
} from "@/lib/map-tiles";
import { groundMaxPitch, groundMinZoom, groundProjection, groundSky } from "@/lib/sola-ground";
import { causeLabel, dangerColor, zonesToGeoJSON, type SafetyAlert, type SafetyZone } from "@/lib/safety-zones";
import { BUNKER_INK, nuclearColor, nuclearToGeoJSON, type Bunker, type NuclearZone } from "@/lib/nuclear-risk";
import type { SolaCam, SolaDepth } from "@/lib/sola-view";
import { LEGEND, drawFa, iconFor, iconTurn, inkFor } from "./eye-icons";
import { NuclearOverlay } from "./nuclear-overlay";
import { LAYER_ICON, OrionIcon, pinSvgMarkup } from "./orion-icons";
import { RouteOverlay } from "./route-overlay";
import { SafetyOverlay } from "./safety-overlay";
import { SolaCrumb } from "./sola-crumb";
import type { RouteTrack } from "@/lib/route-eta";

const CAMERA_POP = { width: 260, height: 292 };
const MAX_ZOOM = 18;

function cameraPopPlace(point: { x: number; y: number }, size: { width: number; height: number }) {
  const gap = 14;
  const pin = 18;
  const label = 30;
  const avoid = {
    left: point.x - 78,
    right: point.x + 78,
    top: point.y - pin - label,
    bottom: point.y + pin,
  };
  const candidates = [
    { left: point.x - CAMERA_POP.width / 2, top: avoid.top - gap - CAMERA_POP.height },
    { left: avoid.right + gap, top: point.y - CAMERA_POP.height / 2 },
    { left: avoid.left - gap - CAMERA_POP.width, top: point.y - CAMERA_POP.height / 2 },
    { left: point.x - CAMERA_POP.width / 2, top: avoid.bottom + gap },
  ];
  const fits = (box: { left: number; top: number }) => (
    box.left >= 12
    && box.top >= 56
    && box.left + CAMERA_POP.width <= size.width - 12
    && box.top + CAMERA_POP.height <= size.height - 12
    && (box.left + CAMERA_POP.width < avoid.left || box.left > avoid.right || box.top + CAMERA_POP.height < avoid.top || box.top > avoid.bottom)
  );
  const chosen = candidates.find(fits) ?? candidates[0];
  return {
    left: Math.min(size.width - CAMERA_POP.width - 12, Math.max(12, chosen.left)),
    top: Math.min(size.height - CAMERA_POP.height - 12, Math.max(56, chosen.top)),
  };
}

export type MapMode = "map" | "scan" | "globe" | "street";

function wrapLon(lon: number) {
  return ((((lon + 180) % 360) + 360) % 360) - 180;
}

export function formatFix(lat: number, lon: number) {
  const hemisphere = (value: number, positive: string, negative: string) => {
    const absolute = Math.abs(value);
    let degrees = Math.floor(absolute);
    const minutesFloat = (absolute - degrees) * 60;
    let minutes = Math.floor(minutesFloat);
    let seconds = Math.round((minutesFloat - minutes) * 60);
    if (seconds === 60) {
      seconds = 0;
      minutes += 1;
    }
    if (minutes === 60) {
      minutes = 0;
      degrees += 1;
    }
    return `${degrees}° ${minutes}' ${seconds}" ${value >= 0 ? positive : negative}`;
  };
  return {
    decimal: `${Math.abs(lat).toFixed(5)}° ${lat >= 0 ? "N" : "S"}, ${Math.abs(lon).toFixed(5)}° ${lon >= 0 ? "E" : "W"}`,
    dms: `${hemisphere(lat, "N", "S")}   ${hemisphere(lon, "E", "W")}`,
  };
}

function groundPixel(zoom: number) {
  const meters = 156543.03 / 2 ** zoom;
  if (meters >= 1000) return `${(meters / 1000).toFixed(meters >= 10000 ? 0 : 1)} km`;
  if (meters >= 10) return `${Math.round(meters)} m`;
  return `${meters.toFixed(1)} m`;
}

function reduceMotion() {
  return typeof window !== "undefined" && (
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
    || document.documentElement.dataset.motion === "reduced"
  );
}

function lineCollection(lines: { id: string; points: { lat: number; lon: number }[]; hot?: boolean }[]) {
  return {
    type: "FeatureCollection" as const,
    features: lines.filter((line) => line.points.length > 1).map((line) => ({
      type: "Feature" as const,
      properties: { id: line.id, hot: Boolean(line.hot) },
      geometry: {
        type: "LineString" as const,
        coordinates: line.points.map((point) => [point.lon, point.lat]),
      },
    })),
  };
}

function vectorCollection(vectors: { id: string; from: { lat: number; lon: number }; to: { lat: number; lon: number }; hot?: boolean }[]) {
  return {
    type: "FeatureCollection" as const,
    features: vectors.map((vector) => ({
      type: "Feature" as const,
      properties: { id: vector.id, hot: Boolean(vector.hot) },
      geometry: {
        type: "LineString" as const,
        coordinates: [[vector.from.lon, vector.from.lat], [vector.to.lon, vector.to.lat]],
      },
    })),
  };
}

function gridCollection(zoom: number) {
  const step = zoom >= 6 ? 5 : zoom >= 4 ? 10 : 30;
  const features: { type: "Feature"; properties: Record<string, never>; geometry: { type: "LineString"; coordinates: number[][] } }[] = [];
  for (let lon = -180; lon <= 180; lon += step) {
    features.push({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [[lon, -80], [lon, 80]] } });
  }
  for (let lat = -80; lat <= 80; lat += step) {
    features.push({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [[-180, lat], [180, lat]] } });
  }
  return { type: "FeatureCollection" as const, features };
}

function ensureOverlays(map: MapLibreMap) {
  const empty = { type: "FeatureCollection" as const, features: [] };
  if (!map.getSource("sola-safety")) {
    map.addSource("sola-safety", { type: "geojson", data: empty });
    map.addLayer({
      id: "sola-safety-fill",
      type: "fill",
      source: "sola-safety",
      filter: ["==", ["get", "band"], "aura"],
      paint: { "fill-color": ["get", "color"], "fill-opacity": 0.16 },
    });
    map.addLayer({
      id: "sola-safety-core",
      type: "fill",
      source: "sola-safety",
      filter: ["==", ["get", "band"], "core"],
      paint: { "fill-color": ["get", "color"], "fill-opacity": 0.42 },
    });
    map.addLayer({
      id: "sola-safety-glow",
      type: "line",
      source: "sola-safety",
      filter: ["==", ["get", "band"], "aura"],
      paint: { "line-color": ["get", "color"], "line-width": 10, "line-opacity": 0.38, "line-blur": 3.4 },
    });
    map.addLayer({
      id: "sola-safety-line",
      type: "line",
      source: "sola-safety",
      filter: ["==", ["get", "band"], "aura"],
      paint: { "line-color": ["get", "color"], "line-width": 2.1, "line-opacity": 0.96 },
    });
  }
  if (!map.getSource("sola-nuclear")) {
    map.addSource("sola-nuclear", { type: "geojson", data: empty });
    map.addLayer({
      id: "sola-nuclear-halo",
      type: "fill",
      source: "sola-nuclear",
      filter: ["==", ["get", "band"], "halo"],
      paint: { "fill-color": ["get", "color"], "fill-opacity": 0.16 },
    });
    map.addLayer({
      id: "sola-nuclear-fill",
      type: "fill",
      source: "sola-nuclear",
      filter: ["==", ["get", "band"], "aura"],
      paint: { "fill-color": ["get", "color"], "fill-opacity": 0.3 },
    });
    map.addLayer({
      id: "sola-nuclear-core",
      type: "fill",
      source: "sola-nuclear",
      filter: ["==", ["get", "band"], "core"],
      paint: { "fill-color": ["get", "color"], "fill-opacity": 0.5 },
    });
    map.addLayer({
      id: "sola-nuclear-glow",
      type: "line",
      source: "sola-nuclear",
      filter: ["==", ["get", "band"], "aura"],
      paint: { "line-color": ["get", "color"], "line-width": 12, "line-opacity": 0.55, "line-blur": 3.2 },
    });
    map.addLayer({
      id: "sola-nuclear-line",
      type: "line",
      source: "sola-nuclear",
      filter: ["==", ["get", "band"], "aura"],
      paint: { "line-color": ["get", "color"], "line-width": 2.2, "line-opacity": 0.96 },
    });
  }
  if (map.getSource("sola-routes")) return;
  map.addSource("sola-routes", { type: "geojson", data: empty });
  map.addSource("sola-trails", { type: "geojson", data: empty });
  map.addSource("sola-vectors", { type: "geojson", data: empty });
  map.addSource("sola-grid", { type: "geojson", data: empty });
  map.addLayer({
    id: "sola-grid",
    type: "line",
    source: "sola-grid",
    paint: { "line-color": "rgba(92, 225, 255, 0.18)", "line-width": 1 },
  });
  map.addLayer({
    id: "sola-routes",
    type: "line",
    source: "sola-routes",
    paint: { "line-color": "#fb923c", "line-width": 2.2, "line-opacity": 0.28, "line-dasharray": [2, 1.4] },
  });
  map.addLayer({
    id: "sola-trails",
    type: "line",
    source: "sola-trails",
    paint: {
      "line-color": ["case", ["boolean", ["get", "hot"], false], "#7dd3fc", "rgba(56, 189, 248, 0.35)"],
      "line-width": ["case", ["boolean", ["get", "hot"], false], 3.2, 2.2],
    },
  });
  map.addLayer({
    id: "sola-vectors",
    type: "line",
    source: "sola-vectors",
    paint: {
      "line-color": ["case", ["boolean", ["get", "hot"], false], "#e0f2fe", "#38bdf8"],
      "line-width": ["case", ["boolean", ["get", "hot"], false], 2.8, 2],
    },
  });
}

function applyLook(map: MapLibreMap, style: MapStyle) {
  const satellite = style === "satellite";
  const minimal = style === "minimal";
  const layers = map.getStyle()?.layers ?? [];
  for (const layer of layers) {
    if (layer.id.startsWith("sola-") || layer.id === "satellite" || layer.id === "basemap") continue;
    const visible = layer.id.startsWith("min-") ? !satellite && minimal : !satellite && !minimal;
    map.setLayoutProperty(layer.id, "visibility", visible ? "visible" : "none");
  }
  if (map.getLayer("background")) map.setPaintProperty("background", "background-color", mapBackground(style));
  if (map.getLayer("min-background")) {
    map.setLayoutProperty("min-background", "visibility", !satellite && minimal ? "visible" : "none");
    map.setPaintProperty("min-background", "background-color", mapBackground("minimal"));
  }
  if (map.getLayer("satellite")) {
    map.setLayoutProperty("satellite", "visibility", satellite ? "visible" : "none");
    map.setPaintProperty("satellite", "raster-fade-duration", 0);
  }
  if (map.getLayer("basemap")) {
    const source = map.getSource("basemap") as RasterTileSource | undefined;
    source?.setTiles([tileUrlTemplate(style)]);
    map.setLayoutProperty("basemap", "visibility", map.getLayer("satellite") ? "none" : "visible");
  }
}

function applyGroundCam(map: MapLibreMap, cam: SolaCam, animate: boolean) {
  map.setMinZoom(groundMinZoom(cam));
  map.setMaxPitch(groundMaxPitch(cam));
  map.setProjection({ type: groundProjection(cam) });
  try {
    map.setSky(groundSky(cam) as SkySpecification);
  } catch {
    // Sky is optional; globe still draws if a style rejects atmosphere.
  }
  const pitch = cam === "3d" ? 34 : 0;
  if (Math.abs(map.getPitch() - pitch) < 1 && cam === "3d") return;
  if (!animate || reduceMotion()) map.setPitch(pitch);
  else map.easeTo({ pitch, duration: 420, essential: true });
}

async function loadVectorStyle(style: MapStyle) {
  const [darkResponse, lightResponse] = await Promise.all([
    fetch(VECTOR_DARK_STYLE),
    fetch(VECTOR_LIGHT_STYLE),
  ]);
  if (!darkResponse.ok || !lightResponse.ok) throw new Error("Vector map style did not load");
  const dark = await darkResponse.json() as MapStyleJson;
  const light = await lightResponse.json() as MapStyleJson;
  return mergeSolaStyle(dark, light, style);
}

function pinIcon(marker: Marker) {
  const wrap = document.createElement("span");
  wrap.innerHTML = pinSvgMarkup(marker.layer, (iconTurn(marker) * 180) / Math.PI);
  return wrap.firstElementChild ?? wrap;
}

function bunkerIcon() {
  const wrap = document.createElement("span");
  wrap.innerHTML = pinSvgMarkup("bunker");
  return wrap.firstElementChild ?? wrap;
}

export default function EyeMap({
  mode,
  center,
  cameraTick = 0,
  markers,
  routes = [],
  trails = [],
  vectors = [],
  tracks = [],
  selectedId,
  wide: _wide = false,
  showGrid = false,
  showRings = false,
  mapStyle = "tactical",
  loadingSignals = false,
  camerasOn = true,
  flightsOn = true,
  follow = false,
  fullView = false,
  onSelect,
  onHover,
  onFix,
  onMapStyle,
  onToggleCameras,
  onToggleFlights,
  onFollowRelease,
  onFullView,
  solaCam = "3d",
  onSolaCam,
  onSolaBack,
  onSolaDepth,
  safetyOn = false,
  safetyZones = [],
  selectedSafetyId = null,
  soundOn = true,
  safetyAlert = null,
  onToggleSafety,
  onToggleSound,
  onSelectZone,
  onDismissAlert,
  nuclearOn = false,
  nuclearZones = [],
  bunkersOn = false,
  bunkers = [],
  selectedNuclearId = null,
  selectedBunkerId = null,
  onToggleNuclear,
  onToggleBunkers,
  onSelectNuclear,
  onSelectBunker,
  onView,
}: {
  mode: MapMode;
  center: { lat: number; lon: number; zoom?: number };
  cameraTick?: number;
  markers: Marker[];
  routes?: { id: string; points: { lat: number; lon: number }[] }[];
  trails?: { id: string; points: { lat: number; lon: number }[]; hot?: boolean }[];
  vectors?: { id: string; from: { lat: number; lon: number }; to: { lat: number; lon: number }; hot?: boolean }[];
  tracks?: RouteTrack[];
  selectedId: string | null;
  wide?: boolean;
  showGrid?: boolean;
  showRings?: boolean;
  mapStyle?: MapStyle;
  loadingSignals?: boolean;
  camerasOn?: boolean;
  flightsOn?: boolean;
  follow?: boolean;
  fullView?: boolean;
  onSelect: (marker: Marker) => void;
  onHover?: (marker: Marker | null) => void;
  onFix: (lat: number, lon: number) => void;
  onMode?: (mode: MapMode, sphere?: boolean) => void;
  onMapStyle?: (style: MapStyle) => void;
  onToggleCameras?: () => void;
  onToggleFlights?: () => void;
  onFollowRelease?: () => void;
  onFullView?: (next: boolean) => void;
  solaCam?: SolaCam;
  onSolaCam?: (next: SolaCam) => void;
  onSolaBack?: () => void;
  onSolaDepth?: (next: SolaDepth) => void;
  safetyOn?: boolean;
  safetyZones?: SafetyZone[];
  selectedSafetyId?: string | null;
  soundOn?: boolean;
  safetyAlert?: SafetyAlert | null;
  onToggleSafety?: () => void;
  onToggleSound?: () => void;
  onSelectZone?: (id: string) => void;
  onDismissAlert?: () => void;
  nuclearOn?: boolean;
  nuclearZones?: NuclearZone[];
  bunkersOn?: boolean;
  bunkers?: Bunker[];
  selectedNuclearId?: string | null;
  selectedBunkerId?: string | null;
  onToggleNuclear?: () => void;
  onToggleBunkers?: () => void;
  onSelectNuclear?: (id: string) => void;
  onSelectBunker?: (id: string) => void;
  onView?: (view: { lat: number; lon: number; zoom: number; west: number; south: number; east: number; north: number }) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const canvasHost = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markerBook = useRef(new Map<string, MapLibreMarker>());
  const bunkerBook = useRef(new Map<string, MapLibreMarker>());
  const MarkerCtor = useRef<typeof MapLibreMarker | null>(null);
  const [ready, setReady] = useState(false);
  const [size, setSize] = useState({ width: 640, height: 420 });
  const [view, setView] = useState({ lat: center.lat, lon: center.lon, zoom: center.zoom ?? 5, bearing: 0 });
  const [cursor, setCursor] = useState<{ lat: number; lon: number } | null>(null);
  const [cameraPopClosed, setCameraPopClosed] = useState<string | null>(null);
  const popRef = useRef<HTMLElement>(null);
  const atlasRef = useRef(true);
  const [motion, setMotion] = useState(0);
  const flown = useRef(0);
  const followRef = useRef(follow);
  const styleRef = useRef(mapStyle);
  const camRef = useRef(solaCam);
  const centerRef = useRef(center);
  const markersRef = useRef(markers);
  const selectedRef = useRef(selectedId);
  const onSelectRef = useRef(onSelect);
  const onHoverRef = useRef(onHover);
  const onFixRef = useRef(onFix);
  const onFollowReleaseRef = useRef(onFollowRelease);
  const safetyOnRef = useRef(safetyOn);
  const onSelectZoneRef = useRef(onSelectZone);
  const nuclearOnRef = useRef(nuclearOn);
  const onSelectNuclearRef = useRef(onSelectNuclear);
  const onViewRef = useRef(onView);
  followRef.current = follow;
  safetyOnRef.current = safetyOn;
  onSelectZoneRef.current = onSelectZone;
  nuclearOnRef.current = nuclearOn;
  onSelectNuclearRef.current = onSelectNuclear;
  onViewRef.current = onView;
  styleRef.current = mapStyle;
  camRef.current = solaCam;
  centerRef.current = center;
  markersRef.current = markers;
  selectedRef.current = selectedId;
  onSelectRef.current = onSelect;
  onHoverRef.current = onHover;
  onFixRef.current = onFix;
  onFollowReleaseRef.current = onFollowRelease;

  const live = useMemo(() => markers.map((marker) => {
    const fix = satelliteFix(marker, motion || undefined);
    return fix.lat === marker.lat && fix.lon === marker.lon ? marker : { ...marker, lat: fix.lat, lon: fix.lon };
  }), [markers, motion]);
  const locked = live.find((marker) => marker.id === selectedId) ?? null;
  const lockedText = locked ? formatFix(locked.lat, locked.lon) : null;
  const readout = cursor ? formatFix(cursor.lat, cursor.lon) : lockedText;
  const cameraOpen = locked?.layer === "camera" && locked.still && cameraPopClosed !== locked.id ? locked : null;
  const cameraPoint = cameraOpen && mapRef.current ? mapRef.current.project([cameraOpen.lon, cameraOpen.lat]) : null;
  const cameraPop = cameraPoint ? cameraPopPlace(cameraPoint, size) : null;
  const atlas = mode === "map" || mode === "street" || mode === "globe";
  atlasRef.current = atlas;
  const cameraOpenRef = useRef(cameraOpen);
  cameraOpenRef.current = cameraOpen;

  useEffect(() => {
    setCameraPopClosed(null);
  }, [selectedId]);

  useEffect(() => {
    if (!markers.some((marker) => marker.orbit && marker.orbit.length > 1)) return;
    const timer = window.setInterval(() => setMotion(Date.now()), 2000);
    return () => window.clearInterval(timer);
  }, [markers]);

  useEffect(() => {
    const node = host.current;
    if (!node) return;
    const watch = new ResizeObserver(([entry]) => {
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
      mapRef.current?.resize();
    });
    watch.observe(node);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    const node = canvasHost.current;
    if (!node) return;
    let cancelled = false;
    let map: MapLibreMap | null = null;
    const pins = markerBook.current;

    void (async () => {
      const maplibre = await import("maplibre-gl");
      await import("maplibre-gl/dist/maplibre-gl.css");
      if (cancelled || !canvasHost.current) return;
      maplibre.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");
      MarkerCtor.current = maplibre.Marker;
      const saved = readSavedCamera();
      let style: ReturnType<typeof mapLibreStyle> | Awaited<ReturnType<typeof loadVectorStyle>> = mapLibreStyle(styleRef.current);
      try {
        style = await loadVectorStyle(styleRef.current);
      } catch {
        style = mapLibreStyle(styleRef.current);
      }
      if (cancelled || !canvasHost.current) return;
      map = new maplibre.Map({
        container: canvasHost.current,
        style: style as StyleSpecification,
        center: saved ? [saved.lon, saved.lat] : [centerRef.current.lon, centerRef.current.lat],
        zoom: saved?.zoom ?? centerRef.current.zoom ?? 5,
        bearing: saved?.bearing ?? 0,
        minZoom: groundMinZoom(camRef.current),
        maxZoom: MAX_ZOOM,
        maxPitch: groundMaxPitch(camRef.current),
        pitch: camRef.current === "3d" ? 34 : 0,
        attributionControl: false,
        maplibreLogo: false,
        dragRotate: true,
        pitchWithRotate: false,
        touchPitch: false,
        fadeDuration: 0,
        maxTileCacheSize: 512,
        cancelPendingTileRequestsWhileZooming: false,
        canvasContextAttributes: { preserveDrawingBuffer: true },
      });
      map.scrollZoom.setWheelZoomRate(1 / 600);
      map.scrollZoom.setZoomRate(1 / 120);
      map.touchZoomRotate.disableRotation();
      mapRef.current = map;
      (window as Window & { __solaMap?: MapLibreMap }).__solaMap = map;

      const releaseFollow = () => {
        if (followRef.current) onFollowReleaseRef.current?.();
      };
      const syncView = () => {
        if (!map) return;
        const next = map.getCenter();
        const zoom = map.getZoom();
        host.current?.setAttribute("data-zoom", zoom.toFixed(2));
        const bearing = map.getBearing();
        setView({ lat: next.lat, lon: wrapLon(next.lng), zoom, bearing });
        saveCamera({ lat: next.lat, lon: wrapLon(next.lng), zoom, bearing });
        const bounds = map.getBounds();
        onViewRef.current?.({
          lat: next.lat,
          lon: wrapLon(next.lng),
          zoom,
          west: bounds.getWest(),
          south: bounds.getSouth(),
          east: bounds.getEast(),
          north: bounds.getNorth(),
        });
      };
      const placePop = () => {
        const open = cameraOpenRef.current;
        const node = popRef.current;
        const shell = host.current;
        if (!map || !open || !node || !shell) return;
        const point = map.project([open.lon, open.lat]);
        const placed = cameraPopPlace(point, { width: shell.clientWidth, height: shell.clientHeight });
        node.style.left = `${placed.left}px`;
        node.style.top = `${placed.top}px`;
      };
      map.on("load", () => {
        if (!map) return;
        ensureOverlays(map);
        applyLook(map, styleRef.current);
        applyGroundCam(map, camRef.current, false);
        syncView();
        setReady(true);
        host.current?.setAttribute("data-map-ready", "1");
      });
      map.on("move", () => {
        if (!map) return;
        host.current?.setAttribute("data-zoom", map.getZoom().toFixed(2));
        placePop();
      });
      map.on("moveend", syncView);
      map.on("zoomend", syncView);
      map.on("dragstart", releaseFollow);
      map.on("rotatestart", releaseFollow);
      map.getCanvas().addEventListener("wheel", releaseFollow, { passive: true });
      map.on("mousemove", (event) => {
        if (atlasRef.current) return;
        setCursor({ lat: event.lngLat.lat, lon: wrapLon(event.lngLat.lng) });
      });
      map.on("mouseout", () => setCursor(null));
      map.on("click", (event) => {
        const target = event.originalEvent.target;
        if (target instanceof Element && target.closest(".pin, .camera-pop, .map-toolbar, .eye-zoom, .eye-legend, .sola-crumb, .sola-pill, .sola-display, .sola-display-toggle, .safety-alert, .safety-sound")) return;
        if (nuclearOnRef.current && map?.getLayer("sola-nuclear-fill")) {
          const layers = ["sola-nuclear-core", "sola-nuclear-fill", "sola-nuclear-halo"].filter((id) => map?.getLayer(id));
          const hits = map.queryRenderedFeatures(event.point, { layers });
          const ranked = [...hits].sort((left, right) => {
            const rank = (value: unknown) => (value === "strategic" ? 2 : value === "fallout" ? 1 : 0);
            return rank(right.properties?.tier) - rank(left.properties?.tier);
          });
          const id = ranked[0]?.properties?.id;
          if (typeof id === "string") {
            onSelectNuclearRef.current?.(id);
            return;
          }
        }
        if (safetyOnRef.current && map?.getLayer("sola-safety-fill")) {
          const layers = ["sola-safety-core", "sola-safety-fill"].filter((id) => map?.getLayer(id));
          const hits = map.queryRenderedFeatures(event.point, { layers });
          const ranked = [...hits].sort((left, right) => {
            const rank = (value: unknown) => (value === "danger" ? 2 : value === "caution" ? 1 : 0);
            return rank(right.properties?.level) - rank(left.properties?.level);
          });
          const id = ranked[0]?.properties?.id;
          if (typeof id === "string") {
            onSelectZoneRef.current?.(id);
            return;
          }
        }
        onFixRef.current(event.lngLat.lat, wrapLon(event.lngLat.lng));
      });
    })();

    return () => {
      cancelled = true;
      for (const marker of pins.values()) marker.remove();
      pins.clear();
      for (const marker of bunkerBook.current.values()) marker.remove();
      bunkerBook.current.clear();
      map?.remove();
      mapRef.current = null;
      MarkerCtor.current = null;
      setReady(false);
      const win = window as Window & { __solaMap?: MapLibreMap };
      if (win.__solaMap === map) delete win.__solaMap;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    applyLook(map, mapStyle);
    applyGroundCam(map, camRef.current, false);
  }, [mapStyle, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    applyGroundCam(map, solaCam, true);
    host.current?.setAttribute("data-cam", solaCam);
    host.current?.setAttribute("data-projection", groundProjection(solaCam));
  }, [solaCam, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    ensureOverlays(map);
    (map.getSource("sola-routes") as GeoJSONSource | undefined)?.setData(lineCollection(routes.map((lane) => ({ ...lane, hot: false }))));
    (map.getSource("sola-trails") as GeoJSONSource | undefined)?.setData(lineCollection(trails));
    (map.getSource("sola-vectors") as GeoJSONSource | undefined)?.setData(vectorCollection(vectors));
    (map.getSource("sola-grid") as GeoJSONSource | undefined)?.setData(mode === "scan" || showGrid ? gridCollection(view.zoom) : { type: "FeatureCollection", features: [] });
    (map.getSource("sola-safety") as GeoJSONSource | undefined)?.setData(safetyOn ? zonesToGeoJSON(safetyZones) : { type: "FeatureCollection", features: [] });
    if (map.getLayer("sola-safety-fill")) {
      map.setLayoutProperty("sola-safety-fill", "visibility", safetyOn ? "visible" : "none");
      if (map.getLayer("sola-safety-core")) map.setLayoutProperty("sola-safety-core", "visibility", safetyOn ? "visible" : "none");
      map.setLayoutProperty("sola-safety-glow", "visibility", safetyOn ? "visible" : "none");
      map.setLayoutProperty("sola-safety-line", "visibility", safetyOn ? "visible" : "none");
    }
    (map.getSource("sola-nuclear") as GeoJSONSource | undefined)?.setData(nuclearOn ? nuclearToGeoJSON(nuclearZones) : { type: "FeatureCollection", features: [] });
    if (map.getLayer("sola-nuclear-fill")) {
      for (const id of ["sola-nuclear-halo", "sola-nuclear-fill", "sola-nuclear-core", "sola-nuclear-glow", "sola-nuclear-line"]) {
        if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", nuclearOn ? "visible" : "none");
      }
    }
  }, [ready, routes, trails, vectors, showGrid, mode, view.zoom, safetyOn, safetyZones, nuclearOn, nuclearZones]);

  useEffect(() => {
    const map = mapRef.current;
    const Marker = MarkerCtor.current;
    if (!map || !Marker || !ready) return;
    const pins = clusterPins(live, (marker) => map.project([marker.lon, marker.lat]), {
      zoom: map.getZoom(),
      selectedId,
    });
    const keep = new Set<string>();
    for (const pin of pins) {
      keep.add(pin.id);
      const marker = pin.members[0];
      const clustered = pin.count > 1;
      let handle = markerBook.current.get(pin.id);
      const wrap = (handle?.getElement() as HTMLDivElement | undefined) ?? document.createElement("div");
      wrap.classList.add("sola-marker");
      const element = (wrap.querySelector("button") as HTMLButtonElement | null) ?? document.createElement("button");
      if (!element.parentElement) wrap.append(element);
      element.type = "button";
      element.className = `pin ${pin.layer}${clustered ? " cluster" : ""}${selectedId === marker.id ? " on" : ""}`;
      element.title = clustered ? `${pin.count} signals` : `${marker.title} · ${marker.detail}`;
      element.setAttribute("aria-label", clustered ? `${pin.count} nearby signals` : `${marker.title}, ${marker.layer}`);
      element.replaceChildren();
      if (clustered) {
        const count = document.createElement("b");
        count.textContent = String(pin.count);
        const label = document.createElement("span");
        label.textContent = `${pin.count} signals`;
        element.append(count, label);
      } else {
        element.append(pinIcon(marker));
        if (!atlas || selectedId === marker.id) {
          const label = document.createElement("span");
          label.textContent = marker.title;
          element.append(label);
        }
      }
      element.onpointerdown = (event) => event.stopPropagation();
      element.onmouseenter = () => onHoverRef.current?.(clustered ? null : marker);
      element.onmouseleave = () => onHoverRef.current?.(null);
      element.onclick = (event) => {
        event.stopPropagation();
        if (clustered) {
          const nextZoom = pin.layer === "camera" ? Math.max(map.getZoom() + 2, 9) : map.getZoom() + 2;
          map.easeTo({ center: [pin.lon, pin.lat], zoom: Math.min(MAX_ZOOM, nextZoom), duration: reduceMotion() ? 0 : 560, essential: true });
          return;
        }
        onSelectRef.current(marker);
      };
      if (!handle) {
        handle = new Marker({ element: wrap, anchor: "center" }).setLngLat([pin.lon, pin.lat]).addTo(map);
        markerBook.current.set(pin.id, handle);
      } else {
        handle.setLngLat([pin.lon, pin.lat]);
      }
    }
    for (const [id, handle] of markerBook.current) {
      if (keep.has(id)) continue;
      handle.remove();
      markerBook.current.delete(id);
    }
  }, [live, selectedId, ready, atlas, view.zoom]);

  useEffect(() => {
    const map = mapRef.current;
    const Marker = MarkerCtor.current;
    if (!map || !Marker || !ready) return;
    const keep = new Set<string>();
    if (bunkersOn) {
      for (const bunker of bunkers) {
        keep.add(bunker.id);
        let handle = bunkerBook.current.get(bunker.id);
        const wrap = (handle?.getElement() as HTMLDivElement | undefined) ?? document.createElement("div");
        wrap.classList.add("sola-marker");
        const element = (wrap.querySelector("button") as HTMLButtonElement | null) ?? document.createElement("button");
        if (!element.parentElement) wrap.append(element);
        element.type = "button";
        element.className = `pin bunker${selectedBunkerId === bunker.id ? " on" : ""}`;
        element.title = `${bunker.name} · ${bunker.region}`;
        element.setAttribute("aria-label", `${bunker.name}, public bunker`);
        element.replaceChildren();
        element.append(bunkerIcon());
        if (!atlas || selectedBunkerId === bunker.id) {
          const label = document.createElement("span");
          label.textContent = bunker.name;
          element.append(label);
        }
        element.onpointerdown = (event) => event.stopPropagation();
        element.onclick = (event) => {
          event.stopPropagation();
          onSelectBunker?.(bunker.id);
        };
        if (!handle) {
          handle = new Marker({ element: wrap, anchor: "center" }).setLngLat([bunker.lon, bunker.lat]).addTo(map);
          bunkerBook.current.set(bunker.id, handle);
        } else {
          handle.setLngLat([bunker.lon, bunker.lat]);
        }
      }
    }
    for (const [id, handle] of bunkerBook.current) {
      if (keep.has(id)) continue;
      handle.remove();
      bunkerBook.current.delete(id);
    }
  }, [bunkers, bunkersOn, selectedBunkerId, ready, atlas, onSelectBunker]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || cameraTick === flown.current) return;
    flown.current = cameraTick;
    const zoom = typeof center.zoom === "number" ? center.zoom : follow ? map.getZoom() : Math.max(map.getZoom(), 4);
    map.easeTo({
      center: [center.lon, center.lat],
      zoom,
      duration: reduceMotion() ? 0 : follow ? 700 : 820,
      essential: true,
    });
  }, [cameraTick, center.lat, center.lon, center.zoom, follow, ready]);

  function zoomBy(delta: number) {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({ zoom: Math.min(MAX_ZOOM, Math.max(groundMinZoom(camRef.current), map.getZoom() + delta)), duration: reduceMotion() ? 0 : 240, essential: true });
  }

  function recenter() {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({
      center: [centerRef.current.lon, centerRef.current.lat],
      zoom: Math.max(map.getZoom(), 4),
      bearing: 0,
      pitch: 0,
      duration: reduceMotion() ? 0 : 640,
      essential: true,
    });
  }

  function resetNorth() {
    mapRef.current?.easeTo({ bearing: 0, pitch: 0, duration: reduceMotion() ? 0 : 320, essential: true });
  }

  return (
    <div
      ref={host}
      className={`eye-map${mode === "scan" ? " scan" : ""}${atlas ? " atlas" : ""}${_wide ? " wide" : ""}`}
      data-style={mapStyle}
      data-zoom={view.zoom.toFixed(2)}
      data-follow={follow ? "1" : "0"}
      data-cam={solaCam}
      data-projection={groundProjection(solaCam)}
      data-safety={safetyOn ? "1" : "0"}
      data-safety-zone={selectedSafetyId ?? ""}
      data-nuclear={nuclearOn ? "1" : "0"}
      data-bunkers={bunkersOn ? "1" : "0"}
      data-nuclear-zone={selectedNuclearId ?? ""}
      data-bunker={selectedBunkerId ?? ""}
    >
      <div ref={canvasHost} className="eye-map-canvas" />
      <SafetyOverlay map={ready ? mapRef.current : null} zones={safetyZones} active={Boolean(safetyOn && ready)} />
      <NuclearOverlay map={ready ? mapRef.current : null} zones={nuclearZones} bunkers={bunkers} nuclearOn={Boolean(nuclearOn && ready)} bunkersOn={Boolean(bunkersOn && ready)} />
      <RouteOverlay map={ready ? mapRef.current : null} tracks={tracks} active={Boolean(ready && atlas)} />
      {onSolaBack && onSolaDepth ? (
        <SolaCrumb depth="ground" world="Earth" onBack={onSolaBack} onDepth={onSolaDepth} showPill={false} />
      ) : null}
      {showRings ? (
        <svg className="eye-rings" viewBox={`0 0 ${size.width} ${size.height}`} aria-hidden="true">
          {[0.18, 0.32, 0.46].map((share) => (
            <circle key={share} className="range-ring" cx={size.width / 2} cy={size.height / 2} r={Math.min(size.width, size.height) * share} />
          ))}
        </svg>
      ) : null}
      <ul className="eye-legend">
        {LEGEND.map((item) => (
          <li key={item.label}>
            <span style={{ color: item.color }}><OrionIcon name={LAYER_ICON[item.layer] ?? "event"} size={12} /></span>
            {item.label}
          </li>
        ))}
        {safetyOn ? (
          <>
            <li><i className="safety-swatch" style={{ background: dangerColor("safe") }} /> Safe</li>
            <li><i className="safety-swatch" style={{ background: dangerColor("caution") }} /> Caution</li>
            <li><i className="safety-swatch" style={{ background: dangerColor("danger") }} /> Danger</li>
          </>
        ) : null}
        {nuclearOn ? (
          <>
            <li><i className="safety-swatch" style={{ background: nuclearColor("strategic") }} /> Strategic risk</li>
            <li><i className="safety-swatch" style={{ background: nuclearColor("fallout") }} /> Fallout caution</li>
            <li><i className="safety-swatch" style={{ background: nuclearColor("refuge") }} /> Refuge</li>
            <li className="legend-note">Public informational risk model</li>
          </>
        ) : null}
        {bunkersOn ? <li><span style={{ color: BUNKER_INK }}><OrionIcon name="bunker" size={12} /></span> Bunker</li> : null}
      </ul>
      <div className="map-toolbar" onPointerDown={(event) => event.stopPropagation()} onPointerUp={(event) => event.stopPropagation()}>
        {onToggleFlights || onToggleCameras ? (
          <div className="map-layers" role="group" aria-label="Map layers">
            {onToggleFlights ? <button type="button" className="layer-chip" data-layer="flight" data-active={flightsOn} onClick={onToggleFlights}><OrionIcon name="flight" size={12} />Flights</button> : null}
            {onToggleCameras ? <button type="button" className="layer-chip" data-layer="camera" data-active={camerasOn} onClick={onToggleCameras}><OrionIcon name="camera" size={12} />Cameras</button> : null}
            {onToggleSafety ? <button type="button" className="layer-chip" data-layer="safety" data-active={safetyOn} onClick={onToggleSafety}><OrionIcon name="safety" size={12} />Safety Zones</button> : null}
            {onToggleNuclear ? <button type="button" className="layer-chip" data-layer="nuclear" data-active={nuclearOn} onClick={onToggleNuclear}><OrionIcon name="nuclear" size={12} />Nuclear Risk</button> : null}
            {onToggleBunkers ? <button type="button" className="layer-chip" data-layer="bunker" data-active={bunkersOn} onClick={onToggleBunkers}><OrionIcon name="bunker" size={12} />Bunkers</button> : null}
          </div>
        ) : null}
        {onToggleSound ? (
          <div className="map-layers safety-sound" role="group" aria-label="Sound and alerts">
            <button type="button" data-active={soundOn} aria-pressed={soundOn} onClick={onToggleSound}>{soundOn ? "Sound" : "Muted"}</button>
          </div>
        ) : null}
        {onMapStyle ? (
          <div className="map-styles" role="group" aria-label="Map style">
            {MAP_STYLES.map((item) => (
              <button key={item.id} type="button" data-active={mapStyle === item.id} onClick={() => onMapStyle(item.id)}>{item.label}</button>
            ))}
          </div>
        ) : null}
      </div>
      {loadingSignals ? <p className="map-loading" role="status">Loading live signals</p> : null}
      {safetyAlert ? (
        <aside className="safety-alert" data-level={safetyAlert.level} role="status">
          <div>
            <strong>{safetyAlert.name}</strong>
            <span>{safetyAlert.level === "danger" ? "High danger" : safetyAlert.level === "caution" ? "Caution" : "Safe"} · {causeLabel(safetyAlert.cause)}</span>
          </div>
          <button type="button" aria-label="Dismiss safety alert" onClick={onDismissAlert}><X size={16} strokeWidth={1.75} /></button>
        </aside>
      ) : null}
      {cameraOpen && cameraPop ? (
        <aside
          ref={popRef}
          className="camera-pop"
          style={{ left: cameraPop.left, top: cameraPop.top }}
          onPointerDown={(event) => event.stopPropagation()}
          onPointerUp={(event) => event.stopPropagation()}
        >
          <div className="camera-pop-head">
            <strong>{cameraOpen.title}</strong>
            <button type="button" aria-label="Close camera preview" onClick={() => setCameraPopClosed(cameraOpen.id)}><X size={16} strokeWidth={1.75} /></button>
          </div>
          <img src={cameraStillUrl(cameraOpen.still || "", Date.now())} alt={cameraOpen.title} />
          <p>{cameraOpen.detail}</p>
          <small>{cameraOpen.credit || "Public camera"}</small>
        </aside>
      ) : null}
      <div className="eye-zoom" onPointerDown={(event) => event.stopPropagation()} onPointerUp={(event) => event.stopPropagation()}>
        <button type="button" aria-label={fullView ? "Leave full view" : "Full view"} title={fullView ? "Leave full view" : "Full view"} onClick={() => onFullView?.(!fullView)}>{fullView ? "▣" : "▢"}</button>
        <button type="button" aria-label="Recenter" title="Recenter" onClick={recenter}>⌖</button>
        <button type="button" aria-label="Reset north" title="Reset north" onClick={resetNorth} style={{ transform: `rotate(${-view.bearing}deg)` }}>⬆</button>
        <button type="button" aria-label="Zoom in" title="Zoom in" onClick={() => zoomBy(1)}>+</button>
        <button type="button" aria-label="Zoom out" title="Zoom out" onClick={() => zoomBy(-1)}>−</button>
        {onSolaCam ? (
          <>
            <button type="button" aria-label="3D globe" title="3D globe" data-active={solaCam === "3d"} onClick={() => onSolaCam("3d")}>3D</button>
            <button type="button" aria-label="2D map" title="2D map" data-active={solaCam === "2d"} onClick={() => onSolaCam("2d")}>2D</button>
          </>
        ) : null}
      </div>
      <p className="map-credit">{tileCredit(mapStyle)}</p>
      {atlas ? null : (
        <div className="eye-hud">
          <span>{mode === "scan" ? "Earth scan" : mode === "street" ? "Street level" : mapStyle === "satellite" ? "Satellite" : "Map"} · {view.zoom.toFixed(1)} · {groundPixel(view.zoom)} · double-click zooms</span>
          <strong>{readout ? readout.decimal : "Move across the map"}</strong>
          <em>{readout ? readout.dms : "The crosshair is the locked coordinate"}</em>
          <small>{tileCredit(mapStyle)}</small>
        </div>
      )}
      {mode === "street" ? <StreetLevel lat={view.lat} lon={view.lon} /> : null}
    </div>
  );
}

function StreetLevel({ lat, lon }: { lat: number; lon: number }) {
  const keyLat = lat.toFixed(3);
  const keyLon = lon.toFixed(3);
  const [state, setState] = useState<"load" | "ready" | "soon">("load");
  const [shot, setShot] = useState<{ image: string; shot: string; credit: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setState("load");
      fetch(`/api/street?lat=${keyLat}&lon=${keyLon}`, { signal: controller.signal, cache: "no-store" })
        .then((response) => (response.ok ? response.json() : null))
        .then((data: { status?: string; image?: string; shot?: string; credit?: string } | null) => {
          if (!data || data.status !== "ready" || !data.image) {
            setShot(null);
            setState("soon");
            return;
          }
          setShot({ image: data.image, shot: data.shot || "", credit: data.credit || "KartaView contributors, CC BY-SA" });
          setState("ready");
        })
        .catch((error: { name?: string }) => {
          if (error?.name === "AbortError") return;
          setShot(null);
          setState("soon");
        });
    }, 400);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [keyLat, keyLon]);

  if (state !== "ready" || !shot) return null;
  return (
    <aside className="street-view">
      <img src={shot.image} alt="Street-level photo nearest this point" />
      <p>{`${shot.shot} · ${shot.credit}`}</p>
    </aside>
  );
}

const CONTINENTS: { name: string; lat: number; lon: number; km: number }[] = [
  { name: "Asia", lat: 34, lon: 90, km: 44.58 },
  { name: "Africa", lat: 6, lon: 14, km: 30.37 },
  { name: "North America", lat: 48, lon: -102, km: 24.71 },
  { name: "South America", lat: -15, lon: -60, km: 17.84 },
  { name: "Antarctica", lat: -80, lon: 0, km: 14.2 },
  { name: "Europe", lat: 50, lon: 15, km: 10.18 },
  { name: "Australia", lat: -25, lon: 134, km: 7.69 },
];

const PRETTY: Record<string, string> = {
  "United States of America": "United States",
  "Dem. Rep. Congo": "DR Congo",
  "Central African Rep.": "Central African Republic",
  "S. Sudan": "South Sudan",
  "Eq. Guinea": "Equatorial Guinea",
  "W. Sahara": "Western Sahara",
};

function trueRank(place: { area: number; lat: number }) {
  const cosine = Math.cos((place.lat * Math.PI) / 180);
  return place.area * cosine * cosine;
}

function continentSize(km: number) {
  return Math.round(13 + 9 * Math.sqrt(km / 44.58));
}

function useEarthWheel(ref: React.RefObject<HTMLElement | null>, onZoom: (delta: number, x: number, y: number) => void, live: boolean) {
  const zoomRef = useRef(onZoom);
  zoomRef.current = onZoom;
  useEffect(() => {
    const node = ref.current;
    if (!live || !node) return;
    let pinch: number | null = null;
    const wheel = (event: WheelEvent) => {
      if (!node.contains(event.target as Node)) return;
      event.preventDefault();
      let dy = event.deltaY;
      if (event.deltaMode === 1) dy *= 16;
      else if (event.deltaMode === 2) dy *= node.clientHeight || 800;
      const trackpad = event.deltaMode === 0 && Math.abs(event.deltaY) < 50;
      const gain = event.ctrlKey ? 0.014 : trackpad ? 0.0075 : 0.0024;
      zoomRef.current(-dy * gain, event.clientX, event.clientY);
    };
    const blockGesture = (event: Event) => {
      const target = event.target;
      if (target instanceof Node && node.contains(target)) event.preventDefault();
    };
    const touchStart = (event: TouchEvent) => {
      if (event.touches.length !== 2) return;
      event.preventDefault();
      pinch = Math.hypot(event.touches[0].clientX - event.touches[1].clientX, event.touches[0].clientY - event.touches[1].clientY);
    };
    const touchMove = (event: TouchEvent) => {
      if (event.touches.length !== 2 || pinch == null || pinch === 0) return;
      event.preventDefault();
      const dist = Math.hypot(event.touches[0].clientX - event.touches[1].clientX, event.touches[0].clientY - event.touches[1].clientY);
      const midX = (event.touches[0].clientX + event.touches[1].clientX) / 2;
      const midY = (event.touches[0].clientY + event.touches[1].clientY) / 2;
      zoomRef.current(Math.log2(dist / pinch), midX, midY);
      pinch = dist;
    };
    const touchEnd = () => {
      pinch = null;
    };
    node.addEventListener("wheel", wheel, { passive: false, capture: true });
    node.addEventListener("gesturestart", blockGesture, { passive: false });
    node.addEventListener("gesturechange", blockGesture, { passive: false });
    node.addEventListener("touchstart", touchStart, { passive: false });
    node.addEventListener("touchmove", touchMove, { passive: false });
    node.addEventListener("touchend", touchEnd);
    node.addEventListener("touchcancel", touchEnd);
    return () => {
      node.removeEventListener("wheel", wheel, true);
      node.removeEventListener("gesturestart", blockGesture);
      node.removeEventListener("gesturechange", blockGesture);
      node.removeEventListener("touchstart", touchStart);
      node.removeEventListener("touchmove", touchMove);
      node.removeEventListener("touchend", touchEnd);
      node.removeEventListener("touchcancel", touchEnd);
    };
  }, [ref, live]);
}

function Globe({
  center,
  markers,
  routes,
  selectedId,
  wide,
  onSelect,
  onFix,
  onClose,
  cursor,
  setCursor,
}: {
  center: { lat: number; lon: number };
  markers: Marker[];
  routes: { id: string; points: { lat: number; lon: number }[] }[];
  selectedId: string | null;
  wide: boolean;
  onSelect: (marker: Marker) => void;
  onFix: (lat: number, lon: number) => void;
  onClose: () => void;
  cursor: { lat: number; lon: number } | null;
  setCursor: (fix: { lat: number; lon: number } | null) => void;
}) {
  const shell = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const reachRef = useRef(wide ? 0.34 : 0.38);
  const [reach, setReach] = useState(reachRef.current);
  const reachFrame = useRef(0);
  const spin = useRef({ yaw: (-center.lon * Math.PI) / 180, pitch: Math.max(-1.45, Math.min(1.45, (center.lat * Math.PI) / 180)) });
  const drag = useRef<{ x: number; y: number; yaw: number; pitch: number } | null>(null);
  const aimed = useRef("");

  useEffect(() => {
    const key = `${selectedId ?? "fix"}:${center.lat.toFixed(4)}:${center.lon.toFixed(4)}`;
    if (aimed.current === key) return;
    aimed.current = key;
    spin.current = {
      yaw: (-center.lon * Math.PI) / 180,
      pitch: Math.max(-1.45, Math.min(1.45, (center.lat * Math.PI) / 180)),
    };
  }, [center.lat, center.lon, selectedId]);

  useEffect(() => {
    const node = canvas.current;
    if (!node) return;
    let frame = 0;
    const draw = () => {
      const rect = node.getBoundingClientRect();
      const ratio = window.devicePixelRatio || 1;
      node.width = Math.max(1, rect.width * ratio);
      node.height = Math.max(1, rect.height * ratio);
      const context = node.getContext("2d");
      if (!context) return;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      const width = rect.width;
      const height = rect.height;
      const cx = width / 2;
      const cy = height / 2;
      const radius = Math.min(width, height) * reachRef.current;
      context.clearRect(0, 0, width, height);
      const sky = context.createRadialGradient(cx, cy, radius * 0.2, cx, cy, radius * 1.35);
      sky.addColorStop(0, "rgba(40, 120, 150, 0.35)");
      sky.addColorStop(1, "rgba(4, 10, 16, 0)");
      context.fillStyle = sky;
      context.beginPath();
      context.arc(cx, cy, radius * 1.35, 0, Math.PI * 2);
      context.fill();
      context.beginPath();
      context.arc(cx, cy, radius, 0, Math.PI * 2);
      context.strokeStyle = "rgba(92, 225, 255, 0.85)";
      context.lineWidth = 1.4;
      context.stroke();
      context.save();
      context.beginPath();
      context.arc(cx, cy, radius, 0, Math.PI * 2);
      context.clip();
      context.fillStyle = "#0b4e70";
      context.fillRect(0, 0, width, height);
      const place = (lat: number, lon: number) => {
        const latR = (lat * Math.PI) / 180;
        const lonR = (lon * Math.PI) / 180 + spin.current.yaw;
        let x = Math.cos(latR) * Math.sin(lonR);
        let y = Math.sin(latR);
        let z = Math.cos(latR) * Math.cos(lonR);
        const pitch = spin.current.pitch;
        const nextY = y * Math.cos(pitch) - z * Math.sin(pitch);
        const nextZ = y * Math.sin(pitch) + z * Math.cos(pitch);
        y = nextY;
        z = nextZ;
        return { x: cx + x * radius, y: cy - y * radius, z, front: z > 0.08 };
      };
      context.strokeStyle = "rgba(244, 236, 214, 0.9)";
      context.lineWidth = 1.15;
      for (const ring of LAND_RINGS) {
        context.beginPath();
        let drawing = false;
        let previous: number | null = null;
        for (const [lon, lat] of ring) {
          if (previous != null && Math.abs(lon - previous) > 180) drawing = false;
          const point = place(lat, lon);
          if (!point.front) drawing = false;
          else if (!drawing) context.moveTo(point.x, point.y);
          else context.lineTo(point.x, point.y);
          drawing = point.front;
          previous = lon;
        }
        context.stroke();
      }
      context.strokeStyle = "rgba(243, 197, 107, 0.85)";
      context.lineWidth = 1.4;
      for (const lane of routes) {
        context.beginPath();
        let drawing = false;
        for (const point of lane.points) {
          const placed = place(point.lat, point.lon);
          if (!placed.front) drawing = false;
          else if (!drawing) context.moveTo(placed.x, placed.y);
          else context.lineTo(placed.x, placed.y);
          drawing = placed.front;
        }
        context.stroke();
      }
      context.textAlign = "center";
      context.fillStyle = "rgba(255, 248, 230, 0.95)";
      for (const continent of CONTINENTS) {
        const point = place(continent.lat, continent.lon);
        if (point.z < 0.45) continue;
        context.font = `650 ${continentSize(continent.km)}px sans-serif`;
        context.fillText(continent.name, point.x, point.y);
      }
      context.fillStyle = "rgba(255, 255, 255, 0.82)";
      context.font = "600 11px sans-serif";
      for (const placeName of COUNTRY_LABELS) {
        if (trueRank(placeName) < 180) continue;
        const point = place(placeName.lat, placeName.lon);
        if (!point.front) continue;
        context.fillText(PRETTY[placeName.name] ?? placeName.name, point.x, point.y + 14);
      }
      context.strokeStyle = "rgba(92, 225, 255, 0.28)";
      context.lineWidth = 1;
      for (let lat = -60; lat <= 60; lat += 30) {
        context.beginPath();
        for (let lon = -180; lon <= 180; lon += 6) {
          const point = place(lat, lon);
          if (!point.front) continue;
          if (lon === -180) context.moveTo(point.x, point.y);
          else context.lineTo(point.x, point.y);
        }
        context.stroke();
      }
      for (let lon = -180; lon < 180; lon += 30) {
        context.beginPath();
        for (let lat = -80; lat <= 80; lat += 4) {
          const point = place(lat, lon);
          if (!point.front) continue;
          if (lat === -80) context.moveTo(point.x, point.y);
          else context.lineTo(point.x, point.y);
        }
        context.stroke();
      }
      context.strokeStyle = "rgba(215, 180, 255, 0.55)";
      context.lineWidth = 1.1;
      for (const marker of markers) {
        if (!marker.orbit || marker.orbit.length < 2 || marker.detail.startsWith("starlink")) continue;
        context.beginPath();
        let drawing = false;
        let previous: number | null = null;
        for (const [lat, lon] of marker.orbit) {
          if (previous != null && Math.abs(lon - previous) > 180) drawing = false;
          const point = place(lat, lon);
          if (!point.front) drawing = false;
          else if (!drawing) context.moveTo(point.x, point.y);
          else context.lineTo(point.x, point.y);
          drawing = point.front;
          previous = lon;
        }
        context.stroke();
      }
      for (const marker of markers) {
        const fix = satelliteFix(marker);
        const point = place(fix.lat, fix.lon);
        if (!point.front) continue;
        const selected = selectedId === marker.id;
        drawFa(context, iconFor(marker), point.x, point.y, selected ? 18 : 13, selected ? "#ffffff" : inkFor(marker), iconTurn(marker));
        if (!selected) continue;
        context.strokeStyle = "rgba(255, 255, 255, 0.95)";
        context.lineWidth = 1.2;
        context.beginPath();
        context.arc(point.x, point.y, 14, 0, Math.PI * 2);
        context.stroke();
      }
      context.restore();
      frame = window.requestAnimationFrame(draw);
    };
    frame = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(frame);
  }, [markers, routes, selectedId]);

  function locate(event: React.MouseEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left - rect.width / 2;
    const y = event.clientY - rect.top - rect.height / 2;
    const radius = Math.min(rect.width, rect.height) * reachRef.current;
    const nx = x / radius;
    const ny = -y / radius;
    if (nx * nx + ny * ny > 1) return null;
    const nz = Math.sqrt(1 - nx * nx - ny * ny);
    const pitch = spin.current.pitch;
    const y1 = ny * Math.cos(pitch) + nz * Math.sin(pitch);
    const z1 = -ny * Math.sin(pitch) + nz * Math.cos(pitch);
    const lat = Math.asin(Math.max(-1, Math.min(1, y1))) * (180 / Math.PI);
    const lon = wrapLon((Math.atan2(nx, z1) - spin.current.yaw) * (180 / Math.PI));
    return { lat, lon, x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function nudge(delta: number) {
    const next = reachRef.current * 2 ** delta;
    if (next > 0.8) {
      onClose();
      return;
    }
    reachRef.current = Math.max(0.18, next);
    if (reachFrame.current) return;
    reachFrame.current = window.requestAnimationFrame(() => {
      reachFrame.current = 0;
      setReach(reachRef.current);
    });
  }

  useEarthWheel(shell, (delta) => nudge(delta), true);

  return (
    <div
      ref={shell}
      className="eye-map globe"
      data-reach={reach.toFixed(2)}
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft") spin.current.yaw -= 0.18;
        else if (event.key === "ArrowRight") spin.current.yaw += 0.18;
        else if (event.key === "ArrowUp") spin.current.pitch = Math.max(-1.1, spin.current.pitch - 0.12);
        else if (event.key === "ArrowDown") spin.current.pitch = Math.min(1.1, spin.current.pitch + 0.12);
        else if (event.key === "+" || event.key === "=") { event.preventDefault(); nudge(0.28); return; }
        else if (event.key === "-" || event.key === "_") { event.preventDefault(); nudge(-0.28); return; }
        else return;
        event.preventDefault();
      }}
    >
      <canvas
        ref={canvas}
        aria-label="Holographic earth"
        onDoubleClick={(event) => {
          if (locate(event)) nudge(0.42);
        }}
        onPointerDown={(event) => {
          drag.current = { x: event.clientX, y: event.clientY, yaw: spin.current.yaw, pitch: spin.current.pitch };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const hit = locate(event);
          if (hit) setCursor({ lat: hit.lat, lon: hit.lon });
          if (!drag.current) return;
          spin.current.yaw = drag.current.yaw + (event.clientX - drag.current.x) / 180;
          spin.current.pitch = Math.max(-1.1, Math.min(1.1, drag.current.pitch + (event.clientY - drag.current.y) / 220));
        }}
        onPointerUp={(event) => {
          const moved = drag.current ? Math.hypot(event.clientX - drag.current.x, event.clientY - drag.current.y) : 0;
          drag.current = null;
          const hit = locate(event);
          if (!hit || moved > 5) return;
          const near = markers
            .map((marker) => {
              const fix = satelliteFix(marker);
              return { marker, score: Math.hypot(fix.lon - hit.lon, fix.lat - hit.lat) };
            })
            .sort((left, right) => left.score - right.score)[0];
          if (near && near.score < 4) onSelect(near.marker);
          else onFix(hit.lat, hit.lon);
        }}
      />
      <ul className="eye-legend">
        {LEGEND.map((item) => (
          <li key={item.label}>
            <span style={{ color: item.color }}><OrionIcon name={LAYER_ICON[item.layer] ?? "event"} size={12} /></span>
            {item.label}
          </li>
        ))}
      </ul>
      <div className="eye-zoom">
        <button type="button" aria-label="Zoom in" onPointerDown={(event) => event.stopPropagation()} onClick={() => nudge(0.35)}>+</button>
        <button type="button" aria-label="Zoom out" onPointerDown={(event) => event.stopPropagation()} onClick={() => nudge(-0.35)}>−</button>
      </div>
      <div className="eye-hud">
        <span>{reach < 0.3 ? "Whole earth" : "Holographic earth"}</span>
        <strong>{(cursor ? formatFix(cursor.lat, cursor.lon) : formatFix(center.lat, center.lon)).decimal}</strong>
        <em>{(cursor ? formatFix(cursor.lat, cursor.lon) : formatFix(center.lat, center.lon)).dms}</em>
      </div>
    </div>
  );
}

export { Globe };
