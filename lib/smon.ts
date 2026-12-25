import { isKeptName, keptHandle, normalizeName, takenNames } from "@/lib/name-chain";
import { deviceId } from "@/lib/device-id";

const WORDS = [
  "Bleep",
  "Noodle",
  "Mango",
  "Pogo",
  "Waffle",
  "Quark",
  "Boba",
  "Moose",
  "Pickle",
  "Gloop",
  "Taco",
  "Nimbus",
  "Puddle",
  "Bingo",
  "Sprout",
  "Doodle",
  "Fizz",
  "Boop",
  "Nacho",
  "Ziggy",
  "Snax",
  "Lumen",
  "Yodel",
];

const KEY = "smooth-orion-smon";
const GUEST = "smooth-orion-guest";
const DEVICE_USER = "smooth-orion-device-user";
const NAME = /^[a-z0-9]{1,12}$/;
let linkGuest: string | null = null;

function openGuest() {
  const taken = takenNames();
  const kept = keptHandle();
  if (kept) taken.add(normalizeName(kept));
  const saved = (window.sessionStorage.getItem(GUEST) ?? "").toLowerCase();
  if (NAME.test(saved) && !taken.has(saved)) return saved;
  let next = roll();
  for (let attempt = 0; attempt < 12 && taken.has(next); attempt += 1) next = roll();
  window.sessionStorage.setItem(GUEST, next);
  return next;
}

/** Use a free guest name on this peer link instead of the permanent username. */
export function assignLinkGuest() {
  if (typeof window === "undefined") return "smon";
  linkGuest = openGuest();
  return linkGuest;
}

export function replaceLinkGuest() {
  if (typeof window === "undefined") return "smon";
  window.sessionStorage.removeItem(GUEST);
  return assignLinkGuest();
}

export function clearLinkGuest() {
  linkGuest = null;
}

export function linkGuestName() {
  return linkGuest;
}

function roll() {
  const word = (WORDS[Math.floor(Math.random() * WORDS.length)] ?? "Bleep").toLowerCase();
  const digits = String(Math.floor(Math.random() * 90) + 10);
  return `${word}${digits}`.slice(0, 12);
}

function readDeviceUser() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(DEVICE_USER) || "null") as { device?: string; name?: string } | null;
    const device = deviceId();
    const name = typeof parsed?.name === "string" ? normalizeName(parsed.name) : "";
    if (parsed?.device === device && (NAME.test(name) || isKeptName(name))) return name;
  } catch {
    return "";
  }
  return "";
}

function writeDeviceUser(name: string) {
  const device = deviceId();
  const clean = normalizeName(name);
  if (!device || !(NAME.test(clean) || isKeptName(clean))) return name;
  window.localStorage.setItem(DEVICE_USER, JSON.stringify({ device, name: clean }));
  window.localStorage.setItem(KEY, clean);
  return clean;
}

/** Stable username for this device. A kept name wins; otherwise the name stays tied to the device id. */
export function deviceUsername() {
  if (typeof window === "undefined") return "smon";
  const kept = keptHandle();
  if (kept) return writeDeviceUser(kept);
  const saved = readDeviceUser();
  if (saved && !takenNames().has(saved)) return saved;
  const taken = takenNames();
  let next = roll();
  for (let attempt = 0; attempt < 12 && taken.has(next); attempt += 1) next = roll();
  if (taken.has(next)) next = `u${deviceId()}`.slice(0, 12);
  return writeDeviceUser(next);
}

export function ensureSmon() {
  if (typeof window === "undefined") return "smon";
  if (linkGuest) return linkGuest;
  return deviceUsername();
}

export function burnGuest() {
  if (typeof window === "undefined" || keptHandle()) return;
  window.sessionStorage.removeItem(GUEST);
}

export function smonHandle(value: string) {
  const clean = normalizeName(value);
  return isKeptName(clean) ? clean : "smon";
}

export function smonLabel(value: string) {
  return `smon ${smonHandle(value)}`;
}
