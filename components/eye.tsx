"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { PanelLeft, PanelLeftClose } from "lucide-react";
import { cameraMarkers, cameraStillUrl } from "@/lib/broadcast";
import { EYE_BOXES, EYE_LAYERS, type EyePicture, type Marker, type SignalLayer } from "@/lib/eye";
import { altitudeBand, appendTrail, headingPoint, type FlightRoute, type TrackPoint } from "@/lib/flight-track";
import {
  flightEtaLabel,
  launchEtaLabel,
  launchTrajectory,
  orbitPoints,
  satelliteEtaLabel,
  shipEtaLabel,
  type RouteTrack,
} from "@/lib/route-eta";
import { MAP_STYLES, focusZoom, type MapStyle } from "@/lib/map-tiles";
import { SEA_LANES, laneMarkers } from "@/lib/lanes";
import { cometLoop, cometPlace, span as orbitSpan } from "@/lib/kepler";
import { helioPoint, DOSSIER, WORLDS, solarReading, type WorldId } from "@/lib/solar";
import { parseSolaQuery, solaSearch, type SolaCam, type SolaDepth } from "@/lib/sola-view";
import { playNuclearCue, playZoneCue, safetySoundOn, setSafetySoundOn, unlockSafetyAudio } from "@/lib/safety-audio";
import {
  BUNKER_INK,
  NUCLEAR_MODEL_LABEL,
  baselineNuclearPicture,
  bunkerById,
  bunkerKindLabel,
  cueForNuclear,
  nuclearById,
  nuclearColor,
  tierLabel,
  type Bunker,
  type NuclearPicture,
  type NuclearZone,
} from "@/lib/nuclear-risk";
import {
  alertExpired,
  alertFromZone,
  baselinePicture,
  causeLabel,
  dangerColor,
  formatUpdated,
  LEVEL_LABEL,
  nextLiveAlert,
  shouldShowAlert,
  zoneById,
  type SafetyAlert,
  type SafetyPicture,
  type SafetyZone,
} from "@/lib/safety-zones";
import type { SkyFeed } from "@/lib/sky";
import EyeMap, { formatFix, type MapMode } from "./eye-map";
import { LAYER_INK } from "./eye-icons";
import { LAYER_ICON, OrionIcon } from "./orion-icons";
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
  camera: "Cameras",
};

const ALL_LAYERS: SignalLayer[] = [...EYE_LAYERS, "lane", "camera"];

const MODES: { id: MapMode; label: string }[] = [
  { id: "map", label: "Map" },
  { id: "street", label: "Street" },
];

