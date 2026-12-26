function concat(parts: Uint8Array[]) {
  const size = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

function jpegClean(bytes: Uint8Array) {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return bytes;
  const parts: Uint8Array[] = [bytes.subarray(0, 2)];
  let at = 2;
  while (at + 1 < bytes.length) {
    if (bytes[at] !== 0xff) {
      parts.push(bytes.subarray(at));
      break;
    }
    const marker = bytes[at + 1];
    if (marker === 0xda) {
      parts.push(bytes.subarray(at));
      break;
    }
    if (marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      parts.push(bytes.subarray(at, at + 2));
      at += 2;
      continue;
    }
    if (at + 3 >= bytes.length) return bytes;
    const size = (bytes[at + 2] << 8) | bytes[at + 3];
    if (size < 2 || at + 2 + size > bytes.length) return bytes;
    const drop = marker === 0xe1 || marker === 0xed || marker === 0xfe;
    if (!drop) parts.push(bytes.subarray(at, at + 2 + size));
    at += 2 + size;
  }
  return concat(parts);
}

function pngClean(bytes: Uint8Array) {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < 24 || !signature.every((byte, index) => bytes[index] === byte)) return bytes;
  const parts: Uint8Array[] = [bytes.subarray(0, 8)];
  let at = 8;
  const drop = new Set(["tEXt", "zTXt", "iTXt", "eXIf", "tIME"]);
  while (at + 12 <= bytes.length) {
    const size = ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0;
    const type = String.fromCharCode(bytes[at + 4], bytes[at + 5], bytes[at + 6], bytes[at + 7]);
    const end = at + 12 + size;
    if (end > bytes.length) return bytes;
    if (!drop.has(type)) parts.push(bytes.subarray(at, end));
    at = end;
    if (type === "IEND") break;
  }
  return concat(parts);
}

function gifClean(bytes: Uint8Array) {
  if (bytes.length < 13) return bytes;
  const head = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3], bytes[4], bytes[5]);
  if (head !== "GIF87a" && head !== "GIF89a") return bytes;
  const packed = bytes[10];
  let at = 13;
  if (packed & 0x80) at += 3 * (2 << (packed & 7));
  if (at > bytes.length) return bytes;
  const parts: Uint8Array[] = [bytes.subarray(0, at)];
  const skipSub = (start: number) => {
    let cursor = start;
    while (cursor < bytes.length) {
      const size = bytes[cursor];
      cursor += 1;
      if (size === 0) return cursor;
      cursor += size;
    }
    return bytes.length;
  };
  while (at < bytes.length) {
    const tag = bytes[at];
    if (tag === 0x3b) {
      parts.push(bytes.subarray(at, at + 1));
      break;
    }
    if (tag === 0x2c) {
      if (at + 10 > bytes.length) return bytes;
      const local = bytes[at + 9];
      let next = at + 10;
      if (local & 0x80) next += 3 * (2 << (local & 7));
      next += 1;
      next = skipSub(next);
      parts.push(bytes.subarray(at, next));
      at = next;
      continue;
    }
    if (tag === 0x21) {
      if (at + 2 > bytes.length) return bytes;
      const label = bytes[at + 1];
      const next = skipSub(at + 2);
      const keepApp = label === 0xff && String.fromCharCode(...bytes.subarray(at + 3, at + 14)).startsWith("NETSCAPE2.0");
      if (label === 0xf9 || keepApp) parts.push(bytes.subarray(at, next));
      at = next;
      continue;
    }
    return bytes;
  }
  return concat(parts);
}

function boxType(bytes: Uint8Array, at: number) {
  return String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);
}

function mp4Clean(bytes: Uint8Array, start = 0, end = bytes.length): Uint8Array {
  const parts: Uint8Array[] = [];
  let at = start;
  const drop = new Set(["meta", "udta", "uuid"]);
  const nest = new Set(["moov", "trak", "mdia", "minf", "stbl", "edts"]);
  while (at + 8 <= end) {
    let size = ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0;
    const type = boxType(bytes, at + 4);
    let header = 8;
    if (size === 1) {
      if (at + 16 > end) return bytes.subarray(start, end);
      size = bytes[at + 8] * 2 ** 56 + bytes[at + 9] * 2 ** 48 + bytes[at + 10] * 2 ** 40 + bytes[at + 11] * 2 ** 32 + ((bytes[at + 12] << 24) | (bytes[at + 13] << 16) | (bytes[at + 14] << 8) | bytes[at + 15]) >>> 0;
      header = 16;
    }
    if (size === 0) size = end - at;
    if (size < header || at + size > end) return bytes.subarray(start, end);
    if (!drop.has(type)) {
      if (nest.has(type)) {
        const inner = mp4Clean(bytes, at + header, at + size);
        const next = new Uint8Array(header + inner.length);
        next.set(bytes.subarray(at, at + header), 0);
        const written = inner.length + header;
        next[0] = (written >>> 24) & 255;
        next[1] = (written >>> 16) & 255;
        next[2] = (written >>> 8) & 255;
        next[3] = written & 255;
        next.set(inner, header);
        parts.push(next);
      } else {
        parts.push(bytes.subarray(at, at + size));
      }
    }
    at += size;
  }
  return concat(parts);
}

function readVint(bytes: Uint8Array, at: number) {
  if (at >= bytes.length) return null;
  const first = bytes[at];
  let width = 1;
  let mask = 0x80;
  while (width <= 8 && (first & mask) === 0) {
    width += 1;
    mask >>= 1;
  }
  if (width > 8 || at + width > bytes.length) return null;
  let value = first & (mask - 1);
  for (let index = 1; index < width; index += 1) value = (value << 8) | bytes[at + index];
  return { width, value };
}

function webmClean(bytes: Uint8Array) {
  if (bytes.length < 4 || bytes[0] !== 0x1a || bytes[1] !== 0x45 || bytes[2] !== 0xdf || bytes[3] !== 0xa3) return bytes;
  const parts: Uint8Array[] = [];
  let at = 0;
  while (at < bytes.length) {
    const id = readVint(bytes, at);
    if (!id) return bytes;
    const size = readVint(bytes, at + id.width);
    if (!size) return bytes;
    const start = at;
    const body = at + id.width + size.width;
    const next = size.value === 0x1fffffffffffff ? bytes.length : body + size.value;
    if (next > bytes.length || next <= start) return bytes;
    const tag = bytes.subarray(at, at + id.width);
    const isTags = tag.length === 4 && tag[0] === 0x12 && tag[1] === 0x54 && tag[2] === 0xc3 && tag[3] === 0x67;
    if (!isTags) parts.push(bytes.subarray(start, next));
    at = next;
  }
  return parts.length ? concat(parts) : bytes;
}

export function stripMediaMetadata(bytes: Uint8Array, mime: string): Uint8Array<ArrayBuffer> {
  const cleaned = mime === "image/jpeg" ? jpegClean(bytes)
    : mime === "image/png" ? pngClean(bytes)
    : mime === "image/gif" ? gifClean(bytes)
    : mime === "video/mp4" ? mp4Clean(bytes)
    : mime === "video/webm" ? webmClean(bytes)
    : bytes;
  const copy = new Uint8Array(cleaned.byteLength);
  copy.set(cleaned);
  return copy;
}
