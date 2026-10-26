"use client";

import { useEffect, useRef, useState } from "react";
import type { Marker } from "@/lib/eye";

const TILE = 256;
const IMAGERY = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile";

export type MapMode = "satellite" | "scan" | "globe";

type View = { lat: number; lon: number; zoom: number };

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

export default function EyeMap({
  mode,
  center,
  markers,
  selectedId,
  onSelect,
  onFix,
}: {
  mode: MapMode;
  center: { lat: number; lon: number };
  markers: Marker[];
  selectedId: string | null;
  onSelect: (marker: Marker) => void;
  onFix: (lat: number, lon: number) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 640, height: 420 });
  const [view, setView] = useState<View>({ lat: center.lat, lon: center.lon, zoom: 4 });
  const [cursor, setCursor] = useState<{ lat: number; lon: number } | null>(null);
  const drag = useRef<{ x: number; y: number; lat: number; lon: number } | null>(null);
  const zoomed = useRef<string | null>(null);

  useEffect(() => {
    setView((current) => {
      const tighten = selectedId != null && zoomed.current !== selectedId;
      zoomed.current = selectedId;
      return { ...current, lat: center.lat, lon: center.lon, zoom: tighten ? Math.max(current.zoom, 6) : current.zoom };
    });
  }, [center.lat, center.lon, selectedId]);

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

  if (mode === "globe") {
    return (
      <Globe
        center={center}
        markers={markers}
        selectedId={selectedId}
        onSelect={onSelect}
        onFix={onFix}
        cursor={cursor}
        setCursor={setCursor}
      />
    );
  }

  const origin = project(view.lat, view.lon, view.zoom);
  const left = origin.x - size.width / 2;
  const top = origin.y - size.height / 2;
  const count = 2 ** view.zoom;
  const xStart = Math.floor(left / TILE);
  const xEnd = Math.floor((left + size.width) / TILE);
  const yStart = Math.max(0, Math.floor(top / TILE));
  const yEnd = Math.min(count - 1, Math.floor((top + size.height) / TILE));
  const tiles: { key: string; href: string; left: number; top: number }[] = [];
  for (let y = yStart; y <= yEnd; y += 1) {
    for (let x = xStart; x <= xEnd; x += 1) {
      const wrapped = ((x % count) + count) % count;
      tiles.push({
        key: `${view.zoom}-${wrapped}-${y}-${x}`,
        href: `${IMAGERY}/${view.zoom}/${y}/${wrapped}`,
        left: x * TILE - left,
        top: y * TILE - top,
      });
    }
  }

  const step = view.zoom >= 6 ? 5 : view.zoom >= 4 ? 10 : 30;
  const west = unproject(left, top, view.zoom).lon;
  const east = unproject(left + size.width, top, view.zoom).lon;
  const north = unproject(left, top, view.zoom).lat;
  const south = unproject(left, top + size.height, view.zoom).lat;
  const grid: { key: string; x1: number; y1: number; x2: number; y2: number }[] = [];
  if (mode === "scan") {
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

  function pointerLatLon(event: React.PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return unproject(left + (event.clientX - rect.left), top + (event.clientY - rect.top), view.zoom);
  }

  const locked = markers.find((marker) => marker.id === selectedId) ?? null;
  const lockedPoint = locked ? screenPoint(locked.lat, locked.lon, view, size.width, size.height) : null;
  const lockedText = locked ? formatFix(locked.lat, locked.lon) : null;
  const readout = cursor ? formatFix(cursor.lat, cursor.lon) : lockedText;

  return (
    <div
      ref={host}
      className={`eye-map${mode === "scan" ? " scan" : ""}`}
      onPointerDown={(event) => {
        drag.current = { x: event.clientX, y: event.clientY, lat: view.lat, lon: view.lon };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        setCursor(pointerLatLon(event));
        if (!drag.current) return;
        const moved = Math.hypot(event.clientX - drag.current.x, event.clientY - drag.current.y);
        if (moved < 4) return;
        const scale = (TILE * 2 ** view.zoom) / 360;
        const lon = wrapLon(drag.current.lon - (event.clientX - drag.current.x) / scale);
        const start = project(drag.current.lat, drag.current.lon, view.zoom);
        const next = unproject(start.x, start.y + (event.clientY - drag.current.y), view.zoom);
        setView((current) => ({ ...current, lat: next.lat, lon }));
      }}
      onPointerUp={(event) => {
        const moved = drag.current ? Math.hypot(event.clientX - drag.current.x, event.clientY - drag.current.y) : 0;
        drag.current = null;
        if (moved < 4) {
          const fix = pointerLatLon(event);
          onFix(fix.lat, fix.lon);
        }
      }}
      onWheel={(event) => {
        event.preventDefault();
        setView((current) => ({ ...current, zoom: Math.min(8, Math.max(2, current.zoom + (event.deltaY < 0 ? 1 : -1))) }));
      }}
    >
      {tiles.map((tile) => (
        <img key={tile.key} src={tile.href} alt="" draggable={false} style={{ left: tile.left, top: tile.top }} />
      ))}
      {mode === "scan" ? (
        <svg className="eye-grid" viewBox={`0 0 ${size.width} ${size.height}`}>
          {grid.map((line) => (
            <line key={line.key} x1={line.x1} y1={line.y1} x2={line.x2} y2={line.y2} />
          ))}
        </svg>
      ) : null}
      {locked && lockedPoint && lockedText ? (
        <div className="reticule" style={{ left: lockedPoint.x, top: lockedPoint.y }}>
          <i />
          <b>
            {locked.title}
            <small>{lockedText.decimal}</small>
            <small>{lockedText.dms}</small>
          </b>
        </div>
      ) : null}
      {markers.map((marker) => {
        const point = screenPoint(marker.lat, marker.lon, view, size.width, size.height);
        if (point.x < -20 || point.y < -20 || point.x > size.width + 20 || point.y > size.height + 20) return null;
        return (
          <button
            key={marker.id}
            type="button"
            className={`pin ${marker.layer}${selectedId === marker.id ? " on" : ""}`}
            style={{ left: point.x, top: point.y }}
            title={marker.title}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              onSelect(marker);
            }}
          />
        );
      })}
      <div className="eye-zoom">
        <button type="button" onClick={() => setView((current) => ({ ...current, zoom: Math.min(8, current.zoom + 1) }))}>+</button>
        <button type="button" onClick={() => setView((current) => ({ ...current, zoom: Math.max(2, current.zoom - 1) }))}>−</button>
      </div>
      <div className="eye-hud">
        <span>{mode === "scan" ? "Earth scan" : "Satellite"}</span>
        <strong>{readout ? readout.decimal : "Move across the map"}</strong>
        <em>{readout ? readout.dms : "The crosshair is the locked coordinate"}</em>
      </div>
    </div>
  );
}

