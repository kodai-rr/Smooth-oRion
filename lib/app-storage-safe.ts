export const BIN_LIMIT = 1024 * 1024 * 1024;

const TEMP_KEYS = [
  "smooth-orion-peer-samples",
  "smooth-orion-dash-events",
  "smooth-orion-recent",
];

const CACHE_NAME = /^(smooth-orion|transformers-cache|onnx)/i;

export function binOverLimit(bytes: number) {
  return Number.isFinite(bytes) && bytes > BIN_LIMIT;
}

export function allowedCacheName(name: string) {
  return CACHE_NAME.test(name.trim());
}

export function allowedTempKey(key: string) {
  return TEMP_KEYS.includes(key) || key.startsWith("smooth-orion-open-") || key === "smooth-orion-install";
}

export function updateFolderName(name: string) {
  return /^smooth-orion-v?\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.]+)?$/.test(name);
}
