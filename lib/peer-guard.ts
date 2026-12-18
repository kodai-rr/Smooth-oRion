export type PeerJudgement = {
  peer: string;
  score: number;
  quarantine: boolean;
  posture: "clear" | "probing" | "quarantine";
};

const rows = new Map<string, { score: number; at: number }>();

/** Score one peer. A high score quarantines that peer and leaves every other peer alone. */
export function judgePeer(peer: string, weight: number, now = Date.now()): PeerJudgement {
  const id = (peer || "unknown").slice(0, 80);
  const safeWeight = Number.isFinite(weight) ? Math.min(2, Math.max(0, weight)) : 0;
  const prior = rows.get(id);
  const minutes = prior ? Math.max(0, Math.floor((now - prior.at) / 60_000)) : 0;
  const score = Math.min(8, Math.max(0, (prior?.score ?? 0) - minutes) + safeWeight);
  rows.set(id, { score, at: now });
  while (rows.size > 200) {
    let oldest = "";
    let at = Number.POSITIVE_INFINITY;
    for (const [key, row] of rows) {
      if (row.at < at) {
        oldest = key;
        at = row.at;
      }
    }
    if (!oldest) break;
    rows.delete(oldest);
  }
  const quarantine = score >= 5;
  return { peer: id, score, quarantine, posture: quarantine ? "quarantine" : score >= 1 ? "probing" : "clear" };
}

export function resetPeers() {
  rows.clear();
}
