export type Posture = "safe" | "probing" | "compromised";

export function postureFor(score: number): Posture {
  if (score >= 5) return "compromised";
  if (score >= 1) return "probing";
  return "safe";
}

export function addProbe(score: number, weight: number) {
  const safeWeight = Number.isFinite(weight) ? Math.min(2, Math.max(0, weight)) : 0;
  const base = Number.isFinite(score) ? score : 0;
  const next = Math.min(8, Math.max(0, base) + safeWeight);
  return { score: next, posture: postureFor(next) };
}
