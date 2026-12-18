import { shellPlatform } from "@/lib/shell-host";

export function shellKind(): "web" | "android" | "desktop" {
  const name = shellPlatform();
  if (name === "ios" || name === "android") return "android";
  if (name === "mac-arm64" || name === "mac-x64" || name === "windows") return "desktop";
  return "web";
}
