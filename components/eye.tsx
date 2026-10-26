"use client";

import { useEffect, useMemo, useState } from "react";
import { EYE_BOXES, EYE_LAYERS, type EyePicture, type Marker, type SignalLayer } from "@/lib/eye";
import { SEA_LANES, laneMarkers } from "@/lib/lanes";
import Broadcast from "./broadcast";
import EyeMap, { formatFix, type MapMode } from "./eye-map";

const LAYER_LABEL: Record<SignalLayer, string> = {
  flight: "Flights",
  military: "Military",
  satellite: "Satellites",
  quake: "Quakes",
  storm: "Storms",
  launch: "Launches",
  event: "Earth",
  lane: "Ships",
};

const ALL_LAYERS: SignalLayer[] = [...EYE_LAYERS, "lane"];

const MODES: { id: MapMode; label: string }[] = [
  { id: "satellite", label: "Satellite" },
  { id: "scan", label: "Earth scan" },
  { id: "globe", label: "Hologram" },
];

export default function Eye({
  aside = false,
  planet = false,
  onAside,
  onPlanet,
}: {
  aside?: boolean;
  planet?: boolean;
  onAside?: (next: boolean) => void;
  onPlanet?: (next: boolean) => void;
}) {
  const [box, setBox] = useState(EYE_BOXES[0].id);
  const [picture, setPicture] = useState<EyePicture | null>(null);
  const [layers, setLayers] = useState<Set<SignalLayer>>(() => new Set(ALL_LAYERS));
  const [picked, setPicked] = useState<Marker | null>(null);
  const [fix, setFix] = useState<{ lat: number; lon: number } | null>(null);
  const [mode, setMode] = useState<MapMode>("satellite");
  const [sphere, setSphere] = useState(false);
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

  useEffect(() => {
    if (!planet) return;
    setMode("globe");
    setSphere(true);
  }, [planet]);

  const frame = picture?.box === box ? picture : null;
  const ships = useMemo(() => laneMarkers(), []);
  const visible = useMemo(() => {
    const signals = (frame?.markers ?? []).filter((marker) => layers.has(marker.layer));
    return layers.has("lane") ? [...signals, ...ships] : signals;
  }, [frame, layers, ships]);
  const highlights = visible.filter((marker) => marker.layer !== "flight" && marker.layer !== "satellite" && marker.layer !== "lane").slice(0, 6);
  const focus = picked ?? (fix ? { id: "fix", layer: "event" as const, title: "Map fix", detail: "A point on the earth", lat: fix.lat, lon: fix.lon } : null);
  const focusText = focus ? formatFix(focus.lat, focus.lon) : null;

  function toggle(layer: SignalLayer) {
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
        <button type="button" className="ghost" data-active={aside} onClick={() => onAside?.(!aside)}>
          {aside ? "Menu" : "Menu aside"}
        </button>
        <button type="button" className="ghost" data-active={planet} onClick={() => onPlanet?.(!planet)}>
          {planet ? "Leave planet" : "Whole planet"}
        </button>
        <span className="note">{frame ? `${visible.length} signals · ${wait ? `${wait} ms` : "live"}` : "Opening Skim Earth Tracker"}</span>
      </div>
      <div className="eye-bar layers">
        {ALL_LAYERS.map((layer) => (
          <button key={layer} type="button" className="ghost layer-chip" data-layer={layer} data-active={layers.has(layer)} onClick={() => toggle(layer)}>
            {LAYER_LABEL[layer]}
            {layer === "lane" ? ` ${SEA_LANES.length}` : frame ? ` ${frame.counts[layer]}` : ""}
          </button>
        ))}
      </div>
      {planet && frame ? (
        <p className="planet-read">
          {frame.counts.satellite} satellites on orbit · {frame.counts.flight} flights · {frame.counts.military} military · {frame.counts.quake} quakes · {frame.counts.storm} storms · {frame.counts.event} earth events
        </p>
      ) : null}
      <div className="eye-stage">
        <EyeMap
          mode={mode}
          center={aim}
          markers={visible}
          routes={layers.has("lane") ? SEA_LANES : []}
          wide={sphere || planet}
          selectedId={picked?.id ?? null}
          onMode={(next, nextSphere) => {
            setMode(next);
            setSphere(Boolean(nextSphere));
          }}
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
              <p>Zoom in until the ground is under your hands, or roll back until the earth is a sphere. Satellites travel their orbits. Television, radio, and earth cameras sit below.</p>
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
          <Broadcast />
        </aside>
      </div>
    </section>
  );
}
