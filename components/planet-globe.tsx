"use client";

import { useEffect, useRef, useState } from "react";
import { DOSSIER, geoPoint, jovianMoons, type WorldId } from "@/lib/solar";
import { paintWorld, watchWorldMaps, worldAtlas } from "./planet-skin";

function formatLat(value: number) {
  const side = value >= 0 ? "N" : "S";
  return `${Math.abs(value).toFixed(2)}° ${side}`;
}

function formatLon(value: number) {
  const wrapped = ((value + 180) % 360 + 360) % 360 - 180;
  const side = wrapped >= 0 ? "E" : "W";
  return `${Math.abs(wrapped).toFixed(2)}° ${side}`;
}

export default function PlanetGlobe({
  world,
  date,
  onImagery,
  onStreet,
}: {
  world: WorldId;
  date: Date;
  onImagery?: () => void;
  onStreet?: () => void;
}) {
  const shell = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number; yaw: number; pitch: number } | null>(null);
  const [size, setSize] = useState({ width: 800, height: 560 });
  const [yaw, setYaw] = useState(0.4);
  const [pitch, setPitch] = useState(0.35);
  const [distance, setDistance] = useState(2.7);
  const [atlas, setAtlas] = useState(0);
  const dossier = DOSSIER[world];
  const altitude = Math.max(0, (distance - 1) * dossier.radiusKm);
  const close = distance < 1.45;

  useEffect(() => {
    setYaw(0.4);
    setPitch(0.35);
    setDistance(2.7);
  }, [world]);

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
    const node = shell.current;
    if (!node) return;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const gain = event.ctrlKey ? 0.01 : 0.0014;
      setDistance((current) => {
        const next = current * Math.exp(event.deltaY * gain);
        return Math.min(6, Math.max(1.04, next));
      });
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
    let seed = 19;
    for (let star = 0; star < 160; star += 1) {
      seed = (seed * 16807) % 2147483647;
      const sx = (seed % 10000) / 10000 * width;
      seed = (seed * 16807) % 2147483647;
      const sy = (seed % 10000) / 10000 * height;
      context.fillStyle = "rgba(244, 240, 230, 0.8)";
      context.fillRect(sx, sy, seed % 3 === 0 ? 1.6 : 1, seed % 3 === 0 ? 1.6 : 1);
    }
    const radius = Math.min(width, height) * 0.46 / Math.max(0.72, distance * 0.62);
    const cx = width / 2;
    const cy = height / 2;
    paintWorld(context, cx, cy, radius, world, yaw, pitch);

    const placeMoon = (angle: number, reach: number, ink: string, label: string) => {
      const mx = cx + Math.cos(angle) * reach;
      const my = cy + Math.sin(angle) * 0.42 * reach;
      context.fillStyle = ink;
      context.beginPath();
      context.arc(mx, my, Math.max(2.5, radius * 0.045), 0, Math.PI * 2);
      context.fill();
      if (radius > 70) {
        context.fillStyle = "#f7f4ee";
        context.font = "600 11px sans-serif";
        context.fillText(label, mx + 8, my + 4);
      }
    };

    if (world === "Earth") {
      const moon = geoPoint("Moon", date);
      placeMoon(Math.atan2(moon.y, moon.x) + yaw, radius * 1.55, "#f4f0e8", "Moon");
    }
    if (world === "Jupiter") {
      const moons = jovianMoons(date);
      const farthest = Math.max(...moons.map((moon) => Math.hypot(moon.x, moon.y)), 0.001);
      for (const moon of moons) {
        const reach = (Math.hypot(moon.x, moon.y) / farthest) * radius * 1.7;
        placeMoon(Math.atan2(moon.y, moon.x) + yaw, Math.max(radius * 1.15, reach), "#f0e2c8", moon.label);
      }
    }
  }, [size, world, yaw, pitch, distance, date, atlas]);

  useEffect(() => watchWorldMaps(() => setAtlas((value) => value + 1)), []);

  const lat = (pitch * 180) / Math.PI;
  const lon = (-yaw * 180) / Math.PI;

  return (
    <div
      ref={shell}
      className="ge"
      onDoubleClick={() => setDistance((current) => Math.max(1.04, current * 0.72))}
    >
      <canvas
        ref={canvas}
        aria-label={`${dossier ? world : world} globe`}
        onPointerDown={(event) => {
          drag.current = { x: event.clientX, y: event.clientY, yaw, pitch };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (!drag.current) return;
          setYaw(drag.current.yaw - (event.clientX - drag.current.x) * 0.008);
          setPitch(Math.max(-1.15, Math.min(1.15, drag.current.pitch + (event.clientY - drag.current.y) * 0.008)));
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
      />
      <button type="button" className="ge-compass" aria-label="Reset north" onClick={() => { setYaw(0.4); setPitch(0.35); }}>
        N
      </button>
      <div className="ge-zoom">
        <button type="button" aria-label="Fly closer" onClick={() => setDistance((current) => Math.max(1.04, current * 0.82))}>+</button>
        <button type="button" aria-label="Fly farther" onClick={() => setDistance((current) => Math.min(6, current * 1.18))}>−</button>
      </div>
      {close && world !== "Earth" ? <p className="ge-soon">Surface scan coming soon</p> : null}
      {close && world === "Earth" ? (
        <div className="ge-soon">
          <button type="button" onClick={onImagery}>Open map</button>
          <button type="button" onClick={onStreet}>Street level</button>
        </div>
      ) : null}
      <div className="ge-bar">
        <span>{world}</span>
        <strong>{altitude < 1 ? "At the surface" : `${Math.round(altitude).toLocaleString()} km`}</strong>
        <em>{formatLat(lat)} · {formatLon(lon)}</em>
        <small>{worldAtlas(world) ? `${worldAtlas(world)}. ` : ""}Drag to turn. Scroll to fly closer.</small>
      </div>
    </div>
  );
}
