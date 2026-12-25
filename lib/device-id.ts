import { browserAddressKey } from "@/lib/pqc-address";
import { deviceIdFromKem, toHex } from "@/lib/pqc-id";

const KEY = "smooth-orion-device-id";

/** Stable id for this device, taken from the ML-KEM-768 address key. */
export function deviceId() {
  try {
    const id = deviceIdFromKem(toHex(browserAddressKey().publicKey));
    if (id && typeof window !== "undefined") window.localStorage.setItem(KEY, id);
    return id;
  } catch {
    if (typeof window === "undefined") return "";
    const saved = window.localStorage.getItem(KEY) || "";
    return /^[0-9a-f]{8}$/.test(saved) ? saved : "";
  }
}
