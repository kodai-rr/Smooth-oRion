import { pushBounded } from "./ice-queue";
import { browserAddressKey, fromHex, openOwnAddresses, sealAddresses, toHex } from "./pqc-address";

const MARK = "a=orion-mlkem:";

function exportSdp(sdp: string, publicKey: Uint8Array) {
  const stripped = sdp.replace(/\r?\na=candidate:[^\r\n]*/g, "").replace(/\r?\na=orion-mlkem:[^\r\n]*/g, "");
  return `${stripped.replace(/\s+$/, "")}\r\n${MARK}${toHex(publicKey)}\r\n`;
}

const PUBLIC_KEY_BYTES = 1184;

export function remoteAddressKey(sdp: string) {
  return takeKey(sdp).publicKey;
}

function localPage() {
  if (typeof location === "undefined") return false;
  return location.hostname === "localhost" || location.hostname === "127.0.0.1" || location.hostname === "::1";
}

/** Chrome hides same-machine host addresses behind .local names that a second browser on this computer often cannot resolve. */
function reachableCandidate(candidate: string) {
  if (!localPage()) return candidate;
  return candidate.replace(/ (\S+\.local) (\d+) typ host/g, " 127.0.0.1 $2 typ host");
}

function takeKey(sdp: string) {
  const match = sdp.match(/a=orion-mlkem:([0-9a-f]+)/i);
  const clean = sdp.replace(/\r?\na=orion-mlkem:[^\r\n]*/g, "");
  if (!match) return { publicKey: null, sdp: clean };
  try {
    const publicKey = fromHex(match[1]);
    return { publicKey: publicKey.length === PUBLIC_KEY_BYTES ? publicKey : null, sdp: clean };
  } catch {
    return { publicKey: null, sdp: clean };
  }
}

function defineSealedPeer() {
  return class SealedPeerConnection extends RTCPeerConnection {
  private peerKey: Uint8Array | null = null;
  private decided = false;
  private closed = false;
  private listeners = new Set<(event: RTCPeerConnectionIceEvent) => void>();
  private queued: RTCPeerConnectionIceEvent[] = [];
  private readonly own = browserAddressKey();

  constructor(config?: RTCConfiguration) {
    super(config);
    const native = Object.getOwnPropertyDescriptor(RTCPeerConnection.prototype, "onicecandidate");
    const nativeLocal = Object.getOwnPropertyDescriptor(RTCPeerConnection.prototype, "localDescription");
    const add = this.addEventListener.bind(this);
    const remove = this.removeEventListener.bind(this);
    this.addEventListener = ((type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions) => {
      if (type === "icecandidate" && typeof listener === "function") {
        this.listeners.add(listener as (event: RTCPeerConnectionIceEvent) => void);
        native?.set?.call(this, (event: RTCPeerConnectionIceEvent) => this.onIce(event));
        return;
      }
      add(type, listener as EventListener, options);
    }) as RTCPeerConnection["addEventListener"];
    this.removeEventListener = ((type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions) => {
      if (type === "icecandidate" && typeof listener === "function") {
        this.listeners.delete(listener as (event: RTCPeerConnectionIceEvent) => void);
        return;
      }
      remove(type, listener as EventListener, options);
    }) as RTCPeerConnection["removeEventListener"];
    if (native?.set && native.get) {
      Object.defineProperty(this, "onicecandidate", {
        configurable: true,
        enumerable: true,
        get: () => this.listeners.values().next().value ?? null,
        set: (handler: ((event: RTCPeerConnectionIceEvent) => void) | null) => {
          this.listeners.clear();
          if (handler) this.listeners.add(handler);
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

  override close() {
    this.closed = true;
    this.queued = [];
    this.listeners.clear();
    super.close();
  }

  override async setRemoteDescription(description: RTCSessionDescriptionInit): Promise<void> {
    const parsed = takeKey(description?.sdp ?? "");
    if (!parsed.publicKey) {
      this.close();
      throw new Error("This peer has no ML-KEM key.");
    }
    this.peerKey = parsed.publicKey;
    this.decided = true;
    await super.setRemoteDescription({ ...description, sdp: reachableCandidate(parsed.sdp) });
    this.flush();
  }

  override async addIceCandidate(candidate: RTCIceCandidateInit | RTCIceCandidate | null): Promise<void> {
    if (!candidate || typeof candidate.candidate !== "string") {
      await super.addIceCandidate(candidate);
      return;
    }
    const opened = await openOwnAddresses(candidate.candidate);
    await super.addIceCandidate({ ...candidate, candidate: reachableCandidate(opened) });
  }

  private onIce(event: RTCPeerConnectionIceEvent) {
    if (this.closed) return;
    if (!event.candidate?.candidate) {
      this.emitRaw(event);
      return;
    }
    if (!this.decided) {
      pushBounded(this.queued, event);
      return;
    }
    if (!this.peerKey) {
      this.close();
      return;
    }
    this.emit(event);
  }

  private emitRaw(event: RTCPeerConnectionIceEvent) {
    for (const listener of this.listeners) listener(event);
  }

  private emit(event: RTCPeerConnectionIceEvent) {
    const candidate = event.candidate;
    if (!candidate?.candidate || !this.peerKey || this.listeners.size === 0) return;
    const sealed = sealAddresses(candidate.candidate, this.peerKey);
    const next = new RTCIceCandidate({
      candidate: sealed,
      sdpMid: candidate.sdpMid,
      sdpMLineIndex: candidate.sdpMLineIndex,
      usernameFragment: candidate.usernameFragment,
    });
    this.emitRaw({ candidate: next } as RTCPeerConnectionIceEvent);
  }

  private flush() {
    const waiting = this.queued.splice(0);
    for (const event of waiting) {
      if (this.peerKey) this.emit(event);
    }
  }
  };
}

let SealedPeer: ReturnType<typeof defineSealedPeer> | null = null;

export function sealedPeerConnection() {
  if (!SealedPeer) SealedPeer = defineSealedPeer();
  return SealedPeer;
}
