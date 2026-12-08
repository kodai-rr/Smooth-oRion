import { isKeptName, keptHandle, normalizeName, reservedNames } from "@/lib/name-chain";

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
const NAME = /^[a-z0-9]{1,12}$/;

function roll() {
  const word = (WORDS[Math.floor(Math.random() * WORDS.length)] ?? "Bleep").toLowerCase();
  const digits = String(Math.floor(Math.random() * 90) + 10);
  return `${word}${digits}`.slice(0, 12);
}

export function ensureSmon() {
  if (typeof window === "undefined") return "smon";
  const kept = keptHandle();
  if (kept) {
    window.localStorage.setItem(KEY, kept);
    return kept;
  }
  const taken = new Set(reservedNames());
  const saved = (window.sessionStorage.getItem(GUEST) ?? "").toLowerCase();
  if (NAME.test(saved) && !taken.has(saved)) return saved;
  let next = roll();
  for (let attempt = 0; attempt < 8 && taken.has(next); attempt += 1) next = roll();
  window.sessionStorage.setItem(GUEST, next);
  return next;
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