export default function Eye({
  planet = false,
  onPlanet,
  jump,
}: {
  planet?: boolean;
  onPlanet?: (next: boolean) => void;
  jump?: { box: string; lat: number; lon: number; label: string } | null;
}) {
  const [box, setBox] = useState(EYE_BOXES[0].id);
  const [picture, setPicture] = useState<EyePicture | null>(null);
  const [layers, setLayers] = useState<Set<SignalLayer>>(() => new Set(ALL_LAYERS));
  const [picked, setPicked] = useState<Marker | null>(null);
  const [fix, setFix] = useState<{ lat: number; lon: number } | null>(null);
  const [mode, setMode] = useState<MapMode>("map");
  const [sphere, setSphere] = useState(false);
  const [depth, setDepth] = useState<SolaDepth>("ground");
  const [world, setWorld] = useState<WorldId>("Earth");
  const [cam, setCam] = useState<SolaCam>("3d");
  const [when, setWhen] = useState(0);
  const [tick, setTick] = useState(() => Date.now());
  const [trails, setTrails] = useState(true);
  const [nameLabels, setNameLabels] = useState(true);
  const [moonOrbits, setMoonOrbits] = useState(true);
  const [orbitSpeed, setOrbitSpeed] = useState(1);
  const scope = depth === "ground" ? "ground" : "system";
  const [query, setQuery] = useState("");
  const [panels, setPanels] = useState(true);
  const [flightTrails, setFlightTrails] = useState(true);
  const [vectorsOn, setVectorsOn] = useState(true);
  const [gridOn, setGridOn] = useState(true);
  const [ringsOn, setRingsOn] = useState(false);
  const [mapStyle, setMapStyle] = useState<MapStyle>("tactical");
  const [cameraStamp, setCameraStamp] = useState(() => Date.now());
  const [band, setBand] = useState("all");
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [follow, setFollow] = useState(false);
  const [route, setRoute] = useState<FlightRoute | null>(null);
  const [trailTick, setTrailTick] = useState(0);
  const [safetyOn, setSafetyOn] = useState(true);
  const [safetyPicture, setSafetyPicture] = useState<SafetyPicture>(() => baselinePicture());
  const [pickedSafety, setPickedSafety] = useState<SafetyZone | null>(null);
  const [nuclearOn, setNuclearOn] = useState(true);
  const [bunkersOn, setBunkersOn] = useState(true);
  const [nuclearPicture, setNuclearPicture] = useState<NuclearPicture>(() => baselineNuclearPicture());
  const [pickedNuclear, setPickedNuclear] = useState<NuclearZone | null>(null);
  const [pickedBunker, setPickedBunker] = useState<Bunker | null>(null);
  const viewRef = useRef({ zoom: 5, west: -80, south: 20, east: 10, north: 65 });
  const [safetyAlert, setSafetyAlert] = useState<SafetyAlert | null>(null);
  const [soundOn, setSoundOn] = useState(true);
  const seenLive = useRef(new Set<string>());
  const livePrimed = useRef(false);
  const trailBook = useRef(new Map<string, TrackPoint[]>());
  const inspectRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (document.querySelector(".app.shell-android")) setPanels(false);
    setSoundOn(safetySoundOn());
    const unlock = () => unlockSafetyAudio();
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => window.removeEventListener("pointerdown", unlock);
  }, []);
  const [places, setPlaces] = useState<{ name: string; detail: string; lat: number; lon: number }[]>([]);
  const [seeking, setSeeking] = useState(false);
  const [aim, setAim] = useState<{ lat: number; lon: number; zoom?: number } | null>(null);
  const [cameraTick, setCameraTick] = useState(0);
  const [sheet, setSheet] = useState<"track" | "live" | "facts">("track");
  const [pane, setPane] = useState<"signals" | "inspector">("signals");
  const [sky, setSky] = useState<SkyFeed | null>(null);
  const [wait, setWait] = useState(0);
  const region = EYE_BOXES.find((item) => item.id === box) ?? EYE_BOXES[0];
  const [camera, setCamera] = useState({ lat: (region.lamin + region.lamax) / 2, lon: (region.lomin + region.lomax) / 2 });
  useEffect(() => {
    if (!jump) return;
    setBox(jump.box);
    setAim({ lat: jump.lat, lon: jump.lon, zoom: 6 });
    setCameraTick((value) => value + 1);
    setDepth("ground");
    setWorld("Earth");
  }, [jump]);
  const boxReady = useRef(false);
  useEffect(() => {
    const next = EYE_BOXES.find((item) => item.id === box) ?? EYE_BOXES[0];
    setCamera({ lat: (next.lamin + next.lamax) / 2, lon: (next.lomin + next.lomax) / 2 });
    if (boxReady.current) setCameraTick((value) => value + 1);
    boxReady.current = true;
  }, [box]);

  useEffect(() => {
    if (scope !== "ground") return;
    let cancelled = false;
    const pull = async () => {
      try {
        const response = await fetch("/api/safety", { cache: "no-store" });
        if (!response.ok) return;
        const next = (await response.json()) as SafetyPicture;
        if (cancelled || !Array.isArray(next.zones)) return;
        setSafetyPicture(next);
        setPickedSafety((current) => (current ? next.zones.find((zone) => zone.id === current.id) ?? current : current));
        if (!livePrimed.current) {
          for (const zone of next.zones) if (zone.live && zone.level === "danger") seenLive.current.add(zone.id);
          livePrimed.current = true;
        } else {
          const live = nextLiveAlert(seenLive.current, next.zones);
          for (const zone of next.zones) if (zone.live && zone.level === "danger") seenLive.current.add(zone.id);
          if (live) {
            setSafetyAlert(live);
            const zone = next.zones.find((item) => item.id === live.zoneId);
            if (zone) playZoneCue(zone);
          }
        }
      } catch {
        /* Baseline zones already render if the live picture is late. */
      }
    };
    void pull();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "hidden") return;
      void pull();
    }, 120_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [scope]);

  useEffect(() => {
    if (scope !== "ground") return;
    let cancelled = false;
    const pull = async (enrich = false) => {
      try {
        const view = viewRef.current;
        const query = enrich && view.zoom >= 6
          ? `?south=${view.south.toFixed(3)}&west=${view.west.toFixed(3)}&north=${view.north.toFixed(3)}&east=${view.east.toFixed(3)}`
          : "";
        const localOnly = window.localStorage.getItem("smooth-orion-local-only") === "on";
        const response = await fetch(`/api/nuclear${query}`, {
          cache: "no-store",
          headers: localOnly ? { "x-orion-local-only": "1" } : undefined,
        });
        if (!response.ok && response.status !== 429) return;
        const next = (await response.json()) as NuclearPicture;
        if (cancelled || !Array.isArray(next.zones) || !Array.isArray(next.bunkers)) return;
        setNuclearPicture(next);
        setPickedNuclear((current) => (current ? next.zones.find((zone) => zone.id === current.id) ?? current : current));
        setPickedBunker((current) => (current ? next.bunkers.find((item) => item.id === current.id) ?? current : current));
      } catch {
        /* Built-in nuclear zones and bunkers already render if enrichment is late. */
      }
    };
    void pull(false);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "hidden" || !bunkersOn) return;
      void pull(true);
    }, 90_000);
    const enrich = window.setTimeout(() => {
      if (bunkersOn) void pull(true);
    }, 1600);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.clearTimeout(enrich);
    };
  }, [scope, bunkersOn]);

  useEffect(() => {
    if (!safetyAlert) return;
    const timer = window.setTimeout(() => {
      setSafetyAlert((current) => (alertExpired(current) ? null : current));
    }, 8200);
    return () => window.clearTimeout(timer);
  }, [safetyAlert]);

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
    if (when !== 0) return;
    const timer = window.setInterval(() => setTick(Date.now()), 4000);
    return () => window.clearInterval(timer);
  }, [when]);

  const frame = picture?.box === box ? picture : null;
  const ships = useMemo(() => laneMarkers(), []);
  const cameras = useMemo(() => cameraMarkers(), []);
  const visible = useMemo(() => {
    const signals = (frame?.markers ?? []).filter((marker) => layers.has(marker.layer));
    const rows = [
      ...signals,
      ...(layers.has("lane") ? ships : []),
      ...(layers.has("camera") ? cameras : []),
    ];
    return rows.filter((marker) => {
      if (marker.layer !== "camera" && band !== "all" && "alt" in marker && marker.alt != null && altitudeBand(marker.alt) !== band) return false;
      if (!needleSafe(query, marker as Marker)) return false;
      return true;
    });
  }, [frame, layers, ships, cameras, band, query]);
  useEffect(() => {
    for (const marker of frame?.markers ?? []) {
      if (marker.layer !== "flight" && marker.layer !== "military") continue;
      appendTrail(trailBook.current, marker.id, { lat: marker.lat, lon: marker.lon });
    }
    setTrailTick((value) => value + 1);
  }, [frame]);
  useEffect(() => {
    if (!follow || !picked) return;
    setAim({ lat: picked.lat, lon: picked.lon });
    setCameraTick((value) => value + 1);
  }, [follow, picked]);
  useEffect(() => {
    if (!picked || (picked.layer !== "flight" && picked.layer !== "military")) {
      setRoute(null);
      return;
    }
    const call = picked.title;
    let gone = false;
    void fetch(`/api/flight-route?callsign=${encodeURIComponent(call)}`, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: FlightRoute | null) => {
        if (!gone) setRoute(body);
      })
      .catch(() => {
        if (!gone) setRoute({ callsign: call, found: false, label: "Route airports are not on file for this callsign.", airports: [] });
      });
    return () => {
      gone = true;
    };
  }, [picked]);
  const hotId = hoverId || picked?.id || null;
  const trailLines = useMemo(() => {
    if (!flightTrails) return [];
    return visible.flatMap((marker) => {
      if (marker.layer !== "flight" && marker.layer !== "military") return [];
      const points = trailBook.current.get(marker.id) ?? [];
      if (points.length < 2) return [];
      return [{ id: marker.id, points, hot: marker.id === hotId }];
    });
  }, [visible, flightTrails, hotId, trailTick]);
  const routeTracks = useMemo(() => {
    const tracks: RouteTrack[] = [];
    if (layers.has("lane")) {
      for (const lane of SEA_LANES) {
        const ship = ships.find((item) => item.id === lane.id);
        tracks.push({
          id: lane.id,
          layer: "lane",
          points: lane.points,
          heading: ship?.heading,
          knots: 18,
          speedMs: 9.26,
          eta: ship ? shipEtaLabel(lane.points, ship, 18) : undefined,
          hot: hotId === lane.id,
        });
      }
    }
    for (const marker of visible) {
      if ((marker.layer === "flight" || marker.layer === "military") && (flightTrails || vectorsOn)) {
        const trail = trailBook.current.get(marker.id) ?? [];
        const ahead = marker.heading != null ? headingPoint(marker.lat, marker.lon, marker.heading, marker.id === hotId ? 86 : 42) : null;
        const filed = marker.id === picked?.id && route?.found
          ? route.airports.map((airport) => ({ lat: airport.lat, lon: airport.lon }))
          : [];
        const points = filed.length > 1
          ? filed
          : [...trail, { lat: marker.lat, lon: marker.lon }, ...(ahead ? [ahead] : [])];
        if (points.length < 2) continue;
        const dest = filed.length > 1 ? filed[filed.length - 1] : ahead;
        tracks.push({
          id: `track-${marker.id}`,
          layer: marker.layer === "military" ? "military" : "flight",
          points,
          heading: marker.heading,
          speedMs: marker.speed,
          eta: flightEtaLabel({
            from: { lat: marker.lat, lon: marker.lon },
            to: dest,
            path: filed.length > 1 ? filed : undefined,
            speedMs: marker.speed,
          }),
          hot: marker.id === hotId,
        });
      }
      if (marker.layer === "launch") {
        tracks.push({
          id: `track-${marker.id}`,
          layer: "launch",
          points: launchTrajectory(marker.lat, marker.lon, marker.heading ?? 78),
          heading: marker.heading ?? 78,
          epoch: marker.epoch,
          eta: launchEtaLabel(marker.epoch),
          hot: marker.id === hotId,
        });
      }
      if (marker.layer === "satellite" && marker.orbit && marker.orbit.length > 1 && (!marker.detail.startsWith("starlink") || marker.id === hotId)) {
        tracks.push({
          id: `track-${marker.id}`,
          layer: "satellite",
          points: orbitPoints(marker.orbit),
          heading: marker.heading,
          periodMin: marker.period,
          epoch: marker.epoch,
          eta: satelliteEtaLabel(marker.period, marker.epoch, tick),
          hot: marker.id === hotId,
        });
      }
    }
    return tracks;
  }, [visible, layers, ships, flightTrails, vectorsOn, hotId, picked, route, trailTick, tick]);
  const pickedEta = picked
    ? routeTracks.find((track) => track.id === picked.id || track.id === `track-${picked.id}`)?.eta ?? null
    : null;
  const vectorLines = useMemo(() => {
    if (!vectorsOn) return [];
    const lines = visible.flatMap((marker) => {
      if ((marker.layer !== "flight" && marker.layer !== "military") || marker.heading == null) return [];
      return [{ id: `head-${marker.id}`, from: { lat: marker.lat, lon: marker.lon }, to: headingPoint(marker.lat, marker.lon, marker.heading), hot: marker.id === hotId }];
    });
    if (route?.found && route.airports.length >= 2) {
      lines.push({
        id: "route",
        from: { lat: route.airports[0].lat, lon: route.airports[0].lon },
        to: { lat: route.airports[route.airports.length - 1].lat, lon: route.airports[route.airports.length - 1].lon },
        hot: true,
      });
    }
    return lines;
  }, [visible, vectorsOn, hotId, route]);
  const highlights = visible.filter((marker) => marker.layer !== "flight" && marker.layer !== "satellite" && marker.layer !== "lane").slice(0, 8);
  useEffect(() => {
    if (!picked || picked.layer !== "camera") return;
    const timer = window.setInterval(() => setCameraStamp(Date.now()), 20000);
    return () => window.clearInterval(timer);
  }, [picked]);
  useEffect(() => {
    if (scope !== "ground") return;
    const q = query.trim();
    if (q.length < 2) {
      setPlaces([]);
      setSeeking(false);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setSeeking(true);
      fetch(`/api/place?q=${encodeURIComponent(q)}`, { signal: controller.signal })
        .then((response) => (response.ok ? response.json() : { places: [] }))
        .then((data: { places?: { name: string; detail: string; lat: number; lon: number }[] }) => {
          if (!controller.signal.aborted) setPlaces(data.places ?? []);
        })
        .catch(() => {
          if (!controller.signal.aborted) setPlaces([]);
        })
        .finally(() => {
          if (!controller.signal.aborted) setSeeking(false);
        });
    }, 280);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query, scope]);

  const needle = fold(query.trim());
  const matched = visible.filter((marker) => !needle || fold(`${marker.title} ${marker.detail} ${LAYER_LABEL[marker.layer]}`).includes(needle));
  const listed = [...matched.filter((marker) => marker.layer === "camera"), ...matched.filter((marker) => marker.layer !== "camera")].slice(0, 10);
  const worldList = WORLDS.filter((item) => !needle || item.label.toLowerCase().includes(needle));
  const focus = picked ?? (fix ? { id: "fix", layer: "event" as const, title: "Map fix", detail: "A point on the earth", lat: fix.lat, lon: fix.lon } : null);
  const focusText = focus ? formatFix(focus.lat, focus.lon) : null;
  const skyDate = useMemo(() => new Date(tick + when * 86_400_000), [tick, when]);
  const reading = useMemo(() => solarReading(world, skyDate), [world, skyDate]);
  const cometMarks = useMemo(() => {
    return (sky?.comets ?? []).flatMap((orbit) => {
      const place = cometPlace(orbit, skyDate);
      if (!place) return [];
      const earth = helioPoint("Earth", skyDate);
      const earthAu = Math.hypot(place.x - earth.x, place.y - earth.y, place.z - earth.z);
      return [{
        name: orbit.name,
        x: place.x,
        y: place.y,
        sunAu: orbitSpan(place),
        earthAu,
        orbit: cometLoop(orbit).map((point) => ({ x: point.x, y: point.y })),
      }];
    });
  }, [sky, skyDate]);
  useEffect(() => {
    if (scope !== "system") return;
    let cancelled = false;
    const pull = () => {
      void fetch("/api/sky", { cache: "no-store" })
        .then((response) => (response.ok ? response.json() : null))
        .then((body: SkyFeed | null) => {
          if (!cancelled && body) setSky(body);
        })
        .catch(() => undefined);
    };
    pull();
    const timer = window.setInterval(pull, 10 * 60 * 1000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [scope]);
  const span = Math.max(30, Math.round(reading.periodDays || 365));

  function toggle(layer: SignalLayer) {
    setLayers((current) => {
      const next = new Set(current);
      if (next.has(layer)) next.delete(layer);
      else next.add(layer);
      return next;
    });
  }

  const selectSafety = (id: string) => {
    const zone = zoneById(safetyPicture.zones, id);
    if (!zone) return;
    unlockSafetyAudio();
    playZoneCue(zone);
    setPickedSafety(zone);
    setPickedNuclear(null);
    setPickedBunker(null);
    setPicked(null);
    setFix(null);
    setAim({ lat: zone.lat, lon: zone.lon, zoom: zone.live ? 5 : 4 });
    setCameraTick((value) => value + 1);
    setSheet("track");
    setPane("inspector");
    setPanels(true);
    if (shouldShowAlert(zone)) setSafetyAlert(alertFromZone(zone));
  };

  const selectNuclear = (id: string) => {
    const zone = nuclearById(nuclearPicture.zones, id);
    if (!zone) return;
    unlockSafetyAudio();
    playNuclearCue(cueForNuclear(zone.tier));
    setPickedNuclear(zone);
    setPickedBunker(null);
    setPickedSafety(null);
    setPicked(null);
    setFix(null);
    setAim({ lat: zone.lat, lon: zone.lon, zoom: 4 });
    setCameraTick((value) => value + 1);
    setSheet("track");
    setPane("inspector");
    setPanels(true);
  };

  const selectBunker = (id: string) => {
    const bunker = bunkerById(nuclearPicture.bunkers, id);
    if (!bunker) return;
    unlockSafetyAudio();
    playNuclearCue("bunker");
    setPickedBunker(bunker);
    setPickedNuclear(null);
    setPickedSafety(null);
    setPicked(null);
    setFix(null);
    setAim({ lat: bunker.lat, lon: bunker.lon, zoom: 8 });
    setCameraTick((value) => value + 1);
    setSheet("track");
    setPane("inspector");
    setPanels(true);
  };

  const selectMarker = (marker: Marker) => {
    setPickedSafety(null);
    setPickedNuclear(null);
    setPickedBunker(null);
    setPicked(marker);
    setFix(null);
    setAim({ lat: marker.lat, lon: marker.lon, zoom: focusZoom(marker.layer) });
    setCameraTick((value) => value + 1);
    setSheet("track");
    setPane("inspector");
    setPanels(true);
  };
  useEffect(() => {
    if (inspectRef.current) inspectRef.current.scrollTop = 0;
  }, [picked?.id, pickedSafety?.id, pickedNuclear?.id, pickedBunker?.id, pane, sheet]);

  useEffect(() => {
    const parsed = parseSolaQuery(window.location.search);
    setDepth(parsed.depth);
    setWorld(parsed.body);
    setCam(parsed.cam);
    const onPop = () => {
      const next = parseSolaQuery(window.location.search);
      setDepth(next.depth);
      setWorld(next.body);
      setCam(next.cam);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("view") !== "eye") return;
    const next = solaSearch({ depth, body: world, cam }, window.location.search);
    const href = `/?${next}`;
    if (`${window.location.pathname}${window.location.search}` !== href) window.history.replaceState({}, "", href);
  }, [depth, world, cam]);

  const openSystem = () => {
    setDepth("system");
    setWorld("Sun");
    setWhen(0);
  };

  const focusBody = (id: WorldId) => {
    if (id === "Sun") {
      openSystem();
      return;
    }
    setDepth("obj");
    setWorld(id);
    setWhen(0);
    setSheet("track");
  };

  const goBack = () => {
    if (depth === "ground") {
      setDepth("obj");
      setWorld("Earth");
      return;
    }
    if (depth === "obj") {
      openSystem();
      return;
    }
  };

  const openPlace = (spot: { name: string; detail: string; lat: number; lon: number }) => {
    const marker: Marker = { id: `place:${spot.lat.toFixed(4)}:${spot.lon.toFixed(4)}`, layer: "event", title: spot.name, detail: spot.detail, lat: spot.lat, lon: spot.lon };
    setDepth("ground");
    setWorld("Earth");
    setPicked(marker);
    setFix(null);
    setAim({ lat: spot.lat, lon: spot.lon, zoom: 12 });
    setCameraTick((value) => value + 1);
    setSheet("track");
    setPane("inspector");
    setPanels(true);
    setQuery("");
  };

  return (
    <section className="talk eye tracker-screen">
      <div className={`eye-stage tracker${panels && scope === "ground" ? "" : " bare"}`} data-sola-depth={depth}>
        {scope === "system" ? (
          <SolarMap
            depth={depth}
            world={world}
            date={skyDate}
            cam={cam}
            trails={trails}
            labels={nameLabels}
            moonOrbits={moonOrbits}
            orbitSpeed={orbitSpeed}
            satellites={frame?.counts.satellite ?? 0}
            comets={cometMarks}
            onCam={setCam}
            onTrails={setTrails}
            onLabels={setNameLabels}
            onMoonOrbits={setMoonOrbits}
            onOrbitSpeed={setOrbitSpeed}
            onSelect={focusBody}
            onBack={goBack}
            onDepth={(next) => {
              if (next === "system") openSystem();
              else if (next === "ground") {
                setDepth("ground");
                setWorld("Earth");
                setMode("map");
              } else focusBody(world === "Sun" ? "Earth" : world);
            }}
            onDropGround={() => {
              setDepth("ground");
              setWorld("Earth");
              setMode("map");
            }}
          />
        ) : null}
        <div className="eye-map-keep" hidden={scope !== "ground"}>
        <EyeMap
          mode={mode}
          center={aim ?? camera}
          cameraTick={cameraTick}
          follow={follow}
          fullView={planet}
          onFollowRelease={() => setFollow(false)}
          onFullView={(next) => onPlanet?.(next)}
          markers={picked && !visible.some((marker) => marker.id === picked.id) ? [picked, ...visible] : visible}
          routes={[
            ...(layers.has("lane") ? SEA_LANES : []),
            ...(route?.found ? [{ id: "flight-route", points: route.airports.map((airport) => ({ lat: airport.lat, lon: airport.lon })) }] : []),
          ]}
          trails={trailLines}
          vectors={vectorLines}
          tracks={routeTracks}
          showGrid={gridOn}
          showRings={ringsOn}
          mapStyle={mapStyle}
          wide={sphere || planet}
          selectedId={picked?.id ?? null}
          loadingSignals={!frame}
          camerasOn={layers.has("camera")}
          flightsOn={layers.has("flight")}
          onHover={(marker) => setHoverId(marker?.id ?? null)}
          onMapStyle={setMapStyle}
          onToggleCameras={() => toggle("camera")}
          onToggleFlights={() => toggle("flight")}
          onMode={(next, nextSphere) => {
            setMode(next);
            setSphere(Boolean(nextSphere));
          }}
          onSelect={selectMarker}
          safetyOn={safetyOn}
          safetyZones={safetyPicture.zones}
          selectedSafetyId={pickedSafety?.id ?? null}
          soundOn={soundOn}
          safetyAlert={safetyAlert}
          onToggleSafety={() => setSafetyOn((value) => !value)}
          onToggleSound={() => {
            unlockSafetyAudio();
            setSoundOn((value) => setSafetySoundOn(!value));
          }}
          onSelectZone={selectSafety}
          onDismissAlert={() => setSafetyAlert(null)}
          nuclearOn={nuclearOn}
          nuclearZones={nuclearPicture.zones}
          bunkersOn={bunkersOn}
          bunkers={nuclearPicture.bunkers}
          selectedNuclearId={pickedNuclear?.id ?? null}
          selectedBunkerId={pickedBunker?.id ?? null}
          onToggleNuclear={() => setNuclearOn((value) => !value)}
          onToggleBunkers={() => setBunkersOn((value) => !value)}
          onSelectNuclear={selectNuclear}
          onSelectBunker={selectBunker}
          onView={(next) => {
            viewRef.current = next;
          }}
          onFix={(lat, lon) => {
            setFix({ lat, lon });
            setPicked(null);
            setPickedSafety(null);
            setPickedNuclear(null);
            setPickedBunker(null);
            setSheet("track");
            setPane("inspector");
            setPanels(true);
          }}
          solaCam={cam}
          onSolaCam={setCam}
          onSolaBack={goBack}
          onSolaDepth={(next) => {
            if (next === "system") openSystem();
            else if (next === "obj") focusBody("Earth");
            else {
              setDepth("ground");
              setWorld("Earth");
            }
          }}
        />
        </div>
        {panels && scope === "ground" ? (
        <div className="tracker-side">
          <header className="tracker-side-head">
            <div>
              <p className="eyebrow">{scope === "ground" ? "Ground" : "System"}</p>
              <h1>Sola Skimer</h1>
            </div>
            <button
              type="button"
              className="tracker-toggle"
              title="Hide the list"
              aria-label="Hide the list"
              aria-pressed={true}
              onClick={() => setPanels(false)}
            >
              <PanelLeftClose size={18} strokeWidth={1.75} />
            </button>
          </header>
          <div className="tracker-top">
            <div className="segment" role="group" aria-label="View">
              <button type="button" data-active={depth !== "ground"} onClick={openSystem}>
                <OrionIcon name="sola" size={15} />
                System
              </button>
              <button type="button" data-active={scope === "ground"} onClick={() => { setDepth("ground"); setWorld("Earth"); }}>
                <OrionIcon name="globe" size={15} />
                Ground
              </button>
            </div>
            <label className="tracker-search">
              <input
                value={query}
                placeholder={scope === "ground" ? "Search signal or place" : "Search a world"}
                aria-label={scope === "ground" ? "Search signal or place" : "Search a world"}
                onChange={(event) => {
                  const next = event.target.value;
                  setQuery(next);
                  if (next.trim().length >= 2) setPanels(true);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && places[0]) {
                    event.preventDefault();
                    openPlace(places[0]);
                  }
                }}
              />
            </label>
            <div className="tracker-summary">
              <button type="button" className="ghost tracker-leave" title={planet ? "Leave full view" : "Full view"} data-active={planet} onClick={() => onPlanet?.(!planet)}>
                {planet ? "Leave view" : "Full view"}
              </button>
              <p className="map-status" role="status">
                {seeking ? "Looking up that place" : scope === "ground" ? `${visible.length} signals · ${visible.filter((marker) => marker.layer === "flight" || marker.layer === "military").length} aircraft · ${visible.filter((marker) => marker.layer === "camera").length} cameras` : reading.label}
              </p>
            </div>
            {scope === "ground" ? (
              <div className="tracker-filters" role="group" aria-label="Signal layers">
                {ALL_LAYERS.map((layer) => (
                  <button
                    key={layer}
                    type="button"
                    className="ghost layer-chip"
                    data-layer={layer}
                    data-active={layers.has(layer)}
                    style={{ ["--chip" as string]: LAYER_INK[layer] }}
                    onClick={() => toggle(layer)}
                  >
                    <OrionIcon name={LAYER_ICON[layer] ?? "event"} size={12} />
                    {LAYER_LABEL[layer]}
                  </button>
                ))}
                <button
                  type="button"
                  className="ghost layer-chip"
                  data-layer="safety"
                  data-active={safetyOn}
                  style={{ ["--chip" as string]: LAYER_INK.safety }}
                  onClick={() => setSafetyOn((value) => !value)}
                >
                  <OrionIcon name="safety" size={12} />
                  Safety Zones
                </button>
                <button
                  type="button"
                  className="ghost layer-chip"
                  data-layer="nuclear"
                  data-active={nuclearOn}
                  style={{ ["--chip" as string]: LAYER_INK.nuclear }}
                  onClick={() => setNuclearOn((value) => !value)}
                >
                  <OrionIcon name="nuclear" size={12} />
                  Nuclear Risk
                </button>
                <button
                  type="button"
                  className="ghost layer-chip"
                  data-layer="bunker"
                  data-active={bunkersOn}
                  style={{ ["--chip" as string]: LAYER_INK.bunker }}
                  onClick={() => setBunkersOn((value) => !value)}
                >
                  <OrionIcon name="bunker" size={12} />
                  Bunkers
                </button>
              </div>
            ) : null}
          </div>
          <div className="tracker-drawer">
          <div className="segment tracker-panes" role="tablist" aria-label="Sidebar">
            <button type="button" role="tab" data-active={pane === "signals"} aria-selected={pane === "signals"} onClick={() => setPane("signals")}>Signals</button>
            <button type="button" role="tab" data-active={pane === "inspector"} aria-selected={pane === "inspector"} onClick={() => setPane("inspector")}>Inspector</button>
          </div>
          {pane === "signals" ? (
          <div className="tracker-list">
            <p className="tracker-kicker">{scope === "ground" ? "Signals near you" : "Worlds"}</p>
            {scope === "ground" ? (
              <>
              {places.map((spot) => (
                <button key={`${spot.lat}-${spot.lon}-${spot.name}`} type="button" className="track-card" onClick={() => openPlace(spot)}>
                  <small>Place</small>
                  <strong>{spot.name}</strong>
                  <em>{spot.detail}</em>
                </button>
              ))}
              {seeking && places.length === 0 ? <p className="note">Looking up that place.</p> : null}
              {safetyOn ? safetyPicture.zones.filter((zone) => zone.level !== "safe").slice(0, 6).map((zone) => (
                <button
                  key={zone.id}
                  type="button"
                  className="track-card"
                  data-layer="safety"
                  data-level={zone.level}
                  data-active={pickedSafety?.id === zone.id}
                  style={{ ["--chip" as string]: dangerColor(zone.level) }}
                  onClick={() => selectSafety(zone.id)}
                >
                  <small className="cat-pill">{LEVEL_LABEL[zone.level]}</small>
                  <strong>{zone.name}</strong>
                  <span className="track-route" aria-hidden="true"><i style={{ background: dangerColor(zone.level) }} /><b /></span>
                  <em>{causeLabel(zone.cause)}</em>
                </button>
              )) : null}
              {nuclearOn ? nuclearPicture.zones.filter((zone) => zone.tier !== "refuge").slice(0, 5).map((zone) => (
                <button
                  key={zone.id}
                  type="button"
                  className="track-card"
                  data-layer="nuclear"
                  data-level={zone.tier}
                  data-active={pickedNuclear?.id === zone.id}
                  style={{ ["--chip" as string]: nuclearColor(zone.tier) }}
                  onClick={() => selectNuclear(zone.id)}
                >
                  <small className="cat-pill">{tierLabel(zone.tier)}</small>
                  <strong>{zone.name}</strong>
                  <span className="track-route" aria-hidden="true"><i style={{ background: nuclearColor(zone.tier) }} /><b /></span>
                  <em>{NUCLEAR_MODEL_LABEL}</em>
                </button>
              )) : null}
              {bunkersOn ? nuclearPicture.bunkers.slice(0, 4).map((bunker) => (
                <button
                  key={bunker.id}
                  type="button"
                  className="track-card"
                  data-layer="bunker"
                  data-active={pickedBunker?.id === bunker.id}
                  style={{ ["--chip" as string]: BUNKER_INK }}
                  onClick={() => selectBunker(bunker.id)}
                >
                  <small className="cat-pill">{bunkerKindLabel(bunker.kind)}</small>
                  <strong>{bunker.name}</strong>
                  <span className="track-route" aria-hidden="true"><i style={{ background: BUNKER_INK }} /><b /></span>
                  <em>{bunker.region}</em>
                </button>
              )) : null}
              {listed.length ? listed.map((marker) => (
                <button
                  key={marker.id}
                  type="button"
                  className="track-card"
                  data-layer={marker.layer}
                  data-active={picked?.id === marker.id}
                  style={{ ["--chip" as string]: LAYER_INK[marker.layer] }}
                  onClick={() => selectMarker(marker)}
                >
                  <small className="cat-pill">{LAYER_LABEL[marker.layer]}</small>
                  <strong>{marker.title}</strong>
                  <span className="track-route" aria-hidden="true"><i /><b /></span>
                  <em>{marker.detail}</em>
                </button>
              )) : places.length || seeking ? null : <p className="note">No signals match that search.</p>}
              </>
            ) : worldList.map((item) => (
              <button
                key={item.id}
                type="button"
                className="track-card"
                data-active={world === item.id}
                onClick={() => { focusBody(item.id); setPane("inspector"); }}
              >
                <small>{item.kind}</small>
                <strong>{item.label}</strong>
                <span className="track-route" aria-hidden="true"><i style={{ background: item.color }} /><b /></span>
              </button>
            ))}
          </div>
          ) : (
          <aside
            ref={inspectRef}
            className="tracker-sheet"
            data-layer={pickedBunker ? "bunker" : pickedNuclear ? "nuclear" : pickedSafety ? "safety" : picked?.layer ?? ""}
            data-level={pickedNuclear?.tier ?? pickedSafety?.level ?? ""}
            style={{
              ["--chip" as string]: pickedBunker
                ? BUNKER_INK
                : pickedNuclear
                  ? nuclearColor(pickedNuclear.tier)
                  : pickedSafety
                    ? dangerColor(pickedSafety.level)
                    : picked
                      ? LAYER_INK[picked.layer]
                      : "var(--accent)",
            }}
          >
            <div className="tracker-inspect-bar">
              <button type="button" className="ghost" onClick={() => setPane("signals")}>Back to signals</button>
              <div className="segment" role="group" aria-label="Detail">
                <button type="button" data-active={sheet === "track"} onClick={() => setSheet("track")}>Track</button>
                <button type="button" data-active={sheet === "live"} onClick={() => setSheet("live")}>Live</button>
                <button type="button" data-active={sheet === "facts"} onClick={() => setSheet("facts")}>Facts</button>
              </div>
            </div>
            {sheet === "track" ? (
              depth !== "ground" ? (
                <>
                  <p className="eyebrow">{reading.kind}</p>
                  <h2>{reading.label}</h2>
                  <div className="track-pair">
                    <div>
                      <small>From the Sun</small>
                      <strong>{reading.id === "Sun" ? "Center" : `${reading.sunAu.toFixed(2)} AU`}</strong>
                    </div>
                    <div>
                      <small>Speed</small>
                      <strong>{reading.id === "Sun" ? "Held" : `${reading.speed.toFixed(1)} km/s`}</strong>
                    </div>
                  </div>
                  <dl className="fix">
                    <div><dt>Radius</dt><dd>{DOSSIER[world].radiusKm.toLocaleString()} km</dd></div>
                    <div><dt>From Earth</dt><dd>{reading.id === "Earth" ? "Here" : `${reading.earthAu.toFixed(3)} AU`}</dd></div>
                    <div><dt>Light time</dt><dd>{reading.id === "Earth" ? "0" : `${reading.lightMinutes.toFixed(1)} min`}</dd></div>
                    <div><dt>Orbit</dt><dd>{reading.periodDays ? `${reading.periodDays.toFixed(1)} d` : "Reference"}</dd></div>
                  </dl>
                  <SkyWatch sky={sky} comets={cometMarks} satellites={frame?.counts.satellite ?? 0} />
                </>
              ) : pickedBunker ? (
                <>
                  <p className="eyebrow">Public bunker</p>
                  <p className="inspect-icon" style={{ color: BUNKER_INK }}><OrionIcon name="bunker" size={28} /></p>
                  <h2>{pickedBunker.name}</h2>
                  <p className="safety-badge" data-level="refuge">{bunkerKindLabel(pickedBunker.kind)}</p>
                  <dl className="fix">
                    <div><dt>Bunker type</dt><dd>{bunkerKindLabel(pickedBunker.kind)}</dd></div>
                    <div><dt>Region</dt><dd>{pickedBunker.region}</dd></div>
                    <div><dt>Estimated capacity / notes</dt><dd>{pickedBunker.capacity}</dd></div>
                    <div><dt>Public source</dt><dd>{pickedBunker.source}</dd></div>
                  </dl>
                  <p>{pickedBunker.notes}</p>
                  <p className="note">Public civil-defense and OpenStreetMap shelter data. This is not a live occupancy or access list.</p>
                </>
              ) : pickedNuclear ? (
                <>
                  <p className="eyebrow">{NUCLEAR_MODEL_LABEL}</p>
                  <p className="inspect-icon" style={{ color: nuclearColor(pickedNuclear.tier) }}><OrionIcon name="nuclear" size={28} /></p>
                  <h2>{pickedNuclear.name}</h2>
                  <p className="safety-badge" data-level={pickedNuclear.tier === "strategic" ? "danger" : pickedNuclear.tier === "fallout" ? "caution" : "safe"}>{tierLabel(pickedNuclear.tier)}</p>
                  <dl className="fix">
                    <div><dt>Risk tier</dt><dd>{tierLabel(pickedNuclear.tier)}</dd></div>
                    <div><dt>Region</dt><dd>{pickedNuclear.region}</dd></div>
                    <div><dt>Cause / rationale</dt><dd>{pickedNuclear.rationale}</dd></div>
                    <div><dt>Public source</dt><dd>{pickedNuclear.source}</dd></div>
                  </dl>
                  <p>{pickedNuclear.summary}</p>
                  <p className="note">{NUCLEAR_MODEL_LABEL}. This overlay does not claim real-time live missile tracking and is not official government advice.</p>
                </>
              ) : pickedSafety ? (
                <>
                  <p className="eyebrow">Safety zone</p>
                  <h2>{pickedSafety.name}</h2>
                  <p className="safety-badge" data-level={pickedSafety.level}>{LEVEL_LABEL[pickedSafety.level]}</p>
                  <dl className="fix">
                    <div><dt>Cause of danger</dt><dd>{causeLabel(pickedSafety.cause)}</dd></div>
                    <div><dt>Last updated</dt><dd>{formatUpdated(pickedSafety.updatedAt)}</dd></div>
                    <div><dt>Public source</dt><dd>{pickedSafety.source}</dd></div>
                    <div><dt>Danger level</dt><dd>{pickedSafety.level}</dd></div>
                  </dl>
                  <p>{pickedSafety.summary}</p>
                  <p className="note">Zones combine live public feeds with a built-in regional baseline. They are not official government travel advice.</p>
                </>
              ) : focus && focusText ? (
                <>
                  <p className="eyebrow">{picked ? LAYER_LABEL[picked.layer] : "Fix"}</p>
                  {picked ? <p className="cat-pill" data-layer={picked.layer}>{LAYER_LABEL[picked.layer]}</p> : null}
                  <h2>{focus.title}</h2>
                  <p>{focus.detail}</p>
                  {pickedEta ? <p className="route-eta-inline">{pickedEta}</p> : null}
                  {picked && picked.layer === "camera" && picked.still ? (
                    <div className="camera-hud">
                      <img src={cameraStillUrl(picked.still, cameraStamp)} alt={picked.title} />
                      <p className="note">{picked.credit || "Public camera"} · still image refreshes through the day</p>
                    </div>
                  ) : null}
                  {picked && (picked.layer === "flight" || picked.layer === "military") ? (
                    <div className="flight-hud">
                      <strong>Flight inspector</strong>
                      <dl>
                        <div><dt>Route</dt><dd>{route?.found ? route.label : "Route airports are not broadcast"}</dd></div>
                        <div><dt>Altitude</dt><dd>{picked.alt != null ? `${picked.alt.toLocaleString()} m` : "—"}</dd></div>
                        <div><dt>Ground speed</dt><dd>{picked.speed != null ? `${picked.speed} m/s` : "—"}</dd></div>
                        <div><dt>ETA</dt><dd>{pickedEta || "—"}</dd></div>
                        <div><dt>Heading</dt><dd>{picked.heading != null ? `${picked.heading}°` : "—"}</dd></div>
                        <div><dt>Vertical rate</dt><dd>{picked.vertical != null ? `${picked.vertical} m/s` : "—"}</dd></div>
                        <div><dt>Country</dt><dd>{picked.country || "Not broadcast"}</dd></div>
                      </dl>
                      <p className="note">{route?.found ? "Airport route is from the public callsign standing data." : "This live feed gives position, heading, and track. Filed origin and destination airports are shown only when the public route lookup has them."}</p>
                      <button type="button" className="tracker-go" data-active={follow} onClick={() => setFollow((value) => !value)}>{follow ? "Following" : "Follow aircraft"}</button>
                      <button type="button" className="tracker-go secondary-go" onClick={() => {
                        if (!picked) return;
                        setAim({ lat: picked.lat, lon: picked.lon, zoom: focusZoom(picked.layer) });
                        setCameraTick((value) => value + 1);
                      }}>Focus on map</button>
                    </div>
                  ) : null}
                  <div className="track-pair">
                    <div>
                      <small>Latitude</small>
                      <strong>{focus.lat.toFixed(2)}</strong>
                      <em>{focusText.decimal.split(",")[0]}</em>
                    </div>
                    <div>
                      <small>Longitude</small>
                      <strong>{focus.lon.toFixed(2)}</strong>
                      <em>{focusText.decimal.split(",")[1]}</em>
                    </div>
                  </div>
                </>
              ) : scope === "ground" ? null : (
                <>
                  <p className="eyebrow">{frame?.label ?? "Sola Skimer"}</p>
                  <h2>{reading.label}</h2>
                  <p>{visible.length} signals on this map{wait ? ` · ${wait} ms` : ""}.</p>
                </>
              )
            ) : null}
            {sheet === "live" ? (
              <>
                {scope === "ground" ? (
                  <>
                    <div className="tracker-pills">
                      {EYE_BOXES.map((item) => (
                        <button key={item.id} type="button" className="ghost" data-active={box === item.id} onClick={() => { setBox(item.id); setPicked(null); setFix(null); setAim(null); setFollow(false); setPane("signals"); }}>{item.label}</button>
                      ))}
                    </div>
                    <div className="tracker-pills">
                      {MODES.map((item) => (
                        <button key={item.id} type="button" className="ghost" data-active={mode === item.id} onClick={() => setMode(item.id)}>{item.label}</button>
                      ))}
                    </div>
                    <div className="tracker-pills">
                      {ALL_LAYERS.map((layer) => (
                        <button
                          key={layer}
                          type="button"
                          className="ghost layer-chip"
                          data-layer={layer}
                          data-active={layers.has(layer)}
                          style={{ ["--chip" as string]: LAYER_INK[layer] }}
                          onClick={() => toggle(layer)}
                        >
                          <OrionIcon name={LAYER_ICON[layer] ?? "event"} size={12} />
                          {LAYER_LABEL[layer]}
                        </button>
                      ))}
                    </div>
                    <div className="tracker-pills" role="group" aria-label="Map overlays">
                      <button type="button" className="ghost" data-active={flightTrails} onClick={() => setFlightTrails((value) => !value)}>Flight trails</button>
                      <button type="button" className="ghost" data-active={vectorsOn} onClick={() => setVectorsOn((value) => !value)}>Heading vectors</button>
                      <button type="button" className="ghost" data-active={gridOn} onClick={() => setGridOn((value) => !value)}>Grid</button>
                      <button type="button" className="ghost" data-active={ringsOn} onClick={() => setRingsOn((value) => !value)}>Range rings</button>
                    </div>
                    <div className="tracker-pills" role="group" aria-label="Map style">
                      {MAP_STYLES.map((item) => (
                        <button key={item.id} type="button" className="ghost" data-active={mapStyle === item.id} onClick={() => setMapStyle(item.id)}>{item.label}</button>
                      ))}
                    </div>
                    <div className="tracker-pills" role="group" aria-label="Altitude band">
                      {([
                        ["all", "All altitudes"],
                        ["low", "Below 3 km"],
                        ["mid", "3 to 9 km"],
                        ["high", "Above 9 km"],
                      ] as const).map(([id, label]) => (
                        <button key={id} type="button" className="ghost" data-active={band === id} onClick={() => setBand(id)}>{label}</button>
                      ))}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="tracker-pills worlds" role="group" aria-label="Worlds">
                      {WORLDS.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          style={{ "--swatch": item.color } as React.CSSProperties}
                          data-active={world === item.id}
                          title={item.label}
                          aria-label={item.label}
                          onClick={() => { focusBody(item.id); }}
                        >
                          <PlanetIcon id={item.id} />
                        </button>
                      ))}
                    </div>
                    {world === "Sun" ? (
                      <div className="tracker-pills">
                        <button type="button" className="ghost" data-active={trails} onClick={() => setTrails((value) => !value)}>Orbit rings</button>
                        <button type="button" className="ghost" data-active={nameLabels} onClick={() => setNameLabels((value) => !value)}>Labels</button>
                      </div>
                    ) : world === "Earth" ? (
                      <div className="tracker-pills">
                        <button type="button" className="ghost" onClick={() => { setDepth("ground"); setMode("map"); }}>Map</button>
                        <button type="button" className="ghost" onClick={() => { setDepth("ground"); setMode("street"); }}>Street level</button>
                      </div>
                    ) : null}
                    <label className="when">
                      <span>{when === 0 ? "Live" : `${when > 0 ? "+" : ""}${when} days`}</span>
                      <input type="range" min={-span} max={span} value={Math.max(-span, Math.min(span, when))} onChange={(event) => setWhen(Number(event.target.value))} />
                    </label>
                    <button type="button" className="tracker-go" data-active={when === 0} onClick={() => { setWhen(0); setTick(Date.now()); }}>Return to now</button>
                  </>
                )}
              </>
            ) : null}
            {sheet === "facts" ? (
              depth !== "ground" ? (
                <>
                  <dl className="fix">
                    <div><dt>Atmosphere</dt><dd>{DOSSIER[world].atmosphere}</dd></div>
                    <div><dt>Moons</dt><dd>{DOSSIER[world].moons}</dd></div>
                    <div><dt>Surface</dt><dd>{DOSSIER[world].surface}</dd></div>
                    <div><dt>Ecliptic longitude</dt><dd>{reading.id === "Sun" ? "Held at the center" : `${reading.longitude.toFixed(2)}°`}</dd></div>
                  </dl>
                  <p className="note">{reading.at.toUTCString()}. Planet positions are from Astronomy Engine.</p>
                  <SkyWatch sky={sky} comets={cometMarks} satellites={frame?.counts.satellite ?? 0} />
                </>
              ) : (
                <>
                  {frame?.notes.map((note) => <p key={note} className="note">{note}</p>)}
                  <ul>
                    {highlights.map((marker) => (
                      <li key={marker.id}>
                        <button type="button" onClick={() => selectMarker(marker)}>
                          <strong>{marker.title}</strong>
                          <span>{formatFix(marker.lat, marker.lon).decimal}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  <button type="button" className="tracker-go" onClick={() => window.dispatchEvent(new CustomEvent("orion-open", { detail: "stations" }))}>Open Live Streams</button>
                  <p className="note">Public camera feeds are plotted on the map. Click a camera pin to open the still.</p>
                </>
              )
            ) : null}
            {!focus && !pickedSafety && !pickedNuclear && !pickedBunker && sheet === "track" && scope === "ground" ? <p className="note">Select a signal, safety zone, nuclear-risk region, bunker, or map pin to inspect it.</p> : null}
          </aside>
          )}
          </div>
        </div>
        ) : scope === "ground" ? (
        <button
          type="button"
          className="tracker-toggle map-toggle"
          title="Show the list"
          aria-label="Show the list"
          aria-pressed={false}
          onClick={() => setPanels(true)}
        >
          <PanelLeft size={18} strokeWidth={1.75} />
        </button>
        ) : null}
      </div>
    </section>
  );
}

function fold(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function needleSafe(query: string, marker: Marker) {
  const needle = fold(query.trim());
  if (!needle) return true;
  return fold(`${marker.title} ${marker.detail} ${marker.country || ""} ${marker.layer}`).includes(needle);
}

function SkyWatch({
  sky,
  comets,
  satellites,
}: {
  sky: SkyFeed | null;
  comets: { name: string; sunAu: number; earthAu: number }[];
  satellites: number;
}) {
  const near = comets.filter((comet) => comet.earthAu < 1.5);
  return (
    <div className="sky-watch">
      <h2>Alerts</h2>
      <section>
        <h3>Comets</h3>
        {sky?.approaches.length ? sky.approaches.map((pass) => (
          <p key={`${pass.name}-${pass.when}`} className="note">{pass.name} passes {pass.distAu.toFixed(3)} AU from Earth on {pass.when}. JPL close-approach data.</p>
        )) : null}
        {near.map((comet) => (
          <p key={comet.name} className="note">{comet.name} is {comet.earthAu.toFixed(2)} AU from Earth and {comet.sunAu.toFixed(2)} AU from the Sun.</p>
        ))}
        {comets.length ? (
          <ul>
            {comets.map((comet) => (
              <li key={comet.name}><strong>{comet.name}</strong><span>{comet.sunAu.toFixed(2)} AU from the Sun</span></li>
            ))}
          </ul>
        ) : <p className="note">Comet positions have not arrived.</p>}
      </section>
      <section>
        <h3>Telescopes</h3>
        {sky?.telescopes.length ? (
          <ul>
            {sky.telescopes.map((scope) => (
              <li key={scope.name}><strong>{scope.name}</strong><span>{scope.altKm.toLocaleString()} km · {scope.lat.toFixed(1)}°, {scope.lon.toFixed(1)}°</span></li>
            ))}
          </ul>
        ) : <p className="note">Telescope elements have not arrived.</p>}
      </section>
      <section>
        <h3>Satellites</h3>
        <p className="note">{satellites ? `${satellites} satellites are in the ground feed from CelesTrak.` : "Satellite elements have not arrived."}</p>
      </section>
      {sky?.note ? <p className="note">{sky.note}</p> : null}
      <p className="note">Comet paths are a two-body step from JPL elements. Planet paths are Astronomy Engine.</p>
    </div>
  );
}
