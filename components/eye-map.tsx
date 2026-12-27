"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { cameraStillUrl } from "@/lib/broadcast";
import { satelliteFix, type Marker } from "@/lib/eye";
import { COUNTRY_LABELS, LAND_RINGS } from "@/lib/land";
import { clusterPins } from "@/lib/map-cluster";
import { MAP_STYLES, tileCredit, tileSources, type MapStyle } from "@/lib/map-tiles";
import { LEGEND, LegendMark, SignalIcon, drawFa, iconFor, iconTurn, inkFor } from "./eye-icons";

const TILE = 256;
const CAMERA_POP = { width: 260, height: 292 };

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

const MIN_ZOOM = 2;
const MAX_ZOOM = 18;

type View = { lat: number; lon: number; zoom: number };

function groundPixel(zoom: number) {
  const meters = 156543.03 / 2 ** zoom;
  if (meters >= 1000) return `${(meters / 1000).toFixed(meters >= 10000 ? 0 : 1)} km`;
  if (meters >= 10) return `${Math.round(meters)} m`;
  return `${meters.toFixed(1)} m`;
}

function zoomAt(view: View, zoom: number, clientX: number, clientY: number, rect: DOMRect) {
  const origin = project(view.lat, view.lon, view.zoom);
  const worldX = origin.x + (clientX - rect.left - rect.width / 2);
  const worldY = origin.y + (clientY - rect.top - rect.height / 2);
  const under = unproject(worldX, worldY, view.zoom);
  const next = project(under.lat, under.lon, zoom);
  const center = unproject(
    next.x - (clientX - rect.left - rect.width / 2) + rect.width / 2,
    next.y - (clientY - rect.top - rect.height / 2) + rect.height / 2,
    zoom,
  );
  return { lat: center.lat, lon: center.lon, zoom };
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

function wrapLon(lon: number) {
  return ((((lon + 180) % 360) + 360) % 360) - 180;
}

function project(lat: number, lon: number, zoom: number) {
  const size = TILE * 2 ** zoom;
  const x = ((lon + 180) / 360) * size;
  const clamped = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const sine = Math.sin((clamped * Math.PI) / 180);
  const y = (0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI)) * size;
  return { x, y };
}

