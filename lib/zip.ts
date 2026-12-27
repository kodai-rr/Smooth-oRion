export async function unzipFirst(buffer: Uint8Array): Promise<string> {
  if (buffer.byteLength < 30) throw new Error("Not a zip");
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  if (view.getUint32(0, true) !== 0x04034b50) throw new Error("Not a zip");

  const method = view.getUint16(8, true);
  const compressed = view.getUint32(18, true);
  const start = 30 + view.getUint16(26, true) + view.getUint16(28, true);
  if (start + compressed > buffer.byteLength) throw new Error("Invalid zip");
  const payload = buffer.subarray(start, start + compressed);

  if (method === 0) return new TextDecoder().decode(payload);
  if (method !== 8) throw new Error("Unsupported zip method");

  const stream = new Blob([new Uint8Array(payload)]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Response(stream).text();
}
