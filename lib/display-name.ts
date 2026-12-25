import { cleanDisplay, loadPrefs, savePrefs } from "@/lib/chat-keep";
import { deviceId } from "@/lib/device-id";
import { deviceUsername } from "@/lib/smon";

const KEY = "smooth-orion-display-verify";
export const DISPLAY_EVENT = "orion-display-verify";

type DisplayState = {
  device: string;
  verified: string;
  pending: string;
};

function readState(): DisplayState {
  const device = typeof window === "undefined" ? "" : deviceId();
  const fallback = typeof window === "undefined" ? "" : cleanDisplay(loadPrefs().display);
  if (typeof window === "undefined") return { device, verified: fallback, pending: "" };
  try {
    const parsed = JSON.parse(window.localStorage.getItem(KEY) || "null") as Partial<DisplayState> | null;
    if (parsed && parsed.device === device) {
      return {
        device,
        verified: cleanDisplay(typeof parsed.verified === "string" ? parsed.verified : ""),
        pending: cleanDisplay(typeof parsed.pending === "string" ? parsed.pending : ""),
      };
    }
  } catch {
    // First run keeps any display name already saved on this device.
  }
  const initial = { device, verified: fallback, pending: "" };
  window.localStorage.setItem(KEY, JSON.stringify(initial));
  return initial;
}

function writeState(next: DisplayState) {
  window.localStorage.setItem(KEY, JSON.stringify(next));
  window.dispatchEvent(new Event(DISPLAY_EVENT));
  return next;
}

export function verifiedDisplay() {
  return readState().verified;
}

export function pendingDisplay() {
  return readState().pending;
}

export function publicDisplay() {
  return verifiedDisplay();
}

export function requestDisplay(value: string) {
  const pending = cleanDisplay(value);
  const current = readState();
  if (!pending) {
    savePrefs({ ...loadPrefs(), display: "" });
    return writeState({ ...current, verified: "", pending: "" });
  }
  if (pending === current.verified) {
    savePrefs({ ...loadPrefs(), display: pending });
    return writeState({ ...current, pending: "" });
  }
  return writeState({ ...current, pending });
}

export function verifyDisplay(taken: string[] = []) {
  const current = readState();
  const pending = current.pending || current.verified;
  if (!pending) return { error: "Enter a display name first." } as const;
  const username = deviceUsername().toLowerCase();
  const needle = pending.toLowerCase();
  if (needle === username) {
    savePrefs({ ...loadPrefs(), display: pending });
    return writeState({ ...current, verified: pending, pending: "" });
  }
  const blocked = taken.map((item) => item.trim().toLowerCase()).filter(Boolean);
  if (blocked.includes(needle)) return { error: "That display name is already used in this public space." } as const;
  savePrefs({ ...loadPrefs(), display: pending });
  return writeState({ ...current, verified: pending, pending: "" });
}
