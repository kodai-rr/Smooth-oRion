"use client";

import type { ReactNode } from "react";

export type OrionIconName =
  | "dashboard"
  | "studio"
  | "inbox"
  | "global"
  | "live"
  | "sola"
  | "profile"
  | "prefs"
  | "links"
  | "about"
  | "flight"
  | "military"
  | "satellite"
  | "quake"
  | "storm"
  | "launch"
  | "event"
  | "lane"
  | "camera"
  | "safety"
  | "nuclear"
  | "bunker"
  | "alert"
  | "radar"
  | "chat"
  | "users"
  | "settings"
  | "radio"
  | "pen"
  | "globe"
  | "zap"
  | "rocket"
  | "activity"
  | "bell"
  | "shield"
  | "tv"
  | "archive"
  | "commons"
  | "free";

function Frame({
  name,
  size,
  children,
  className,
}: {
  name: OrionIconName;
  size: number;
  children: ReactNode;
  className?: string;
}) {
  return (
    <svg
      className={`orion-icon orion-icon-${name}${className ? ` ${className}` : ""}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export function OrionIcon({
  name,
  size = 18,
  className,
}: {
  name: OrionIconName;
  size?: number;
  className?: string;
}) {
  if (name === "sola" || name === "radar") {
    return (
      <Frame name={name} size={size} className={className}>
        <circle className="orion-orbit" cx="12" cy="12" r="8.2" stroke="currentColor" strokeWidth="1.4" opacity="0.7" />
        <circle className="orion-orbit slow" cx="12" cy="12" r="5.1" stroke="currentColor" strokeWidth="1.2" opacity="0.55" />
        <path className="orion-sweep" d="M12 12 L12 4.2 A7.8 7.8 0 0 1 18.6 8.4 Z" fill="currentColor" opacity="0.28" />
        <circle cx="12" cy="12" r="1.7" fill="currentColor" />
      </Frame>
    );
  }
  if (name === "storm") {
    return (
      <Frame name={name} size={size} className={className}>
        <circle className="orion-orbit" cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.4" />
        <path className="orion-sweep" d="M12 12 L12 4.4 A7.6 7.6 0 0 1 18.2 8.2 Z" fill="currentColor" opacity="0.3" />
        <path d="M8.2 13.4c1.4-2.6 6.2-2.6 7.6 0" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="12" cy="12" r="1.5" fill="currentColor" />
      </Frame>
    );
  }
  if (name === "camera" || name === "satellite" || name === "quake" || name === "alert" || name === "bunker" || name === "live" || name === "bell") {
    return (
      <Frame name={name} size={size} className={className}>
        <circle className="orion-beacon" cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.2" />
        {name === "camera" ? (
          <>
            <rect x="5.5" y="8" width="13" height="9" rx="2" stroke="currentColor" strokeWidth="1.5" />
            <circle cx="12" cy="12.5" r="2.3" stroke="currentColor" strokeWidth="1.4" />
            <path d="M9 8 10.2 6.4h3.6L15 8" stroke="currentColor" strokeWidth="1.4" />
          </>
        ) : null}
        {name === "satellite" ? (
          <>
            <rect x="10.2" y="10.2" width="3.6" height="3.6" rx="0.6" fill="currentColor" />
            <path d="M5 8.2 8.4 11.6M15.6 12.4 19 15.8M8.2 5 11.6 8.4M12.4 15.6 15.8 19" stroke="currentColor" strokeWidth="1.4" />
          </>
        ) : null}
        {name === "quake" ? (
          <path d="M4.5 13.2h3.1l1.5-4.4 2.2 8.2 1.8-5.2H19.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        ) : null}
        {name === "alert" || name === "bell" ? (
          <>
            <path d="M12 5.2a4.4 4.4 0 0 1 4.4 4.4v2.3l1.2 2.1H6.4l1.2-2.1V9.6A4.4 4.4 0 0 1 12 5.2Z" stroke="currentColor" strokeWidth="1.5" />
            <path d="M10.2 17.4a1.8 1.8 0 0 0 3.6 0" stroke="currentColor" strokeWidth="1.4" />
          </>
        ) : null}
        {name === "bunker" ? (
          <>
            <path d="M12 4.6 18.4 7v5.1c0 3.5-2.5 5.8-6.4 7.3-3.9-1.5-6.4-3.8-6.4-7.3V7L12 4.6Z" stroke="currentColor" strokeWidth="1.5" />
            <path d="M9.2 12.1h5.6M12 9.4v5.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </>
        ) : null}
        {name === "live" ? (
          <>
            <circle cx="12" cy="12" r="2.1" fill="currentColor" />
            <path d="M7.4 12a4.6 4.6 0 0 1 9.2 0M5.2 12a6.8 6.8 0 0 1 13.6 0" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </>
        ) : null}
      </Frame>
    );
  }
  if (name === "nuclear") {
    return (
      <Frame name={name} size={size} className={className}>
        <circle className="orion-orbit" cx="12" cy="12" r="8.1" stroke="currentColor" strokeWidth="1.3" />
        <circle cx="12" cy="12" r="1.8" fill="currentColor" />
        <path className="orion-sweep" d="M12 12c0-4.4 1.4-6.6 3.8-7.6M12 12c3.8 2.2 6.4 2.2 8.2.8M12 12c-3.8 2.2-6.4 2.2-8.2.8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </Frame>
    );
  }
  if (name === "dashboard") {
    return (
      <Frame name={name} size={size} className={className}>
        <rect x="4" y="4" width="7" height="7" rx="1.6" stroke="currentColor" strokeWidth="1.5" />
        <rect x="13" y="4" width="7" height="4.5" rx="1.6" stroke="currentColor" strokeWidth="1.5" />
        <rect x="13" y="10.5" width="7" height="9.5" rx="1.6" stroke="currentColor" strokeWidth="1.5" />
        <rect x="4" y="13" width="7" height="7" rx="1.6" stroke="currentColor" strokeWidth="1.5" />
      </Frame>
    );
  }
  if (name === "studio" || name === "pen") {
    return (
      <Frame name={name} size={size} className={className}>
        <path d="M5 16.8 15.8 6l2.2 2.2L7.2 19H5v-2.2Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M14.2 7.6 16.4 9.8" stroke="currentColor" strokeWidth="1.5" />
      </Frame>
    );
  }
  if (name === "inbox" || name === "chat") {
    return (
      <Frame name={name} size={size} className={className}>
        <path d="M5 7.2A2.2 2.2 0 0 1 7.2 5h9.6A2.2 2.2 0 0 1 19 7.2v6.1A2.2 2.2 0 0 1 16.8 15.5H10l-3.8 3v-3H7.2A2.2 2.2 0 0 1 5 13.3V7.2Z" stroke="currentColor" strokeWidth="1.5" />
      </Frame>
    );
  }
  if (name === "global" || name === "globe") {
    return (
      <Frame name={name} size={size} className={className}>
        <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.5" />
        <path d="M4.4 12h15.2M12 4c2.4 2.4 3.6 5.1 3.6 8s-1.2 5.6-3.6 8c-2.4-2.4-3.6-5.1-3.6-8S9.6 6.4 12 4Z" stroke="currentColor" strokeWidth="1.3" />
      </Frame>
    );
  }
  if (name === "profile") {
    return (
      <Frame name={name} size={size} className={className}>
        <circle cx="12" cy="9" r="3.1" stroke="currentColor" strokeWidth="1.5" />
        <path d="M6.2 18.2c1.2-2.6 3.2-3.8 5.8-3.8s4.6 1.2 5.8 3.8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </Frame>
    );
  }
  if (name === "prefs" || name === "settings") {
    return (
      <Frame name={name} size={size} className={className}>
        <circle cx="12" cy="12" r="2.4" stroke="currentColor" strokeWidth="1.5" />
        <path d="M12 4.4v2.1M12 17.5v2.1M4.4 12h2.1M17.5 12h2.1M6.4 6.4l1.5 1.5M16.1 16.1l1.5 1.5M17.6 6.4l-1.5 1.5M7.9 16.1 6.4 17.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </Frame>
    );
  }
  if (name === "links") {
    return (
      <Frame name={name} size={size} className={className}>
        <path d="M9.2 14.8 7.6 16.4a2.6 2.6 0 0 1-3.7-3.7l2.3-2.3a2.6 2.6 0 0 1 3.7 0" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <path d="M14.8 9.2 16.4 7.6a2.6 2.6 0 1 1 3.7 3.7l-2.3 2.3a2.6 2.6 0 0 1-3.7 0" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <path d="M9.4 14.6 14.6 9.4" stroke="currentColor" strokeWidth="1.5" />
      </Frame>
    );
  }
  if (name === "about") {
    return (
      <Frame name={name} size={size} className={className}>
        <path className="orion-orbit" d="M19 12a7 7 0 1 1-2.1-5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <path d="M19 5.4V9h-3.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </Frame>
    );
  }
  if (name === "flight") {
    return (
      <Frame name={name} size={size} className={className}>
        <path d="M3.8 13.2 20.2 8.4l-1.5 3.3 2.1 1.1-3.4.4-2.2 4.6-1.5-3.3-4.6 1.3.8-2.2-6.1-.4Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
      </Frame>
    );
  }
  if (name === "military") {
    return (
      <Frame name={name} size={size} className={className}>
        <path d="M4 13.5h16M12 13.5V8.2M8.2 8.2h7.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <path d="M7 16.8h10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </Frame>
    );
  }
  if (name === "launch" || name === "rocket") {
    return (
      <Frame name={name} size={size} className={className}>
        <path d="M12 3.8c2.8 2.2 4.2 5.2 4.2 8.6L12 20.2 7.8 12.4C7.8 9 9.2 6 12 3.8Z" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="12" cy="10.2" r="1.3" fill="currentColor" />
      </Frame>
    );
  }
  if (name === "event") {
    return (
      <Frame name={name} size={size} className={className}>
        <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.5" />
        <path d="M8 10.2c1.4 1 2.6 1 4 0s2.6-1 4 0M8 14c1.4 1 2.6 1 4 0s2.6-1 4 0" stroke="currentColor" strokeWidth="1.3" />
      </Frame>
    );
  }
  if (name === "lane") {
    return (
      <Frame name={name} size={size} className={className}>
        <path d="M4.5 15.2h15l-1.6 3.2H6.1L4.5 15.2Z" stroke="currentColor" strokeWidth="1.4" />
        <path d="M8 15.2V9.4h5.4L16 15.2" stroke="currentColor" strokeWidth="1.4" />
      </Frame>
    );
  }
  if (name === "safety" || name === "shield") {
    return (
      <Frame name={name} size={size} className={className}>
        <path d="M12 4.5 18.5 7v5.2c0 3.6-2.6 6-6.5 7.5C8.1 18.2 5.5 15.8 5.5 12.2V7L12 4.5Z" stroke="currentColor" strokeWidth="1.5" />
      </Frame>
    );
  }
  if (name === "users") {
    return (
      <Frame name={name} size={size} className={className}>
        <circle cx="9" cy="9" r="2.5" stroke="currentColor" strokeWidth="1.4" />
        <circle cx="16" cy="10" r="2.1" stroke="currentColor" strokeWidth="1.4" />
        <path d="M4.6 17.6c.9-2.3 2.6-3.4 4.6-3.4s3.6 1.1 4.5 3.2" stroke="currentColor" strokeWidth="1.4" />
      </Frame>
    );
  }
  if (name === "radio") {
    return (
      <Frame name={name} size={size} className={className}>
        <rect x="4.5" y="9" width="15" height="9.2" rx="2" stroke="currentColor" strokeWidth="1.5" />
        <path d="m8 9 8.4-4.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <circle className="orion-beacon" cx="9" cy="13.6" r="1.4" fill="currentColor" />
      </Frame>
    );
  }
  if (name === "tv") {
    return (
      <Frame name={name} size={size} className={className}>
        <rect x="3.8" y="6.4" width="16.4" height="11.2" rx="2.2" stroke="currentColor" strokeWidth="1.5" />
        <path d="M8.2 19.4h7.6M12 17.6v1.8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        <circle className="orion-beacon" cx="17.2" cy="8.6" r="1.15" fill="currentColor" />
      </Frame>
    );
  }
  if (name === "archive") {
    return (
      <Frame name={name} size={size} className={className}>
        <path d="M5 8.2h14v10.2a1.6 1.6 0 0 1-1.6 1.6H6.6A1.6 1.6 0 0 1 5 18.4V8.2Z" stroke="currentColor" strokeWidth="1.5" />
        <path d="M4.2 5.4h15.6v2.8H4.2z" stroke="currentColor" strokeWidth="1.5" />
        <path d="M9.4 12.4h5.2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      </Frame>
    );
  }
  if (name === "commons") {
    return (
      <Frame name={name} size={size} className={className}>
        <rect x="4.4" y="7.2" width="10.4" height="8.4" rx="1.6" stroke="currentColor" strokeWidth="1.4" />
        <rect x="9.2" y="9.4" width="10.4" height="8.4" rx="1.6" stroke="currentColor" strokeWidth="1.4" />
        <circle className="orion-orbit" cx="12" cy="12" r="9.2" stroke="currentColor" strokeWidth="1.1" opacity="0.45" />
      </Frame>
    );
  }
  if (name === "free") {
    return (
      <Frame name={name} size={size} className={className}>
        <circle className="orion-orbit" cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.4" />
        <path d="M8.2 12.2 10.8 14.8 16 9.4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </Frame>
    );
  }
  if (name === "zap") {
    return (
      <Frame name={name} size={size} className={className}>
        <path d="M13 3.8 6.4 13.2h5.1L10.8 20.2 17.8 10.4h-5.2L13 3.8Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
      </Frame>
    );
  }
  if (name === "activity") {
    return (
      <Frame name={name} size={size} className={className}>
        <path d="M3.8 12.4h3.2l1.8-5.2 2.6 10.2 2.1-6.4H20.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </Frame>
    );
  }
  return (
    <Frame name={name} size={size} className={className}>
      <circle cx="12" cy="12" r="7.5" stroke="currentColor" strokeWidth="1.5" />
    </Frame>
  );
}

export const NAV_ICON: Record<string, OrionIconName> = {
  dashboard: "dashboard",
  desk: "studio",
  room: "inbox",
  global: "global",
  stations: "live",
  eye: "sola",
  account: "profile",
  preferences: "prefs",
  linking: "links",
  updates: "about",
};

export const LAYER_ICON: Record<string, OrionIconName> = {
  flight: "flight",
  military: "military",
  satellite: "satellite",
  quake: "quake",
  storm: "storm",
  launch: "launch",
  event: "event",
  lane: "lane",
  camera: "camera",
  safety: "safety",
  nuclear: "nuclear",
  bunker: "bunker",
};

export function pinSvgMarkup(layer: string, turn = 0) {
  const icon = LAYER_ICON[layer] ?? "event";
  const rotate = turn ? ` style="transform:rotate(${turn}deg)"` : "";
  const beacon = ["camera", "satellite", "quake", "bunker", "alert"].includes(layer)
    ? `<circle class="orion-beacon" cx="12" cy="12" r="10.2" fill="none" stroke="currentColor" stroke-width="1.1"/>`
    : "";
  const orbit = layer === "storm" || layer === "satellite"
    ? `<circle class="orion-orbit" cx="12" cy="12" r="9.2" fill="none" stroke="currentColor" stroke-width="1.1" opacity="0.7"/>`
    : "";
  const glyph: Record<string, string> = {
    flight: `<path d="M3.8 13.2 20.2 8.4l-1.5 3.3 2.1 1.1-3.4.4-2.2 4.6-1.5-3.3-4.6 1.3.8-2.2-6.1-.4Z" fill="currentColor"/>`,
    military: `<path d="M4 13.5h16M12 13.5V8.2M8.2 8.2h7.6M7 16.8h10" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>`,
    satellite: `<rect x="10.2" y="10.2" width="3.6" height="3.6" rx="0.6" fill="currentColor"/><path d="M5 8.2 8.4 11.6M15.6 12.4 19 15.8M8.2 5 11.6 8.4M12.4 15.6 15.8 19" fill="none" stroke="currentColor" stroke-width="1.5"/>`,
    quake: `<path d="M4.5 13.2h3.1l1.5-4.4 2.2 8.2 1.8-5.2H19.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>`,
    storm: `<path class="orion-sweep" d="M12 12 L12 4.4 A7.6 7.6 0 0 1 18.2 8.2 Z" fill="currentColor" opacity="0.35"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/>`,
    launch: `<path d="M12 3.8c2.8 2.2 4.2 5.2 4.2 8.6L12 20.2 7.8 12.4C7.8 9 9.2 6 12 3.8Z" fill="none" stroke="currentColor" stroke-width="1.6"/>`,
    event: `<circle cx="12" cy="12" r="7.2" fill="none" stroke="currentColor" stroke-width="1.6"/>`,
    lane: `<path d="M4.5 15.2h15l-1.6 3.2H6.1L4.5 15.2Z" fill="none" stroke="currentColor" stroke-width="1.5"/>`,
    camera: `<rect x="5.5" y="8" width="13" height="9" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="12.5" r="2.2" fill="none" stroke="currentColor" stroke-width="1.4"/>`,
    bunker: `<path d="M12 4.6 18.4 7v5.1c0 3.5-2.5 5.8-6.4 7.3-3.9-1.5-6.4-3.8-6.4-7.3V7L12 4.6Z" fill="none" stroke="currentColor" stroke-width="1.6"/>`,
  };
  return `<svg class="orion-icon orion-icon-${icon}" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"${rotate}>${orbit}${beacon}${glyph[layer] ?? glyph.event}</svg>`;
}
