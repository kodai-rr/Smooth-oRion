"use client";

import { useEffect, useMemo, useState } from "react";
import { EYE_BOXES, EYE_LAYERS, type EyeLayer, type EyePicture, type Marker } from "@/lib/eye";
import EyeMap, { formatFix, type MapMode } from "./eye-map";

const LAYER_LABEL: Record<EyeLayer, string> = {
  flight: "Flights",
  military: "Military",
  satellite: "Satellites",
  quake: "Quakes",
  storm: "Storms",
  launch: "Launches",
  event: "Earth",
};

const MODES: { id: MapMode; label: string }[] = [
  { id: "satellite", label: "Satellite" },
  { id: "scan", label: "Earth scan" },
  { id: "globe", label: "Hologram" },
];

export default function Eye() {
  const [box, setBox] = useState(EYE_BOXES[0].id);
  const [picture, setPicture] = useState<EyePicture | null>(null);
  const [layers, setLayers] = useState<Set<EyeLayer>>(() => new Set(EYE_LAYERS));
  const [picked, setPicked] = useState<Marker | null>(null);
  const [fix, setFix] = useState<{ lat: number; lon: number } | null>(null);
  const [mode, setMode] = useState<MapMode>("satellite");
  const [wait, setWait] = useState(0);
  const region = EYE_BOXES.find((item) => item.id === box) ?? EYE_BOXES[0];
  const aim = picked
    ? { lat: picked.lat, lon: picked.lon }
    : fix
      ? fix
      : { lat: (region.lamin + region.lamax) / 2, lon: (region.lomin + region.lomax) / 2 };

  useEffect(() => {
    let cancelled = false;
    const pull = async () => {
      const started = performance.now();
      try {
        const response = await fetch(`/api/eye?box=${box}`, { cache: "no-store" });
        if (!response.ok) return;
        const next = (await response.json()) as EyePicture;
        if (cancelled) return;
        setPicture(next);
        setPicked((current) => (current ? next.markers.find((marker) => marker.id === current.id) ?? current : current));
        setWait(Math.round(performance.now() - started));
      } catch {
        if (!cancelled) setWait(0);
      }
    };
    const loop = () => {
      if (document.visibilityState === "hidden") return;
      void pull();
    };
    loop();
    const timer = window.setInterval(loop, 8000);
    document.addEventListener("visibilitychange", loop);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", loop);
    };
  }, [box]);

  const frame = picture?.box === box ? picture : null;
  const visible = useMemo(() => (frame?.markers ?? []).filter((marker) => layers.has(marker.layer)), [frame, layers]);
  const highlights = visible.filter((marker) => marker.layer !== "flight" && marker.layer !== "satellite").slice(0, 6);
  const focus = picked ?? (fix ? { id: "fix", layer: "event" as const, title: "Map fix", detail: "A point on the earth", lat: fix.lat, lon: fix.lon } : null);
  const focusText = focus ? formatFix(focus.lat, focus.lon) : null;

  function toggle(layer: EyeLayer) {
    setLayers((current) => {
      const next = new Set(current);
      if (next.has(layer)) next.delete(layer);
      else next.add(layer);
      return next;
    });
  }

  return (
    <section className="talk eye">
      <div className="eye-bar">
        {EYE_BOXES.map((item) => (
          <button
            key={item.id}
            type="button"
            className="ghost"
            data-active={box === item.id}
            onClick={() => {
              setBox(item.id);
              setPicked(null);
              setFix(null);
            }}
          >
            {item.label}
          </button>
        ))}
        {MODES.map((item) => (
          <button key={item.id} type="button" className="ghost" data-active={mode === item.id} onClick={() => setMode(item.id)}>
            {item.label}
          </button>
        ))}
        <span className="note">{frame ? `${visible.length} signals · ${wait ? `${wait} ms` : "live"}` : "Opening Skim Earth Tracker"}</span>
      </div>
      <div className="eye-bar layers">
        {EYE_LAYERS.map((layer) => (
          <button key={layer} type="button" className="ghost" data-active={layers.has(layer)} onClick={() => toggle(layer)}>
            {LAYER_LABEL[layer]}
            {frame ? ` ${frame.counts[layer]}` : ""}
          </button>
        ))}
      </div>
      <div className="eye-stage">
        <EyeMap
          mode={mode}
          center={aim}
          markers={visible}
          selectedId={picked?.id ?? null}
          onSelect={(marker) => {
            setPicked(marker);
            setFix(null);
          }}
          onFix={(lat, lon) => {
            setFix({ lat, lon });
            setPicked(null);
          }}
        />
        <aside className="eye-card">
          {focus && focusText ? (
            <>
              <p className="eyebrow">{picked ? LAYER_LABEL[picked.layer] : "Fix"}</p>
              <h2>{focus.title}</h2>
              <p>{focus.detail}</p>
              <dl className="fix">
                <div>
                  <dt>Decimal</dt>
                  <dd>{focusText.decimal}</dd>
                </div>
                <div>
                  <dt>Degrees</dt>
                  <dd>{focusText.dms}</dd>
                </div>
                <div>
                  <dt>Latitude</dt>
                  <dd>{focus.lat.toFixed(5)}</dd>
                </div>
                <div>
                  <dt>Longitude</dt>
                  <dd>{focus.lon.toFixed(5)}</dd>
                </div>
              </dl>
            </>
          ) : (
            <>
              <p className="eyebrow">{frame?.label ?? "Skim Earth Tracker"}</p>
              <h2>Pin a place.</h2>
              <p>Satellite shows the ground. Earth scan lays a coordinate grid over it. The hologram is the same earth, turned in your hands.</p>
            </>
          )}
          {frame?.notes.map((note) => (
            <p key={note} className="note">{note}</p>
          ))}
          <ul>
            {highlights.map((marker) => (
              <li key={marker.id}>
                <button type="button" onClick={() => { setPicked(marker); setFix(null); }}>
                  <strong>{marker.title}</strong>
                  <span>{formatFix(marker.lat, marker.lon).decimal}</span>
                </button>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </section>
  );
}
