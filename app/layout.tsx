import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans, Orbitron, Source_Serif_4 } from "next/font/google";
import "./globals.css";

const plex = IBM_Plex_Sans({
  subsets: ["latin"],
  variable: "--font-ui",
  weight: ["400", "500", "600", "700"],
});

const serif = Source_Serif_4({
  subsets: ["latin"],
  variable: "--font-display",
  weight: ["500", "600", "700"],
});

const brand = Orbitron({
  subsets: ["latin"],
  variable: "--font-brand",
  weight: ["700"],
});

const mono = IBM_Plex_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: "Smooth Orion",
  description: "A private studio for thinking, listening, and skimming the solar system.",
  applicationName: "Smooth Orion",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Smooth Orion", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#07131c",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover" as const,
};

const themeBoot = `(() => {
  try {
    const parsed = JSON.parse(localStorage.getItem("smooth-orion-appearance") || "null") || {};
    const theme = parsed.theme === "matrix" || parsed.theme === "cockpit" || parsed.theme === "daylight" || parsed.theme === "crimson" ? parsed.theme : "orion";
    const accent = parsed.accent === "amber" || parsed.accent === "green" || parsed.accent === "violet" ? parsed.accent : (theme === "matrix" ? "green" : theme === "cockpit" ? "amber" : theme === "crimson" ? "violet" : "cyan");
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.dataset.accent = accent;
    root.dataset.density = parsed.density === "compact" ? "compact" : "comfortable";
    root.dataset.motion = parsed.motion === "subtle" || parsed.motion === "reduced" ? parsed.motion : "full";
    root.style.colorScheme = theme === "daylight" ? "light" : "dark";
  } catch (error) {}
})();`;

const relayGuard = `(() => {
  if (window.__orionRelayGuard) return;
  window.__orionRelayGuard = true;
  const textOf = (value) => value && value.message ? value.message : String(value || "");
  const handled = (text) => text.includes("failed to parse JSON") || text.includes("relay failure") || text.includes("WebSocket") || text.includes("peer disconnected") || text.includes("data channel stopped draining");
  window.addEventListener("error", (event) => {
    const text = (event.message || "") + " " + textOf(event.error);
    if (!handled(text)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  window.addEventListener("unhandledrejection", (event) => {
    if (!handled(textOf(event.reason))) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${plex.variable} ${serif.variable} ${brand.variable} ${mono.variable}`} data-theme="orion" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBoot }} />
        <script dangerouslySetInnerHTML={{ __html: relayGuard }} />
      </head>
      <body className={plex.className}>{children}</body>
    </html>
  );
}