function unproject(x: number, y: number, zoom: number) {
  const size = TILE * 2 ** zoom;
  const lon = (x / size) * 360 - 180;
  const merc = Math.PI - (2 * Math.PI * y) / size;
  const lat = (180 / Math.PI) * Math.atan(Math.sinh(merc));
  return { lat, lon: wrapLon(lon) };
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

function screenPoint(lat: number, lon: number, view: View, width: number, height: number) {
  const origin = project(view.lat, view.lon, view.zoom);
  const point = project(lat, lon, view.zoom);
  let dx = point.x - origin.x;
  const size = TILE * 2 ** view.zoom;
  if (dx > size / 2) dx -= size;
  if (dx < -size / 2) dx += size;
  return { x: width / 2 + dx, y: height / 2 + (point.y - origin.y) };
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

function showCountry(place: { area: number; lat: number }, zoom: number) {
  const rank = trueRank(place);
  if (zoom < 3) return rank >= 500;
  if (zoom < 5) return rank >= 180;
  if (zoom < 7) return rank >= 40;
  return rank >= 12;
}

function continentSize(km: number) {
  return Math.round(13 + 9 * Math.sqrt(km / 44.58));
}

function ringPath(ring: number[][], view: View, width: number, height: number) {
  let path = "";
  let drawing = false;
  let previous: number | null = null;
  const close = () => {
    drawing = false;
  };
  for (const [lon, lat] of ring) {
    if (previous != null && Math.abs(lon - previous) > 180) close();
    const point = screenPoint(lat, lon, view, width, height);
    const outside = point.x < -80 || point.y < -80 || point.x > width + 80 || point.y > height + 80;
    if (outside) close();
    else {
      path += `${drawing ? "L" : "M"}${point.x.toFixed(1)} ${point.y.toFixed(1)}`;
      drawing = true;
    }
    previous = lon;
  }
  close();
  return path;
}

export default function EyeMap({
  mode,
  center,
  markers,
  routes = [],
  trails = [],
  vectors = [],
  selectedId,
  wide = false,
  showGrid = false,
  showRings = false,
  mapStyle = "tactical",
  loadingSignals = false,
  camerasOn = true,
  flightsOn = true,
  onSelect,
  onHover,
  onFix,
  onMode,
  onMapStyle,
  onToggleCameras,
  onToggleFlights,
}: {
  mode: MapMode;
  center: { lat: number; lon: number; zoom?: number };
  markers: Marker[];
  routes?: { id: string; points: { lat: number; lon: number }[] }[];
  trails?: { id: string; points: { lat: number; lon: number }[]; hot?: boolean }[];
  vectors?: { id: string; from: { lat: number; lon: number }; to: { lat: number; lon: number }; hot?: boolean }[];
  selectedId: string | null;
  wide?: boolean;
  showGrid?: boolean;
  showRings?: boolean;
  mapStyle?: MapStyle;
  loadingSignals?: boolean;
  camerasOn?: boolean;
  flightsOn?: boolean;
  onSelect: (marker: Marker) => void;
  onHover?: (marker: Marker | null) => void;
  onFix: (lat: number, lon: number) => void;
  onMode?: (mode: MapMode, sphere?: boolean) => void;
  onMapStyle?: (style: MapStyle) => void;
  onToggleCameras?: () => void;
  onToggleFlights?: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 640, height: 420 });
  const [view, setView] = useState<View>({ lat: center.lat, lon: center.lon, zoom: 5 });
  const [cursor, setCursor] = useState<{ lat: number; lon: number } | null>(null);
  const [cameraPopClosed, setCameraPopClosed] = useState<string | null>(null);
  const drag = useRef<{ x: number; y: number; lat: number; lon: number; lx: number; ly: number; vx: number; vy: number; t: number } | null>(null);
  const zoomed = useRef<string | null>(null);
  const viewRef = useRef(view);
  const coast = useRef(0);
  const fly = useRef(0);
  const paint = useRef(0);
  const cursorFrame = useRef(0);
  const cursorPending = useRef<{ lat: number; lon: number } | null>(null);
  const [motion, setMotion] = useState(0);
  const sizeRef = useRef(size);
  viewRef.current = view;
  sizeRef.current = size;

  function stopFly() {
    if (fly.current) cancelAnimationFrame(fly.current);
    fly.current = 0;
  }

  function flyTo(target: View) {
    stopFly();
    const start = viewRef.current;
    const reduce = typeof window !== "undefined" && (
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
      || document.documentElement.dataset.motion === "reduced"
    );
    if (reduce) {
      viewRef.current = target;
      setView(target);
      return;
    }
    const began = performance.now();
    let dlon = target.lon - start.lon;
    if (dlon > 180) dlon -= 360;
    if (dlon < -180) dlon += 360;
    const step = (now: number) => {
      const t = Math.min(1, (now - began) / 560);
      const ease = 1 - (1 - t) ** 3;
      const next = {
        lat: start.lat + (target.lat - start.lat) * ease,
        lon: wrapLon(start.lon + dlon * ease),
        zoom: start.zoom + (target.zoom - start.zoom) * ease,
      };
      viewRef.current = next;
      setView(next);
      fly.current = t < 1 ? window.requestAnimationFrame(step) : 0;
    };
    fly.current = window.requestAnimationFrame(step);
  }

  useEffect(() => {
    const current = viewRef.current;
    const tighten = selectedId != null && zoomed.current !== selectedId;
    zoomed.current = selectedId;
    const zoom = typeof center.zoom === "number" ? center.zoom : tighten ? Math.max(current.zoom, 6) : current.zoom;
    const target = { lat: center.lat, lon: center.lon, zoom };
    if (tighten || typeof center.zoom === "number") flyTo(target);
    else setView(target);
    return () => stopFly();
  }, [center.lat, center.lon, center.zoom, selectedId]);

  useEffect(() => {
    setCursor(null);
  }, [mode]);

  useEffect(() => {
    const node = host.current;
    if (!node) return;
    const watch = new ResizeObserver(([entry]) => {
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    watch.observe(node);
    return () => watch.disconnect();
  }, [mode]);

  useEffect(() => {
    if (!markers.some((marker) => marker.orbit && marker.orbit.length > 1)) return;
    const timer = window.setInterval(() => setMotion(Date.now()), 2000);
    return () => window.clearInterval(timer);
  }, [markers]);

  function queueCursor(fix: { lat: number; lon: number }) {
    cursorPending.current = fix;
    if (cursorFrame.current) return;
    cursorFrame.current = window.requestAnimationFrame(() => {
      cursorFrame.current = 0;
      if (cursorPending.current) setCursor(cursorPending.current);
    });
  }

  function commit(next: View) {
    viewRef.current = next;
    if (paint.current) return;
    paint.current = window.requestAnimationFrame(() => {
      paint.current = 0;
      setView(viewRef.current);
    });
  }

  function applyZoom(delta: number, clientX: number, clientY: number) {
    const rect = host.current?.getBoundingClientRect();
    if (!rect) return;
    const current = viewRef.current;
    stopFly();
    const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, current.zoom + delta));
    commit(zoomAt(current, zoom, clientX, clientY, rect));
  }

  useEarthWheel(host, applyZoom, true);
  const atlas = mode === "map" || mode === "street" || mode === "globe";

  const tileZ = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(view.zoom)));
  const scale = 2 ** (view.zoom - tileZ);
  const span = TILE * scale;
  const origin = project(view.lat, view.lon, view.zoom);
  const left = origin.x - size.width / 2;
  const top = origin.y - size.height / 2;
  const count = 2 ** tileZ;
  const xStart = Math.floor(left / span);
  const xEnd = Math.floor((left + size.width) / span);
  const yStart = Math.max(0, Math.floor(top / span));
  const yEnd = Math.min(count - 1, Math.floor((top + size.height) / span));
  const tiles = useMemo(() => {
    const next: { key: string; href: string; fallback: string; proxy: string; left: number; top: number }[] = [];
    for (let y = yStart; y <= yEnd; y += 1) {
      for (let x = xStart; x <= xEnd; x += 1) {
        const wrapped = ((x % count) + count) % count;
        const sources = tileSources(mapStyle, tileZ, wrapped, y);
        next.push({
          key: `${mapStyle}-${tileZ}-${wrapped}-${y}-${x}`,
          href: sources.href,
          fallback: sources.fallback,
          proxy: sources.proxy,
          left: x * span - left,
          top: y * span - top,
        });
      }
    }
    return next;
  }, [mapStyle, tileZ, count, xStart, xEnd, yStart, yEnd, span, left, top]);

  const step = view.zoom >= 6 ? 5 : view.zoom >= 4 ? 10 : 30;
  const west = unproject(left, top, view.zoom).lon;
  const east = unproject(left + size.width, top, view.zoom).lon;
  const north = unproject(left, top, view.zoom).lat;
  const south = unproject(left, top + size.height, view.zoom).lat;
  const grid: { key: string; x1: number; y1: number; x2: number; y2: number }[] = [];
  if (mode === "scan" || showGrid) {
    for (let lon = Math.floor(Math.min(west, east) / step) * step; lon <= Math.max(west, east) + step; lon += step) {
      const topPoint = screenPoint(north, lon, view, size.width, size.height);
      const bottomPoint = screenPoint(south, lon, view, size.width, size.height);
      grid.push({ key: `lon-${lon}`, x1: topPoint.x, y1: 0, x2: bottomPoint.x, y2: size.height });
    }
    for (let lat = Math.floor(south / step) * step; lat <= north + step; lat += step) {
      const start = screenPoint(lat, west, view, size.width, size.height);
      const end = screenPoint(lat, east, view, size.width, size.height);
      grid.push({ key: `lat-${lat}`, x1: 0, y1: start.y, x2: size.width, y2: end.y });
    }
  }

  function pointerLatLon(clientX: number, clientY: number, rect: DOMRect) {
    const current = viewRef.current;
    const origin = project(current.lat, current.lon, current.zoom);
    return unproject(origin.x - rect.width / 2 + (clientX - rect.left), origin.y - rect.height / 2 + (clientY - rect.top), current.zoom);
  }

  function panBy(dx: number, dy: number) {
    const current = viewRef.current;
    const start = project(current.lat, current.lon, current.zoom);
    const next = unproject(start.x + dx, start.y + dy, current.zoom);
    commit({ ...current, lat: next.lat, lon: next.lon });
  }

  function zoomCenter(delta: number) {
    const rect = host.current?.getBoundingClientRect();
    if (!rect) return;
    applyZoom(delta, rect.left + rect.width / 2, rect.top + rect.height / 2);
  }

  const live = useMemo(() => markers.map((marker) => {
    const fix = satelliteFix(marker, motion || undefined);
    return fix.lat === marker.lat && fix.lon === marker.lon ? marker : { ...marker, lat: fix.lat, lon: fix.lon };
  }), [markers, motion]);
  const shown = useMemo(() => {
    const visible = live.filter((marker) => {
      const point = screenPoint(marker.lat, marker.lon, view, size.width, size.height);
      return point.x >= -20 && point.y >= -20 && point.x <= size.width + 20 && point.y <= size.height + 20;
    });
    return clusterPins(visible, (marker) => screenPoint(marker.lat, marker.lon, view, size.width, size.height), {
      zoom: view.zoom,
      selectedId,
    });
  }, [live, view, size.width, size.height, selectedId]);
  const locked = live.find((marker) => marker.id === selectedId) ?? null;
  const lockedPoint = locked ? screenPoint(locked.lat, locked.lon, view, size.width, size.height) : null;
  const lockedText = locked ? formatFix(locked.lat, locked.lon) : null;
  const readout = cursor ? formatFix(cursor.lat, cursor.lon) : lockedText;
  const cameraOpen = locked?.layer === "camera" && locked.still && cameraPopClosed !== locked.id ? locked : null;
  const cameraPoint = cameraOpen ? screenPoint(cameraOpen.lat, cameraOpen.lon, view, size.width, size.height) : null;
  const cameraPop = cameraPoint ? cameraPopPlace(cameraPoint, size) : null;
  useEffect(() => {
    setCameraPopClosed(null);
  }, [selectedId]);

  return (
    <div
      ref={host}
      className={`eye-map${mode === "scan" ? " scan" : ""}${atlas ? " atlas" : ""}`}
      data-style={mapStyle}
      data-zoom={view.zoom.toFixed(2)}
      tabIndex={0}
      onKeyDown={(event) => {
        const width = sizeRef.current.width;
        const height = sizeRef.current.height;
        if (event.key === "ArrowLeft") { event.preventDefault(); panBy(-width * 0.24, 0); }
        else if (event.key === "ArrowRight") { event.preventDefault(); panBy(width * 0.24, 0); }
        else if (event.key === "ArrowUp") { event.preventDefault(); panBy(0, -height * 0.24); }
        else if (event.key === "ArrowDown") { event.preventDefault(); panBy(0, height * 0.24); }
        else if (event.key === "+" || event.key === "=") { event.preventDefault(); zoomCenter(0.7); }
        else if (event.key === "-" || event.key === "_") { event.preventDefault(); zoomCenter(-0.7); }
      }}
      onDoubleClick={(event) => {
        applyZoom(1.2, event.clientX, event.clientY);
      }}
      onPointerDown={(event) => {
        if (coast.current) cancelAnimationFrame(coast.current);
        stopFly();
        drag.current = {
          x: event.clientX,
          y: event.clientY,
          lat: viewRef.current.lat,
          lon: viewRef.current.lon,
          lx: event.clientX,
          ly: event.clientY,
          vx: 0,
          vy: 0,
          t: event.timeStamp,
        };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        queueCursor(pointerLatLon(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect()));
        const active = drag.current;
        if (!active) return;
        const moved = Math.hypot(event.clientX - active.x, event.clientY - active.y);
        const dt = Math.max(8, event.timeStamp - active.t);
        active.vx = ((event.clientX - active.lx) / dt) * 16;
        active.vy = ((event.clientY - active.ly) / dt) * 16;
        active.lx = event.clientX;
        active.ly = event.clientY;
        active.t = event.timeStamp;
        if (moved < 3) return;
        const current = viewRef.current;
        const start = project(active.lat, active.lon, current.zoom);
        const next = unproject(start.x - (event.clientX - active.x), start.y - (event.clientY - active.y), current.zoom);
        commit({ ...current, lat: next.lat, lon: next.lon });
      }}
      onPointerUp={(event) => {
        const active = drag.current;
        const moved = active ? Math.hypot(event.clientX - active.x, event.clientY - active.y) : 0;
        const vx = active?.vx ?? 0;
        const vy = active?.vy ?? 0;
        drag.current = null;
        if (moved < 4) {
          const fix = pointerLatLon(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect());
          onFix(fix.lat, fix.lon);
          return;
        }
        if (Math.hypot(vx, vy) < 0.4) return;
        let glideX = vx;
        let glideY = vy;
        const glide = () => {
          glideX *= 0.86;
          glideY *= 0.86;
          if (Math.hypot(glideX, glideY) < 0.05) return;
          const current = viewRef.current;
          const start = project(current.lat, current.lon, current.zoom);
          const next = unproject(start.x - glideX, start.y - glideY, current.zoom);
          commit({ ...current, lat: next.lat, lon: next.lon });
          coast.current = window.requestAnimationFrame(glide);
        };
        coast.current = window.requestAnimationFrame(glide);
      }}
    >
      <TileLayer tiles={tiles} span={span} />
      <svg className="eye-borders" viewBox={`0 0 ${size.width} ${size.height}`}>
        {atlas ? null : LAND_RINGS.map((ring, index) => {
          const path = ringPath(ring, view, size.width, size.height);
          return path ? <path key={index} d={path} /> : null;
        })}
        {routes.map((lane) => {
          const path = ringPath(lane.points.map((point) => [point.lon, point.lat]), view, size.width, size.height);
          return path ? <path key={lane.id} className="lane" d={path} /> : null;
        })}
        {trails.map((trail) => {
          const path = ringPath(trail.points.map((point) => [point.lon, point.lat]), view, size.width, size.height);
          return path ? <path key={trail.id} className={`flight-trail${trail.hot ? " hot" : ""}`} d={path} /> : null;
        })}
        {vectors.map((vector) => {
          const start = screenPoint(vector.from.lat, vector.from.lon, view, size.width, size.height);
          const end = screenPoint(vector.to.lat, vector.to.lon, view, size.width, size.height);
          return <line key={vector.id} className={`flight-vector${vector.hot ? " hot" : ""}`} x1={start.x} y1={start.y} x2={end.x} y2={end.y} />;
        })}
        {showRings ? [0.18, 0.32, 0.46].map((share) => (
          <circle key={share} className="range-ring" cx={size.width / 2} cy={size.height / 2} r={Math.min(size.width, size.height) * share} />
        )) : null}
      </svg>
      {atlas || view.zoom >= 6 ? null : CONTINENTS.map((continent) => {
        const point = screenPoint(continent.lat, continent.lon, view, size.width, size.height);
        if (point.x < 8 || point.y < 8 || point.x > size.width - 8 || point.y > size.height - 8) return null;
        return (
          <span key={continent.name} className="place-label continent" style={{ left: point.x, top: point.y, fontSize: continentSize(continent.km) }}>
            {continent.name}
          </span>
        );
      })}
      {atlas ? null : COUNTRY_LABELS.filter((place) => showCountry(place, view.zoom)).map((place) => {
        const point = screenPoint(place.lat, place.lon, view, size.width, size.height);
        if (point.x < 8 || point.y < 8 || point.x > size.width - 8 || point.y > size.height - 8) return null;
        return (
          <span key={place.name} className="place-label country" style={{ left: point.x, top: point.y }}>
            {PRETTY[place.name] ?? place.name}
          </span>
        );
      })}
      {mode === "scan" || showGrid ? (
        <svg className="eye-grid" viewBox={`0 0 ${size.width} ${size.height}`}>
          {grid.map((line) => (
            <line key={line.key} x1={line.x1} y1={line.y1} x2={line.x2} y2={line.y2} />
          ))}
        </svg>
      ) : null}
      {!atlas && locked && lockedPoint && lockedText ? (
        <div className="reticule" style={{ left: lockedPoint.x, top: lockedPoint.y }}>
          <i />
          <b>
            {locked.title}
            <small>{lockedText.decimal}</small>
            <small>{lockedText.dms}</small>
          </b>
        </div>
      ) : null}
      {shown.map((pin) => {
        const point = screenPoint(pin.lat, pin.lon, view, size.width, size.height);
        if (point.x < -20 || point.y < -20 || point.x > size.width + 20 || point.y > size.height + 20) return null;
        const marker = pin.members[0];
        const clustered = pin.count > 1;
        return (
          <button
            key={pin.id}
            type="button"
            className={`pin ${pin.layer}${clustered ? " cluster" : ""}${selectedId === marker.id ? " on" : ""}`}
            style={{ left: point.x, top: point.y }}
            title={clustered ? `${pin.count} signals` : `${marker.title} · ${marker.detail}`}
            aria-label={clustered ? `${pin.count} nearby signals` : `${marker.title}, ${marker.layer}`}
            onPointerDown={(event) => event.stopPropagation()}
            onMouseEnter={() => onHover?.(clustered ? null : marker)}
            onMouseLeave={() => onHover?.(null)}
            onClick={(event) => {
              event.stopPropagation();
              if (clustered) {
                const nextZoom = pin.layer === "camera" ? Math.max(viewRef.current.zoom + 2, 9) : viewRef.current.zoom + 2;
                flyTo({ lat: pin.lat, lon: pin.lon, zoom: Math.min(MAX_ZOOM, nextZoom) });
                return;
              }
              onSelect(marker);
            }}
          >
            {clustered ? <b>{pin.count}</b> : <SignalIcon marker={marker} />}
            {clustered ? <span>{pin.count} signals</span> : atlas && selectedId === marker.id ? <span>{marker.title}</span> : atlas ? null : <span>{marker.title}</span>}
          </button>
        );
      })}
      <ul className="eye-legend">
        {LEGEND.map((item) => (
          <li key={item.label}>
            <span style={{ color: item.color }}><LegendMark icon={item.icon} /></span>
            {item.label}
          </li>
        ))}
      </ul>
      <div className="map-toolbar" onPointerDown={(event) => event.stopPropagation()} onPointerUp={(event) => event.stopPropagation()}>
        {onToggleFlights || onToggleCameras ? (
          <div className="map-layers" role="group" aria-label="Map layers">
            {onToggleFlights ? <button type="button" data-active={flightsOn} onClick={onToggleFlights}>Flights</button> : null}
            {onToggleCameras ? <button type="button" data-active={camerasOn} onClick={onToggleCameras}>Cameras</button> : null}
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
      {cameraOpen && cameraPop ? (
        <aside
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
        <button type="button" aria-label="Recenter" title="Recenter" onClick={() => commit({ lat: center.lat, lon: center.lon, zoom: Math.max(viewRef.current.zoom, 4) })}>⌖</button>
        <button type="button" aria-label="Zoom in" title="Zoom in" onClick={() => {
          const rect = host.current?.getBoundingClientRect();
          if (rect) applyZoom(1, rect.left + rect.width / 2, rect.top + rect.height / 2);
        }}>+</button>
        <button type="button" aria-label="Zoom out" title="Zoom out" onClick={() => {
          const rect = host.current?.getBoundingClientRect();
          if (rect) applyZoom(-1, rect.left + rect.width / 2, rect.top + rect.height / 2);
        }}>−</button>
      </div>
      <p className="map-credit">{tileCredit(mapStyle)}</p>
      {atlas ? null : <div className="eye-hud">
        <span>{mode === "scan" ? "Earth scan" : mode === "street" ? "Street level" : mapStyle === "satellite" ? "Satellite" : "Map"} · {view.zoom.toFixed(1)} · {groundPixel(view.zoom)} · double-click zooms</span>
        <strong>{readout ? readout.decimal : "Move across the map"}</strong>
        <em>{readout ? readout.dms : "The crosshair is the locked coordinate"}</em>
        <small>{tileCredit(mapStyle)}</small>
      </div>}
      {mode === "street" ? <StreetLevel lat={view.lat} lon={view.lon} /> : null}
    </div>
  );
}

const TileLayer = memo(function TileLayer({
  tiles,
  span,
}: {
  tiles: { key: string; href: string; fallback: string; proxy: string; left: number; top: number }[];
  span: number;
}) {
  return tiles.map((tile) => (
    <img
      key={tile.key}
      src={tile.href}
      alt=""
      draggable={false}
      decoding="async"
      loading="eager"
      style={{ left: Math.floor(tile.left), top: Math.floor(tile.top), width: Math.ceil(span) + 1, height: Math.ceil(span) + 1 }}
      onError={(event) => {
        const image = event.currentTarget;
        if (image.dataset.proxy === "1") return;
        if (image.dataset.retry !== "1") {
          image.dataset.retry = "1";
          image.src = tile.fallback;
          return;
        }
        image.dataset.proxy = "1";
        image.src = tile.proxy;
      }}
    />
  ));
});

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
            <span style={{ color: item.color }}><LegendMark icon={item.icon} /></span>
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
