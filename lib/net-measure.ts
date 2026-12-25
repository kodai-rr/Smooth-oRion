export type LiveRoom = {
  getPeers?: () => Record<string, RTCPeerConnection>;
  ping?: (id: string) => Promise<number>;
};

export type QualityRank = "excellent" | "good" | "fair" | "poor" | "measuring" | "none";

export type NetSnapshot = {
  quality: string;
  rank: QualityRank;
  nat: string;
  rttMs: number | null;
};

const STUN: RTCIceServer[] = [{ urls: "stun:stun.l.google.com:19302" }];

export function qualityRank(rttMs: number | null, peers: number): QualityRank {
  if (rttMs == null) return peers > 0 ? "measuring" : "none";
  const ms = Math.round(rttMs);
  if (ms < 50) return "excellent";
  if (ms < 100) return "good";
  if (ms < 200) return "fair";
  return "poor";
}

export function qualityLabel(rttMs: number | null, peers: number) {
  const rank = qualityRank(rttMs, peers);
  if (rank === "measuring") return "Measuring…";
  if (rank === "none") return "No peer link";
  const ms = Math.round(rttMs as number);
  const name = rank === "excellent" ? "Excellent" : rank === "good" ? "Good" : rank === "fair" ? "Fair" : "Poor";
  return `${name} · ${ms} ms`;
}

export function noPeerLinkCopy(waiting: boolean) {
  return waiting ? "Waiting for your friend" : "No peer connected";
}

export function peerLinkCopy(peers: number, rttMs: number | null, waiting = false) {
  if (peers <= 0) return noPeerLinkCopy(waiting);
  if (rttMs == null) return "Measuring…";
  const ms = Math.round(rttMs);
  return ms < 400 ? `Stable · ${ms} ms` : `Slow · ${ms} ms`;
}

export function rttCopy(peers: number, rttMs: number | null, waiting = false) {
  if (peers <= 0) return noPeerLinkCopy(waiting);
  if (rttMs == null) return "Measuring…";
  return `${Math.round(rttMs)} ms`;
}

export function natLabel(types: string[]) {
  const found = new Set(types.filter(Boolean));
  if (found.has("relay")) return "Relay";
  if (found.has("srflx") || found.has("prflx")) return "Mapped";
  if (found.has("host")) return "Direct";
  return "";
}

function readNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function candidateType(report: RTCStats | undefined) {
  if (!report || report.type !== "local-candidate" && report.type !== "remote-candidate") return "";
  const row = report as RTCStats & { candidateType?: string };
  return typeof row.candidateType === "string" ? row.candidateType : "";
}

export async function readPeerLink(pc: RTCPeerConnection) {
  let rttMs: number | null = null;
  const types: string[] = [];
  const stats = await pc.getStats();
  const byId = new Map<string, RTCStats>();
  stats.forEach((report) => byId.set(report.id, report));
  stats.forEach((report) => {
    if (report.type !== "candidate-pair") return;
    const pair = report as RTCStats & { state?: string; nominated?: boolean; currentRoundTripTime?: number; localCandidateId?: string; remoteCandidateId?: string };
    if (pair.state !== "succeeded" && pair.nominated !== true) return;
    const rtt = readNumber(pair.currentRoundTripTime);
    if (rtt != null) rttMs = rttMs == null ? rtt * 1000 : Math.min(rttMs, rtt * 1000);
    const local = candidateType(pair.localCandidateId ? byId.get(pair.localCandidateId) : undefined);
    const remote = candidateType(pair.remoteCandidateId ? byId.get(pair.remoteCandidateId) : undefined);
    if (local) types.push(local);
    if (remote) types.push(remote);
  });
  return { rttMs, types };
}

export async function measureLiveNetwork(room: LiveRoom | null | undefined): Promise<NetSnapshot> {
  const peers = room?.getPeers?.() || {};
  const ids = Object.keys(peers);
  const rtts: number[] = [];
  const types: string[] = [];
  for (const id of ids) {
    const pc = peers[id];
    try {
      const link = await readPeerLink(pc);
      if (link.rttMs != null) rtts.push(link.rttMs);
      types.push(...link.types);
    } catch {
      /* keep going so one closed peer does not hide the rest */
    }
    if (room?.ping) {
      try {
        const sample = await room.ping(id);
        if (typeof sample === "number" && Number.isFinite(sample)) rtts.push(sample);
      } catch {
        /* ping is optional */
      }
    }
  }
  const rttMs = rtts.length ? rtts.reduce((sum, ms) => sum + ms, 0) / rtts.length : null;
  return {
    quality: qualityLabel(rttMs, ids.length),
    rank: qualityRank(rttMs, ids.length),
    nat: natLabel(types),
    rttMs,
  };
}

export async function probeNat(timeoutMs = 4000): Promise<{ nat: string; quality: string; rttMs: number | null }> {
  if (typeof RTCPeerConnection === "undefined") return { nat: "No WebRTC", quality: "No measurement", rttMs: null };
  const started = Date.now();
  const pc = new RTCPeerConnection({ iceServers: STUN });
  const types: string[] = [];
  let firstAt: number | null = null;
  try {
    pc.createDataChannel("nat-probe");
    const finished = new Promise<void>((resolve) => {
      const timer = window.setTimeout(() => resolve(), timeoutMs);
      pc.onicecandidate = (event) => {
        if (!event.candidate) {
          window.clearTimeout(timer);
          resolve();
          return;
        }
        if (firstAt == null) firstAt = Date.now();
        if (event.candidate.type) types.push(event.candidate.type);
      };
    });
    await pc.setLocalDescription(await pc.createOffer());
    await finished;
  } catch {
    return { nat: "Probe failed", quality: "No measurement", rttMs: null };
  } finally {
    pc.close();
  }
  const rttMs = firstAt == null ? null : Math.max(1, firstAt - started);
  const nat = natLabel(types) || (types.length ? "Direct" : "No ICE candidates");
  return { nat, quality: "No measurement", rttMs };
}
