"use client";

import { useEffect, useMemo, useState } from "react";
import { Globe, Orbit } from "lucide-react";
import { EYE_BOXES, EYE_LAYERS, type EyePicture, type Marker, type SignalLayer } from "@/lib/eye";
import { SEA_LANES, laneMarkers } from "@/lib/lanes";
import { DOSSIER, WORLDS, solarReading, type WorldId } from "@/lib/solar";
import Broadcast from "./broadcast";
import EyeMap, { formatFix, type MapMode } from "./eye-map";
import PlanetGlobe from "./planet-globe";
import { PlanetIcon } from "./planet-icon";
import SolarMap from "./solar-map";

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
  { id: "street", label: "Street level" },
];

export default function Eye({
  planet = false,
  onPlanet,
}: {
  planet?: boolean;
  onPlanet?: (next: boolean) => void;
}) {
  const [box, setBox] = useState(EYE_BOXES[0].id);
  const [picture, setPicture] = useState<EyePicture | null>(null);
  const [layers, setLayers] = useState<Set<SignalLayer>>(() => new Set(ALL_LAYERS));
  const [picked, setPicked] = useState<Marker | null>(null);
  const [fix, setFix] = useState<{ lat: number; lon: number } | null>(null);
  const [mode, setMode] = useState<MapMode>("satellite");
  const [sphere, setSphere] = useState(false);
  const [scope, setScope] = useState<"system" | "ground">("system");
  const [world, setWorld] = useState<WorldId>("Sun");
  const [when, setWhen] = useState(0);
  const [tick, setTick] = useState(() => Date.now());
  const [trails, setTrails] = useState(true);
  const [nameLabels, setNameLabels] = useState(true);
  const [trueScale, setTrueScale] = useState(false);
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

  useEffect(() => {
    if (when !== 0) return;
    const timer = window.setInterval(() => setTick(Date.now()), 4000);
    return () => window.clearInterval(timer);
  }, [when]);

  const frame = picture?.box === box ? picture : null;
  const ships = useMemo(() => laneMarkers(), []);
  const visible = useMemo(() => {
    const signals = (frame?.markers ?? []).filter((marker) => layers.has(marker.layer));
    return layers.has("lane") ? [...signals, ...ships] : signals;
  }, [frame, layers, ships]);
  const highlights = visible.filter((marker) => marker.layer !== "flight" && marker.layer !== "satellite" && marker.layer !== "lane").slice(0, 6);
  const focus = picked ?? (fix ? { id: "fix", layer: "event" as const, title: "Map fix", detail: "A point on the earth", lat: fix.lat, lon: fix.lon } : null);
  const focusText = focus ? formatFix(focus.lat, focus.lon) : null;
  const skyDate = useMemo(() => new Date(tick + when * 86_400_000), [tick, when]);
  const reading = useMemo(() => solarReading(world, skyDate), [world, skyDate]);
  const span = Math.max(30, Math.round(reading.periodDays || 365));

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
      <div className="eye-bar sola-bar">
        <div className="segment" role="group" aria-label="View">
          <button type="button" data-active={scope === "system"} onClick={() => setScope("system")}>
            <Orbit size={15} strokeWidth={1.75} />
            System
          </button>
          <button type="button" data-active={scope === "ground"} onClick={() => { setScope("ground"); setWorld("Earth"); }}>
            <Globe size={15} strokeWidth={1.75} />
            Ground
          </button>
        </div>
        <div className="worlds" role="group" aria-label="Worlds">
          {WORLDS.map((item) => (
            <button
              key={item.id}
              type="button"
              style={{ "--swatch": item.color } as React.CSSProperties}
              data-active={world === item.id && (item.id === "Earth" || scope === "system")}
              title={item.label}
              aria-label={item.label}
              onClick={() => {
                setScope("system");
                setWorld(item.id);
                setWhen(0);
              }}
            >
              <PlanetIcon id={item.id} />
            </button>
          ))}
        </div>
        <button type="button" className="ghost" data-active={planet} onClick={() => onPlanet?.(!planet)}>
          {planet ? "Leave view" : "Full view"}
        </button>
        <span className="note">
          {scope === "system"
            ? `${reading.label} · ${when === 0 ? "live" : `${when > 0 ? "+" : ""}${when} d`}`
            : frame
              ? `${visible.length} signals · ${wait ? `${wait} ms` : "live"}`
              : "Opening Sola Skimer"}
        </span>
      </div>
      {scope === "ground" ? (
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
      </div>
      ) : world === "Sun" ? (
      <div className="eye-bar layers">
        <button type="button" className="ghost layer-chip" data-active={trails} onClick={() => setTrails((value) => !value)}>Trajectories</button>
        <button type="button" className="ghost layer-chip" data-active={nameLabels} onClick={() => setNameLabels((value) => !value)}>Names</button>
        <button type="button" className="ghost layer-chip" data-active={trueScale} onClick={() => setTrueScale((value) => !value)}>True scale</button>
      </div>
      ) : (
      <div className="eye-bar layers">
        <button type="button" className="ghost layer-chip" onClick={() => setWorld("Sun")}>Orbit chart</button>
        {world === "Earth" ? (
          <>
            <button type="button" className="ghost layer-chip" onClick={() => { setScope("ground"); setMode("satellite"); }}>Imagery</button>
            <button type="button" className="ghost layer-chip" onClick={() => { setScope("ground"); setMode("street"); }}>Street level</button>
          </>
        ) : null}
      </div>
      )}
      {scope === "ground" ? (
      <div className="eye-bar layers">
        {ALL_LAYERS.map((layer) => (
          <button key={layer} type="button" className="ghost layer-chip" data-layer={layer} data-active={layers.has(layer)} onClick={() => toggle(layer)}>
            {LAYER_LABEL[layer]}
            {layer === "lane" ? ` ${SEA_LANES.length}` : frame ? ` ${frame.counts[layer]}` : ""}
          </button>
        ))}
      </div>
      ) : null}
      {planet && scope === "ground" && frame ? (
        <p className="planet-read">
          {frame.counts.satellite} satellites on orbit · {frame.counts.flight} flights · {frame.counts.military} military · {frame.counts.quake} quakes · {frame.counts.storm} storms · {frame.counts.event} earth events
        </p>
      ) : null}
      <div className="eye-stage">
        {scope === "system" ? (
          world === "Sun" ? (
          <SolarMap
            world={world}
            date={skyDate}
            trails={trails}
            labels={nameLabels}
            trueScale={trueScale}
            onSelect={(id) => {
              setWorld(id);
              setWhen(0);
            }}
          />
          ) : (
          <PlanetGlobe
            world={world}
            date={skyDate}
            onImagery={world === "Earth" ? () => { setScope("ground"); setMode("satellite"); } : undefined}
            onStreet={world === "Earth" ? () => { setScope("ground"); setMode("street"); } : undefined}
          />
          )
        ) : (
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
        )}
        <aside className="eye-card">
          {scope === "system" ? (
            <>
              <p className="eyebrow">{reading.kind}</p>
              <h2>{reading.label}</h2>
              <p>{reading.at.toUTCString()}</p>
              <dl className="fix">
                <div>
                  <dt>Radius</dt>
                  <dd>{DOSSIER[world].radiusKm.toLocaleString()} km</dd>
                </div>
                <div>
                  <dt>Atmosphere</dt>
                  <dd>{DOSSIER[world].atmosphere}</dd>
                </div>
                <div>
                  <dt>Moons</dt>
                  <dd>{DOSSIER[world].moons}</dd>
                </div>
                <div>
                  <dt>Surface</dt>
                  <dd>{DOSSIER[world].surface}</dd>
                </div>
                <div>
                  <dt>From the Sun</dt>
                  <dd>{reading.id === "Sun" ? "Held at the center" : `${reading.sunAu.toFixed(4)} AU`}</dd>
                </div>
                <div>
                  <dt>From Earth</dt>
                  <dd>{reading.id === "Earth" ? "Here" : `${reading.earthAu.toFixed(4)} AU`}</dd>
                </div>
                <div>
                  <dt>Ecliptic longitude</dt>
                  <dd>{reading.id === "Sun" ? "Held at the center" : `${reading.longitude.toFixed(2)}°`}</dd>
                </div>
                <div>
                  <dt>Speed</dt>
                  <dd>{reading.id === "Sun" ? "Held at the center" : `${reading.speed.toFixed(2)} km/s`}</dd>
                </div>
                <div>
                  <dt>Orbit</dt>
                  <dd>{reading.periodDays ? `${reading.periodDays.toFixed(1)} days` : "The reference"}</dd>
                </div>
                <div>
                  <dt>Light time</dt>
                  <dd>{reading.id === "Earth" ? "0" : `${reading.lightMinutes.toFixed(1)} min`}</dd>
                </div>
              </dl>
              <label className="when">
                <span>{when === 0 ? "Live" : `${when > 0 ? "+" : ""}${when} days`}</span>
                <input
                  type="range"
                  min={-span}
                  max={span}
                  value={Math.max(-span, Math.min(span, when))}
                  onChange={(event) => setWhen(Number(event.target.value))}
                />
              </label>
              <button type="button" className="ghost" data-active={when === 0} onClick={() => { setWhen(0); setTick(Date.now()); }}>
                Return to now
              </button>
              {world === "Earth" ? (
                <>
                  <button type="button" className="ghost" onClick={() => { setScope("ground"); setMode("satellite"); }}>Open the imagery</button>
                  <button type="button" className="ghost" onClick={() => { setScope("ground"); setMode("street"); }}>Street level</button>
                </>
              ) : null}
              <p className="note">Trajectories from Astronomy Engine, an open VSOP87 and lunar model. Positions refresh while the view is live.</p>
            </>
          ) : focus && focusText ? (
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
              <p className="eyebrow">{frame?.label ?? "Sola Skimer"}</p>
              <h2>Pin a place.</h2>
              <p>Zoom in until the ground is under your hands, or roll back until the earth is a sphere. Satellites travel their orbits. Television, radio, and earth cameras sit below.</p>
            </>
          )}
          {scope === "ground" ? (
            <>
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
            </>
          ) : null}
        </aside>
      </div>
    </section>
  );
}
