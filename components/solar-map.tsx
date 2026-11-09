"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { DOSSIER, trajectory, worldById, helioPoint, geoPoint, WORLDS, type WorldId } from "@/lib/solar";
import { paintWorld } from "./planet-skin";

function placeOf(id: WorldId, date: Date, moonLocal: boolean) {
  if (moonLocal && (id === "Moon" || id === "Earth")) return geoPoint(id === "Earth" ? "Earth" : "Moon", date);
  return helioPoint(id, date);
}

export default function SolarMap({
  world,
  date,
  trails,
  labels,
  trueScale,
  onSelect,
}: {
  world: WorldId;
  date: Date;
  trails: boolean;
  labels: boolean;
  trueScale: boolean;
  onSelect: (id: WorldId) => void;
}) {
  const shell = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 800, height: 560 });
  const [zoom, setZoom] = useState(1);
  const [yaw, setYaw] = useState(0);
  const drag = useRef<{ x: number; yaw: number } | null>(null);
  const focused = world !== "Sun";
  const moonLocal = world === "Moon";

  const paths = useMemo(() => {
    const ids = focused ? [world] : WORLDS.filter((item) => item.id !== "Sun" && item.id !== "Moon").map((item) => item.id);
    return ids.map((id) => ({ id, points: trajectory(id, date) }));
  }, [world, focused, date]);

  useEffect(() => {
    const node = shell.current;
    if (!node) return;
    const watch = new ResizeObserver(([entry]) => {
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    watch.observe(node);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    setZoom(1);
    setYaw(0);
  }, [world, trueScale]);

  useEffect(() => {
    const node = shell.current;
    if (!node) return;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const gain = event.ctrlKey ? 0.012 : 0.0016;
      setZoom((current) => Math.min(12, Math.max(0.35, current * Math.exp(-event.deltaY * gain))));
    };
    node.addEventListener("wheel", wheel, { passive: false });
    return () => node.removeEventListener("wheel", wheel);
  }, []);

  useEffect(() => {
    const node = canvas.current;
    if (!node) return;
    const ratio = window.devicePixelRatio || 1;
    node.width = Math.max(1, size.width * ratio);
    node.height = Math.max(1, size.height * ratio);
    const context = node.getContext("2d");
    if (!context) return;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    const width = size.width;
    const height = size.height;
    context.clearRect(0, 0, width, height);
    context.fillStyle = "#02060c";
    context.fillRect(0, 0, width, height);
    let seed = 23;
    for (let star = 0; star < 120; star += 1) {
      seed = (seed * 16807) % 2147483647;
      const sx = ((seed % 10000) / 10000) * width;
      seed = (seed * 16807) % 2147483647;
      const sy = ((seed % 10000) / 10000) * height;
      context.fillStyle = "rgba(244, 240, 230, 0.75)";
      context.fillRect(sx, sy, 1.2, 1.2);
    }

    const span = moonLocal ? 0.0027 : focused ? worldById(world).span * 1.12 : trueScale ? 50 : Math.sqrt(50);
    const reach = Math.min(width, height) * 0.42 * zoom;
    const turn = (x: number, y: number) => {
      const c = Math.cos(yaw);
      const s = Math.sin(yaw);
      return { x: x * c - y * s, y: x * s + y * c };
    };
    const project = (x: number, y: number) => {
      const spun = turn(x, y);
      const radius = Math.hypot(spun.x, spun.y);
      const scaled = trueScale || focused || moonLocal ? radius : Math.sqrt(radius);
      const factor = radius === 0 ? 0 : (scaled / span) * reach;
      return {
        x: width / 2 + (radius === 0 ? 0 : (spun.x / radius) * factor),
        y: height / 2 - (radius === 0 ? 0 : (spun.y / radius) * factor),
      };
    };

    if (trails) {
      for (const path of paths) {
        const ink = worldById(path.id).color;
        context.beginPath();
        path.points.forEach((point, index) => {
          const placed = project(point.x, point.y);
          if (index === 0) context.moveTo(placed.x, placed.y);
          else context.lineTo(placed.x, placed.y);
        });
        if (path.points.length > 2) {
          const first = project(path.points[0].x, path.points[0].y);
          context.lineTo(first.x, first.y);
        }
        context.strokeStyle = ink;
        context.globalAlpha = focused ? 0.85 : 0.45;
        context.lineWidth = focused ? 1.6 : 1;
        context.stroke();
        context.globalAlpha = 1;
      }
    }

    const origin = project(0, 0);
    paintWorld(context, origin.x, origin.y, moonLocal ? 18 : 22, moonLocal ? "Earth" : "Sun", 0.4, 0.2);
    if (labels) {
      context.fillStyle = "#fff8ea";
      context.font = "600 12px sans-serif";
      context.textAlign = "center";
      context.fillText(moonLocal ? "Earth" : "Sun", origin.x, origin.y - 30);
      context.textAlign = "left";
    }

    const drawBody = (id: WorldId) => {
      const point = placeOf(id, date, moonLocal);
      const placed = project(point.x, point.y);
      const km = DOSSIER[id].radiusKm;
      const body = Math.min(16, 3.2 + Math.log10(km) * 1.35);
      const selected = id === world;
      paintWorld(context, placed.x, placed.y, selected ? body * 1.25 : body, id, 0.8, 0.32);
      if (labels) {
        context.fillStyle = "#f7f4ee";
        context.font = "600 12px sans-serif";
        context.textAlign = "left";
        context.fillText(worldById(id).label, placed.x + body + 6, placed.y + 4);
      }
      return { id, ...placed };
    };

    const hits = (focused ? [world] : WORLDS.filter((item) => item.id !== "Sun").map((item) => item.id)).map((id) => drawBody(id));
    node.dataset.hits = JSON.stringify(hits);
  }, [size, paths, date, world, trails, labels, trueScale, zoom, yaw, focused, moonLocal]);

  function hitTest(event: React.PointerEvent<HTMLCanvasElement>) {
    const raw = event.currentTarget.dataset.hits;
    if (!raw) return null;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const hits = JSON.parse(raw) as { id: WorldId; x: number; y: number }[];
    return hits.find((item) => Math.hypot(item.x - x, item.y - y) < 18) ?? null;
  }

  return (
    <div ref={shell} className="eye-map solar">
      <canvas
        ref={canvas}
        aria-label="Solar system"
        onPointerDown={(event) => {
          drag.current = { x: event.clientX, yaw };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (!drag.current) return;
          setYaw(drag.current.yaw + (event.clientX - drag.current.x) * 0.005);
        }}
        onPointerUp={(event) => {
          const moved = drag.current ? Math.abs(event.clientX - drag.current.x) : 0;
          drag.current = null;
          if (moved > 5) return;
          const hit = hitTest(event);
          if (hit) onSelect(hit.id);
        }}
      />
      <div className="eye-hud">
        <span>{moonLocal ? "Earth center" : focused ? `${worldById(world).label} trajectory` : "The Sun stays at the center"}</span>
        <strong>{trueScale || focused ? "True distance" : "Spread so the inner worlds stay visible"}</strong>
        <small>Drag turns the chart around the Sun</small>
      </div>
    </div>
  );
}
