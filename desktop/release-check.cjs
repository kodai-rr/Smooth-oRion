const ALLOWED_POST = new Set([
  "api.x.ai",
  "openrouter.ai",
  "api.groq.com",
  "generativelanguage.googleapis.com",
  "api.openai.com",
  "api.anthropic.com",
  "api.kartaview.org",
]);

function officialRelease(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) return false;
  if (url.hostname !== "github.com") return false;
  const match = url.pathname.match(/^\/kodai-rr\/Smooth-oRion\/releases\/download\/v(\d+\.\d+\.\d+)\/(Smooth-Orion-(?:android|ios|mac-arm64|mac-x64|apple-silicon|windows|windows-x64)-\d+\.\d+\.\d+\.(?:apk|zip|dmg|exe|ipa))$/);
  if (!match) return false;
  return match[2].includes(`-${match[1]}.`);
}

function studioPage(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) return false;
  if (url.hostname !== "github.com") return false;
  return url.pathname === "/kodai-rr/Smooth-oRion" || url.pathname.startsWith("/kodai-rr/Smooth-oRion/");
}

function externalWebLink(raw) {
  try {
    const url = new URL(raw);
    if ((url.protocol !== "https:" && url.protocol !== "http:") || url.username || url.password) return "";
    return url.href;
  } catch {
    return "";
  }
}

function reserved(address) {
  if (address.includes(":")) {
    const lower = address.toLowerCase();
    if (lower === "::1" || lower.startsWith("fe80:") || lower.startsWith("fc") || lower.startsWith("fd")) return true;
    return false;
  }
  const parts = address.split(".").map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return true;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && (b === 168 || b === 0)) return true;
  return a === 198 && (b === 18 || b === 19);
}

module.exports = { ALLOWED_POST, officialRelease, studioPage, externalWebLink, reserved };
