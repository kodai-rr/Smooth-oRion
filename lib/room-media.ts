export type RoomFileKind = "photo" | "voice" | "file";

const LIMITS: Record<RoomFileKind, number> = {
  photo: 700_000,
  voice: 2_000_000,
  file: 2_000_000,
};

const REJECT = "Corrupt file rejected.";

export type RoomFileCheck = { ok: true; mime: string } | { ok: false; reason: string };

function ascii(bytes: Uint8Array, start: number, length: number) {
  let text = "";
  for (let index = 0; index < length && start + index < bytes.length; index += 1) text += String.fromCharCode(bytes[start + index]);
  return text;
}

export function roomBlobType(name: string, mime: string) {
  if (/\.webm$/i.test(name)) return "video/webm";
  if (/\.mp4$/i.test(name)) return "video/mp4";
  return mime;
}

export function attachName(value: string) {
  const base = (value.split(/[/\\]/).pop() || "file").replace(/[^\w. -]+/g, "").trim().slice(0, 80);
  return base || "file";
}

export function encodeWav(samples: Float32Array, sampleRate: number) {
  const rate = sampleRate >= 8000 && sampleRate <= 48000 ? Math.round(sampleRate) : 16000;
  const maxSamples = Math.floor((LIMITS.voice - 44) / 2);
  const count = Math.min(samples.length, maxSamples);
  const bytes = new Uint8Array(44 + count * 2);
  const view = new DataView(bytes.buffer);
  const write = (offset: number, text: string) => {
    for (let index = 0; index < text.length; index += 1) bytes[offset + index] = text.charCodeAt(index);
  };
  write(0, "RIFF");
  view.setUint32(4, bytes.length - 8, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, count * 2, true);
  for (let index = 0; index < count; index += 1) {
    const sample = Math.max(-1, Math.min(1, samples[index] || 0));
    view.setInt16(44 + index * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }
  return bytes;
}

function jpegPhoto(bytes: Uint8Array) {
  return bytes.length >= 12
    && bytes[0] === 0xff
    && bytes[1] === 0xd8
    && bytes[2] === 0xff
    && bytes[bytes.length - 2] === 0xff
    && bytes[bytes.length - 1] === 0xd9;
}

function wavVoice(bytes: Uint8Array) {
  if (bytes.length < 46 || ascii(bytes, 0, 4) !== "RIFF" || ascii(bytes, 8, 4) !== "WAVE") return false;
  if (ascii(bytes, 12, 4) !== "fmt " || ascii(bytes, 36, 4) !== "data") return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const format = view.getUint32(16, true);
  const audio = view.getUint16(20, true);
  const channels = view.getUint16(22, true);
  const rate = view.getUint32(24, true);
  const byteRate = view.getUint32(28, true);
  const align = view.getUint16(32, true);
  const bits = view.getUint16(34, true);
  const data = view.getUint32(40, true);
  const seconds = data / 2 / rate;
  return format === 16
    && audio === 1
    && channels === 1
    && bits === 16
    && align === 2
    && rate >= 8000
    && rate <= 48000
    && byteRate === rate * 2
    && data === bytes.length - 44
    && data % 2 === 0
    && seconds >= 0.2
    && seconds <= 20;
}

export function inspectRoomFile(bytes: Uint8Array, kind: string): RoomFileCheck {
  if (kind !== "photo" && kind !== "voice" && kind !== "file") return { ok: false, reason: REJECT };
  if (bytes.length < 1 || bytes.length > LIMITS[kind]) {
    return { ok: false, reason: bytes.length > LIMITS[kind] ? "That file is too large for the room." : REJECT };
  }
  if (kind === "photo") return jpegPhoto(bytes) ? { ok: true, mime: "image/jpeg" } : { ok: false, reason: REJECT };
  if (kind === "voice") return wavVoice(bytes) ? { ok: true, mime: "audio/wav" } : { ok: false, reason: REJECT };
  return { ok: true, mime: "application/octet-stream" };
}

export async function filePlays(bytes: Uint8Array, mime: string) {
  const body = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  if (mime === "application/octet-stream") return bytes.length > 0;
  const blob = new Blob([body], { type: mime });
  if (mime === "audio/wav") {
    const url = URL.createObjectURL(blob);
    try {
      const audio = document.createElement("audio");
      return await new Promise<boolean>((resolve) => {
        audio.onloadedmetadata = () => resolve(Number.isFinite(audio.duration) && audio.duration >= 0.2);
        audio.onerror = () => resolve(false);
        audio.src = url;
      });
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  try {
    const bitmap = await createImageBitmap(blob);
    const ok = bitmap.width > 0 && bitmap.height > 0;
    bitmap.close();
    return ok;
  } catch {
    return false;
  }
}
