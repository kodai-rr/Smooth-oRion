export type RoomFileKind = "picture" | "sticker" | "gif" | "video";

const LIMITS: Record<RoomFileKind, number> = {
  picture: 700_000,
  sticker: 200_000,
  gif: 1_200_000,
  video: 2_500_000,
};

const REJECT = "Corrupt file rejected.";

export type RoomFileCheck = { ok: true; mime: string } | { ok: false; reason: string };

function ascii(bytes: Uint8Array, start: number, length: number) {
  let text = "";
  for (let index = 0; index < length && start + index < bytes.length; index += 1) text += String.fromCharCode(bytes[start + index]);
  return text;
}

function sniff(bytes: Uint8Array) {
  if (ascii(bytes, 0, 8) === "\x89PNG\r\n\x1a\n") return "image/png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") return "image/webp";
  if (ascii(bytes, 0, 6) === "GIF87a" || ascii(bytes, 0, 6) === "GIF89a") return "image/gif";
  if (ascii(bytes, 4, 4) === "ftyp") return "video/mp4";
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return "video/webm";
  return "";
}

function skipBlocks(bytes: Uint8Array, index: number) {
  let cursor = index;
  while (cursor < bytes.length) {
    const size = bytes[cursor];
    cursor += 1;
    if (size === 0) return cursor;
    cursor += size;
    if (cursor > bytes.length) return -1;
  }
  return -1;
}

function gifIntact(bytes: Uint8Array) {
  if (bytes.length < 13) return false;
  let cursor = 13;
  if (bytes[10] & 0x80) cursor += 3 * (2 << (bytes[10] & 0x07));
  if (cursor > bytes.length) return false;
  let trailer = false;
  while (cursor < bytes.length) {
    const mark = bytes[cursor];
    if (mark === 0x3b) {
      trailer = true;
      cursor += 1;
      break;
    }
    if (mark === 0x21) {
      if (cursor + 2 >= bytes.length) return false;
      cursor += 2;
      cursor = skipBlocks(bytes, cursor);
      if (cursor < 0) return false;
      continue;
    }
    if (mark === 0x2c) {
      if (cursor + 10 >= bytes.length) return false;
      const packed = bytes[cursor + 9];
      cursor += 10;
      if (packed & 0x80) cursor += 3 * (2 << (packed & 0x07));
      if (cursor >= bytes.length) return false;
      cursor += 1;
      cursor = skipBlocks(bytes, cursor);
      if (cursor < 0) return false;
      continue;
    }
    return false;
  }
  return trailer && cursor === bytes.length;
}

function crc32(bytes: Uint8Array, start: number, length: number) {
  let crc = 0xffffffff;
  for (let index = 0; index < length; index += 1) {
    crc ^= bytes[start + index];
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngIntact(bytes: Uint8Array) {
  let cursor = 8;
  let ended = false;
  while (cursor + 12 <= bytes.length) {
    const length = (bytes[cursor] << 24) + (bytes[cursor + 1] << 16) + (bytes[cursor + 2] << 8) + bytes[cursor + 3];
    if (length < 0 || cursor + 12 + length > bytes.length) return false;
    const type = ascii(bytes, cursor + 4, 4);
    const expect = crc32(bytes, cursor + 4, 4 + length);
    const got = ((bytes[cursor + 8 + length] << 24) + (bytes[cursor + 9 + length] << 16) + (bytes[cursor + 10 + length] << 8) + bytes[cursor + 11 + length]) >>> 0;
    if (expect !== got) return false;
    cursor += 12 + length;
    if (type === "IEND") {
      ended = true;
      break;
    }
  }
  return ended && cursor === bytes.length;
}

function intact(bytes: Uint8Array, mime: string) {
  if (mime === "image/png") return pngIntact(bytes);
  if (mime === "image/jpeg") {
    return bytes[bytes.length - 2] === 0xff && bytes[bytes.length - 1] === 0xd9;
  }
  if (mime === "image/webp") {
    const size = bytes[4] + (bytes[5] << 8) + (bytes[6] << 16) + (bytes[7] << 24);
    return size === bytes.length - 8;
  }
  if (mime === "image/gif") return gifIntact(bytes);
  if (mime === "video/mp4") {
    const size = (bytes[0] << 24) + (bytes[1] << 16) + (bytes[2] << 8) + bytes[3];
    return size >= 16 && size <= bytes.length;
  }
  if (mime === "video/webm") return bytes.length > 32;
  return false;
}

function allowed(kind: RoomFileKind, mime: string) {
  if (kind === "gif") return mime === "image/gif";
  if (kind === "video") return mime === "video/mp4" || mime === "video/webm";
  if (kind === "picture") return mime === "image/png" || mime === "image/jpeg" || mime === "image/webp";
  return mime === "image/png" || mime === "image/webp" || mime === "image/gif";
}

export function inspectRoomFile(bytes: Uint8Array, kind: RoomFileKind): RoomFileCheck {
  if (bytes.length < 12 || bytes.length > LIMITS[kind]) {
    return { ok: false, reason: bytes.length > LIMITS[kind] ? "That file is too large for the room." : REJECT };
  }
  const mime = sniff(bytes);
  if (!mime || !allowed(kind, mime) || !intact(bytes, mime)) return { ok: false, reason: REJECT };
  return { ok: true, mime };
}

export async function filePlays(bytes: Uint8Array, mime: string) {
  const body = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const blob = new Blob([body], { type: mime });
  if (mime.startsWith("video/")) {
    const url = URL.createObjectURL(blob);
    try {
      const video = document.createElement("video");
      video.preload = "metadata";
      const ok = await new Promise<boolean>((resolve) => {
        const finish = (pass: boolean) => resolve(pass);
        video.onloadedmetadata = () => finish(video.videoWidth > 0 && video.videoHeight > 0);
        video.onerror = () => finish(false);
        video.src = url;
      });
      return ok;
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
