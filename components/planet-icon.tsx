"use client";

import { useEffect, useRef } from "react";
import type { WorldId } from "@/lib/solar";
import { paintWorld } from "./planet-skin";

export function PlanetIcon({ id, size = 34 }: { id: WorldId; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ratio = 2;
    canvas.width = size * ratio;
    canvas.height = size * ratio;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, canvas.width, canvas.height);
    paintWorld(context, canvas.width / 2, canvas.height / 2, size * ratio * 0.32, id, id === "Saturn" ? 0.2 : 0.8, 0.34);
  }, [id, size]);
  return <canvas ref={ref} className="planet-icon" aria-hidden />;
}
