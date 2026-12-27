export const AIRGAP_KEY = "smooth-orion-local-only";
export const AIRGAP_EVENT = "orion-airgap";
export const AIRGAP_HEADER = "x-orion-local-only";

export function localOnlyOn() {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(AIRGAP_KEY) === "on";
}

export function setLocalOnly(on: boolean) {
  if (typeof window === "undefined") return on;
  window.localStorage.setItem(AIRGAP_KEY, on ? "on" : "off");
  window.dispatchEvent(new CustomEvent(AIRGAP_EVENT, { detail: on }));
  return on;
}

export function wantsLocalOnly(request: Request) {
  return request.headers.get(AIRGAP_HEADER) === "1";
}

export function isLocalRequest(value: string, origin = typeof window === "undefined" ? "http://localhost" : window.location.origin) {
  try {
    const url = new URL(value, origin);
    return url.origin === origin || url.hostname === "localhost" || url.hostname === "127.0.0.1";
  } catch {
    return value.startsWith("/");
  }
}
