"use client";

import { useEffect, useState } from "react";

type Link = Pick<RTCPeerConnection, "getStats" | "connectionState" | "iceConnectionState" | "iceGatheringState">;

type Row = {
  id: string;
  state: string;
  ice: string;
  gathering: string;
  sent: number | null;
  received: number | null;
  rtt: number | null;
};

function readNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Read-only local stats from connections that already exist. */
export function NerdReadout({ room }: { room: () => { getPeers?: () => Record<string, Link> } | null }) {
  const [rows, setRows] = useState<Row[]>([]);
  useEffect(() => {
    let live = true;
    const read = async () => {
      const peers = room()?.getPeers?.() ?? {};
      const next: Row[] = [];
      for (const [id, link] of Object.entries(peers)) {
        let sent: number | null = null;
        let received: number | null = null;
        let rtt: number | null = null;
        try {
          const stats = await link.getStats();
          stats.forEach((report) => {
            if (report.type !== "candidate-pair" || report.state !== "succeeded") return;
            sent = readNumber(report.bytesSent);
            received = readNumber(report.bytesReceived);
            rtt = readNumber(report.currentRoundTripTime);
          });
        } catch {
          sent = null;
        }
        next.push({ id, state: link.connectionState, ice: link.iceConnectionState, gathering: link.iceGatheringState, sent, received, rtt });
      }
      if (live) setRows(next);
    };
    void read();
    const timer = window.setInterval(() => void read(), 5000);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [room]);
  return (
    <section className="nerd" aria-label="Nerd Mode">
      <p>Local and read-only. Nerd Mode does not open connections and does not upload anything.</p>
      <p>Active peers: {rows.length}. Active rooms, uptime, and DataChannel count: unknown from this readout.</p>
      <p>Direct versus relayed, bitrate, buffered amount, and RTP stats: unknown unless a selected candidate pair reports them.</p>
      <p>Device ids come from ML-KEM-768. Relay joins and sent messages are ML-DSA-65 signed. Room seals use AES-256-GCM. A connection is not secure just because encryption is on.</p>
      <p>Packet loss for ordinary chat is unknown. Nothing here is uploaded.</p>
      {rows.length === 0 ? <p>No existing peer connection.</p> : null}
      {rows.map((row) => (
        <p key={row.id}>
          {row.id.slice(0, 12)} · {row.state} · ICE {row.ice} · gathering {row.gathering}
          {" · "}sent {row.sent ?? "unknown"} · received {row.received ?? "unknown"} · RTT {row.rtt === null ? "unknown" : `${Math.round(row.rtt * 1000)} ms`}
        </p>
      ))}
    </section>
  );
}
