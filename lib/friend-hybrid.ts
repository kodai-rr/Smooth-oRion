import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { friendSharedBits } from "./chat-keep";
import { browserAddressKey, decapsulateFrom, encapsulateTo, toHex } from "./pqc-address";

type Side = { kem: string; ourSs?: Uint8Array; ourCt?: string; theirCt?: string };

const peers = new Map<string, Side>();
const INFO = new TextEncoder().encode("smooth-orion-friend-hybrid-v1");

function concat(left: Uint8Array, right: Uint8Array) {
  const out = new Uint8Array(left.length + right.length);
  out.set(left, 0);
  out.set(right, left.length);
  return out;
}

function lesser(left: Uint8Array, right: Uint8Array) {
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    const delta = (left[index] || 0) - (right[index] || 0);
    if (delta !== 0) return delta < 0;
  }
  return left.length <= right.length;
}

export function myKemHex() {
  return toHex(browserAddressKey().publicKey);
}

export function rememberPeerKem(peer: string, kem: string) {
  if (!peer || !/^[0-9a-f]+$/i.test(kem) || kem.length < 200) return;
  const row = peers.get(peer) || { kem };
  if (row.kem !== kem) {
    row.kem = kem;
    row.ourSs = undefined;
    row.ourCt = undefined;
  }
  peers.set(peer, row);
}

export function rememberTheirCt(peer: string, ct: string) {
  if (!peer || !/^[0-9a-f]+$/i.test(ct) || ct.length < 200) return;
  const row = peers.get(peer);
  if (!row) return;
  row.theirCt = ct;
}

export async function ourOffer(peer: string) {
  const row = peers.get(peer);
  if (!row?.kem) return null;
  if (row.ourCt && row.ourSs) return row.ourCt;
  const sealed = await encapsulateTo(row.kem);
  if (!sealed) return null;
  row.ourSs = sealed.ss;
  row.ourCt = sealed.ct;
  return sealed.ct;
}

/** P-256 alone is not enough. Both sides must also finish an ML-KEM exchange. */
export async function friendChannelBits(peer: string) {
  const classical = await friendSharedBits(peer);
  const row = peers.get(peer);
  if (!classical || !row?.ourSs || !row.theirCt) return null;
  const theirs = await decapsulateFrom(row.theirCt);
  if (!theirs) return null;
  try {
    const secrets = lesser(row.ourSs, theirs) ? concat(row.ourSs, theirs) : concat(theirs, row.ourSs);
    const mixed = hkdf(sha256, concat(new Uint8Array(classical), secrets), new Uint8Array(32), INFO, 32);
    const copy = new Uint8Array(mixed.byteLength);
    copy.set(mixed);
    return copy.buffer;
  } finally {
    theirs.fill(0);
  }
}
