export type PeerListen = {
  leave: () => Promise<void> | void;
  peers: () => Record<string, RTCPeerConnection>;
};

const settled = new Set(["connected", "disconnected", "failed", "closed"]);

/** Keep the previous room subscribed until the replacement peer connection leaves "new". */
export function holdUntilPeerState(previous: PeerListen, current: () => Record<string, RTCPeerConnection>) {
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    window.clearInterval(timer);
    void previous.leave();
  };
  const timer = window.setInterval(() => {
    for (const peer of Object.values(current() || {})) {
      if (settled.has(peer.connectionState)) {
        release();
        return;
      }
    }
  }, 400);
  return release;
}
