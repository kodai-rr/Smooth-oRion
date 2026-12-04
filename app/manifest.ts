import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Smooth Orion",
    short_name: "Orion",
    description: "A studio for thinking, listening, and skimming the solar system.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#07131c",
    theme_color: "#07131c",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
