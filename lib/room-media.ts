export type RoomFileKind = "photo" | "voice" | "file";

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
  const count = samples.length;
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

function pngPhoto(bytes: Uint8Array) {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  return bytes.length >= 24 && signature.every((byte, index) => bytes[index] === byte);
}

function gifPhoto(bytes: Uint8Array) {
  const head = ascii(bytes, 0, 6);
  return bytes.length >= 10 && (head === "GIF87a" || head === "GIF89a");
}

function webmClip(bytes: Uint8Array) {
  return bytes.length >= 16 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
}

function mp4Clip(bytes: Uint8Array) {
  return bytes.length >= 12 && ascii(bytes, 4, 4) === "ftyp";
}

export function readFileToken(text: string) {
  const match = text.trim().match(/(?:^|\s)file:([a-f0-9]{16}):(photo|voice|file)(?::([a-f0-9]{64}))?$/);
  if (!match) return null;
  return { id: match[1], kind: match[2] as RoomFileKind, hash: match[3] || "" };
}

export function fileCaption(text: string) {
  if (!readFileToken(text)) return text.trim();
  return text.trim().replace(/(?:^|\s)file:[a-f0-9]{16}:(?:photo|voice|file)(?::[a-f0-9]{64})?$/, "").trim();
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
  if (bytes.length < 1) return { ok: false, reason: REJECT };
  if (kind === "photo") {
    if (jpegPhoto(bytes)) return { ok: true, mime: "image/jpeg" };
    if (pngPhoto(bytes)) return { ok: true, mime: "image/png" };
    if (gifPhoto(bytes)) return { ok: true, mime: "image/gif" };
    return { ok: false, reason: REJECT };
  }
  if (kind === "voice") return wavVoice(bytes) ? { ok: true, mime: "audio/wav" } : { ok: false, reason: REJECT };
  if (jpegPhoto(bytes)) return { ok: true, mime: "image/jpeg" };
  if (pngPhoto(bytes)) return { ok: true, mime: "image/png" };
  if (gifPhoto(bytes)) return { ok: true, mime: "image/gif" };
  if (webmClip(bytes)) return { ok: true, mime: "video/webm" };
  if (mp4Clip(bytes)) return { ok: true, mime: "video/mp4" };
  return { ok: true, mime: "application/octet-stream" };
}

export async function filePlays(bytes: Uint8Array, mime: string) {
  const body = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  if (mime === "application/octet-stream") return bytes.length > 0;
  const blob = new Blob([body], { type: mime });
  if (mime.startsWith("video/")) {
    if (typeof document === "undefined") return true;
    const url = URL.createObjectURL(blob);
    try {
      const video = document.createElement("video");
      return await new Promise<boolean>((resolve) => {
        let settled = false;
        const finish = (ok: boolean) => {
          if (settled) return;
          settled = true;
          resolve(ok);
        };
        const timer = setTimeout(() => finish(false), 4000);
        video.onloadedmetadata = () => {
          clearTimeout(timer);
          finish(video.videoWidth > 0 && video.videoHeight > 0);
        };
        video.onerror = () => {
          clearTimeout(timer);
          finish(false);
        };
        video.preload = "metadata";
        video.muted = true;
        video.src = url;
      });
    } finally {
      URL.revokeObjectURL(url);
    }
  }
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