function Globe({
  center,
  markers,
  selectedId,
  onSelect,
  onFix,
  cursor,
  setCursor,
}: {
  center: { lat: number; lon: number };
  markers: Marker[];
  selectedId: string | null;
  onSelect: (marker: Marker) => void;
  onFix: (lat: number, lon: number) => void;
  cursor: { lat: number; lon: number } | null;
  setCursor: (fix: { lat: number; lon: number } | null) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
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
      const radius = Math.min(width, height) * 0.38;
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
        return { x: cx + x * radius, y: cy - y * radius, front: z > 0 };
      };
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
      for (const marker of markers) {
        const point = place(marker.lat, marker.lon);
        if (!point.front) continue;
        const selected = selectedId === marker.id;
        context.beginPath();
        context.fillStyle = selected ? "#ffffff" : "rgba(92, 225, 255, 0.95)";
        context.arc(point.x, point.y, selected ? 4.5 : 2.2, 0, Math.PI * 2);
        context.fill();
        if (!selected) continue;
        context.strokeStyle = "rgba(255, 255, 255, 0.95)";
        context.lineWidth = 1.2;
        context.beginPath();
        context.arc(point.x, point.y, 12, 0, Math.PI * 2);
        context.moveTo(point.x - 20, point.y);
        context.lineTo(point.x + 20, point.y);
        context.moveTo(point.x, point.y - 20);
        context.lineTo(point.x, point.y + 20);
        context.stroke();
      }
      context.restore();
      frame = window.requestAnimationFrame(draw);
    };
    frame = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(frame);
  }, [markers, selectedId]);

  function locate(event: React.PointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left - rect.width / 2;
    const y = event.clientY - rect.top - rect.height / 2;
    const radius = Math.min(rect.width, rect.height) * 0.38;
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

  return (
    <div className="eye-map globe">
      <canvas
        ref={canvas}
        aria-label="Holographic earth"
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
            .map((marker) => ({ marker, score: Math.hypot(marker.lon - hit.lon, marker.lat - hit.lat) }))
            .sort((left, right) => left.score - right.score)[0];
          if (near && near.score < 4) onSelect(near.marker);
          else onFix(hit.lat, hit.lon);
        }}
      />
      <div className="eye-hud">
        <span>Holographic earth</span>
        <strong>{(cursor ? formatFix(cursor.lat, cursor.lon) : formatFix(center.lat, center.lon)).decimal}</strong>
        <em>{(cursor ? formatFix(cursor.lat, cursor.lon) : formatFix(center.lat, center.lon)).dms}</em>
      </div>
    </div>
  );
}
