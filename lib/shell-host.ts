export type ShellName = "android" | "ios" | "mac-arm64" | "mac-x64" | "windows";

type Host = {
  platform?: () => string;
};

function host(): Host | null {
  if (typeof window === "undefined") return null;
  const shell = (window as Window & { SmoothOrion?: Host }).SmoothOrion;
  return shell && typeof shell === "object" ? shell : null;
}

export function shellPlatform(): ShellName | "" {
  const bridge = host();
  const name = bridge && typeof bridge.platform === "function" ? bridge.platform() : "";
  if (name === "android" || name === "ios" || name === "mac-arm64" || name === "mac-x64" || name === "windows") return name;
  if (bridge) return "android";
  return "";
}

export function shellPhone() {
  const name = shellPlatform();
  return name === "android" || name === "ios";
}

export function releaseAsset(platform: string, version: string) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) return "";
  if (platform === "ios") return `Smooth-Orion-ios-${version}.zip`;
  if (platform === "mac-arm64") return `Smooth-Orion-mac-arm64-${version}.zip`;
  if (platform === "mac-x64") return `Smooth-Orion-mac-x64-${version}.zip`;
  if (platform === "windows") return `Smooth-Orion-windows-${version}.zip`;
  if (platform === "android") return `Smooth-Orion-android-${version}.apk`;
  return "";
}

export function releaseInstaller(platform: string, version: string) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) return "";
  if (platform === "windows") return `Smooth-Orion-windows-x64-${version}.exe`;
  if (platform === "ios") return `Smooth-Orion-ios-${version}.ipa`;
  return "";
}

export function officialRelease(raw: string) {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) return false;
  if (url.hostname !== "github.com") return false;
  const match = url.pathname.match(/^\/kodai-rr\/Smooth-oRion\/releases\/download\/v(\d+\.\d+\.\d+)\/(Smooth-Orion-(?:android|ios|mac-arm64|mac-x64|windows|windows-x64)-\d+\.\d+\.\d+\.(?:apk|zip|dmg|exe|ipa))$/);
  if (!match) return false;
  return match[2].includes(`-${match[1]}.`);
}

export function studioReleasePage(raw: string) {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) return false;
  if (url.hostname !== "github.com") return false;
  return url.pathname === "/kodai-rr/Smooth-oRion" || url.pathname.startsWith("/kodai-rr/Smooth-oRion/");
}
