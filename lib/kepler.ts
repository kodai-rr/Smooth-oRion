export type CometOrbit = {
  id: string;
  name: string;
  e: number;
  a: number;
  i: number;
  om: number;
  w: number;
  n: number;
  tp: number;
};

export type Ecliptic = { x: number; y: number; z: number };

const DEG = Math.PI / 180;

export function julianDay(date: Date) {
  return date.getTime() / 86_400_000 + 2_440_587.5;
}

function wrapPi(angle: number) {
  const turn = Math.PI * 2;
  let next = ((angle % turn) + turn) % turn;
  if (next > Math.PI) next -= turn;
  return next;
}

export function cometPlace(orbit: CometOrbit, date: Date): Ecliptic | null {
  if (!(orbit.e >= 0) || orbit.e >= 1 || !(orbit.a > 0) || !(orbit.n > 0)) return null;
  const mean = wrapPi(orbit.n * DEG * (julianDay(date) - orbit.tp));
  let eccentric = mean;
  for (let step = 0; step < 40; step += 1) {
    const slope = 1 - orbit.e * Math.cos(eccentric);
    if (Math.abs(slope) < 1e-12) break;
    const next = eccentric - (eccentric - orbit.e * Math.sin(eccentric) - mean) / slope;
    if (Math.abs(next - eccentric) < 1e-12) {
      eccentric = next;
      break;
    }
    eccentric = next;
  }
  const half = eccentric / 2;
  const anomaly = 2 * Math.atan2(Math.sqrt(1 + orbit.e) * Math.sin(half), Math.sqrt(1 - orbit.e) * Math.cos(half));
  const radius = orbit.a * (1 - orbit.e * Math.cos(eccentric));
  const angle = orbit.w * DEG + anomaly;
  const node = orbit.om * DEG;
  const tilt = orbit.i * DEG;
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  const cosN = Math.cos(node);
  const sinN = Math.sin(node);
  const cosI = Math.cos(tilt);
  const sinI = Math.sin(tilt);
  return {
    x: radius * (cosN * cosA - sinN * sinA * cosI),
    y: radius * (sinN * cosA + cosN * sinA * cosI),
    z: radius * (sinA * sinI),
  };
}

export function cometLoop(orbit: CometOrbit, steps = 72): Ecliptic[] {
  if (!(orbit.n > 0)) return [];
  const periodDays = 360 / orbit.n;
  const start = orbit.tp;
  const points: Ecliptic[] = [];
  for (let step = 0; step < steps; step += 1) {
    const jd = start + (step / steps) * periodDays;
    const date = new Date((jd - 2_440_587.5) * 86_400_000);
    const place = cometPlace(orbit, date);
    if (place) points.push(place);
  }
  return points;
}

export function span(point: Ecliptic) {
  return Math.hypot(point.x, point.y, point.z);
}
