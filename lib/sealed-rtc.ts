import { browserAddressKey, fromHex, openAddresses, sealAddresses, toHex } from "./pqc-address";

const MARK = "a=orion-mlkem:";

function exportSdp(sdp: string, publicKey: Uint8Array) {
  const stripped = sdp.replace(/\r?\na=candidate:[^\r\n]*/g, "").replace(/\r?\na=orion-mlkem:[^\r\n]*/g, "");
  return `${stripped.replace(/\s+$/, "")}\r\n${MARK}${toHex(publicKey)}\r\n`;
}

function takeKey(sdp: string) {
  const match = sdp.match(/a=orion-mlkem:([0-9a-f]+)/i);
  const clean = sdp.replace(/\r?\na=orion-mlkem:[^\r\n]*/g, "");
  return { publicKey: match ? fromHex(match[1]) : null, sdp: clean };
}

function defineSealedPeer() {
  return class SealedPeerConnection extends RTCPeerConnection {
  private peerKey: Uint8Array | null = null;
  private sink: ((event: RTCPeerConnectionIceEvent) => void) | null = null;
  private queued: RTCPeerConnectionIceEvent[] = [];
  private readonly own = browserAddressKey();

  constructor(config?: RTCConfiguration) {
    super(config);
    const native = Object.getOwnPropertyDescriptor(RTCPeerConnection.prototype, "onicecandidate");
    const nativeLocal = Object.getOwnPropertyDescriptor(RTCPeerConnection.prototype, "localDescription");
    if (native?.set && native.get) {
      Object.defineProperty(this, "onicecandidate", {
        configurable: true,
        enumerable: true,
        get: () => this.sink,
        set: (handler: ((event: RTCPeerConnectionIceEvent) => void) | null) => {
          this.sink = handler;
          native.set!.call(this, (event: RTCPeerConnectionIceEvent) => this.onIce(event));
        },
      });
    }
    if (nativeLocal?.get) {
      Object.defineProperty(this, "localDescription", {
        configurable: true,
        enumerable: true,
        get: () => {
          const value = nativeLocal.get!.call(this) as RTCSessionDescription | null;
          if (!value?.sdp) return value;
          const sdp = exportSdp(value.sdp, this.own.publicKey);
          return { type: value.type, sdp, toJSON: () => ({ type: value.type, sdp }) };
        },
      });
    }
  }

  override async setRemoteDescription(description: RTCSessionDescriptionInit): Promise<void> {
    const parsed = takeKey(description?.sdp ?? "");
    if (parsed.publicKey) this.peerKey = parsed.publicKey;
    await super.setRemoteDescription({ ...description, sdp: parsed.sdp });
    this.flush();
  }

  override async addIceCandidate(candidate: RTCIceCandidateInit | RTCIceCandidate | null): Promise<void> {
    if (!candidate || typeof candidate.candidate !== "string") {
      await super.addIceCandidate(candidate);
      return;
    }
    const opened = openAddresses(candidate.candidate, this.own.secretKey);
    await super.addIceCandidate({ ...candidate, candidate: opened });
  }

  private onIce(event: RTCPeerConnectionIceEvent) {
    if (!event.candidate?.candidate) {
      this.sink?.(event);
      return;
    }
    if (!this.peerKey) {
      this.queued.push(event);
      return;
    }
    this.emit(event);
  }

  private emit(event: RTCPeerConnectionIceEvent) {
    const candidate = event.candidate;
    if (!candidate?.candidate || !this.peerKey || !this.sink) return;
    const sealed = sealAddresses(candidate.candidate, this.peerKey);
    const next = new RTCIceCandidate({
      candidate: sealed,
      sdpMid: candidate.sdpMid,
      sdpMLineIndex: candidate.sdpMLineIndex,
      usernameFragment: candidate.usernameFragment,
    });
    this.sink({ candidate: next } as RTCPeerConnectionIceEvent);
  }

  private flush() {
    const waiting = this.queued.splice(0);
    for (const event of waiting) this.emit(event);
  }
  };
}

let SealedPeer: ReturnType<typeof defineSealedPeer> | null = null;

export function sealedPeerConnection() {
  if (!SealedPeer) SealedPeer = defineSealedPeer();
  return SealedPeer;
}
