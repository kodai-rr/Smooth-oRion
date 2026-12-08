export type Posture = "safe" | "probing" | "compromised";

export function postureFor(score: number): Posture {
  if (score >= 5) return "compromised";
  if (score >= 1) return "probing";
  return "safe";
}

export function addProbe(score: number, weight: number) {
  const next = Math.min(8, Math.max(0, score) + weight);
  return { score: next, posture: postureFor(next) };
}
