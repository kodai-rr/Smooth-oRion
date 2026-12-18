export function captionMime() {
  if (typeof MediaRecorder === "undefined") return "";
  if (MediaRecorder.isTypeSupported("audio/webm;codecs=opus")) return "audio/webm;codecs=opus";
  if (MediaRecorder.isTypeSupported("audio/webm")) return "audio/webm";
  if (MediaRecorder.isTypeSupported("audio/mp4")) return "audio/mp4";
  return "";
}

export function clipName(mime: string) {
  if (mime.includes("mp4")) return "clip.m4a";
  if (mime.includes("ogg")) return "clip.ogg";
  return "clip.webm";
}

export function liveAudio(node: HTMLMediaElement) {
  const media = node as HTMLMediaElement & { captureStream?: () => MediaStream; mozCaptureStream?: () => MediaStream };
  const capture = media.captureStream || media.mozCaptureStream;
  if (!capture) return null;
  try {
    const stream = capture.call(node);
    stream.getVideoTracks().forEach((track) => track.stop());
    const tracks = stream.getAudioTracks();
    if (!tracks.length) return null;
    return new MediaStream(tracks);
  } catch {
    return null;
  }
}

export function releaseAudio(stream: MediaStream | null) {
  stream?.getTracks().forEach((track) => {
    try { track.stop(); } catch { /* The tap is already closed. */ }
  });
}

export function recordClip(stream: MediaStream, mime: string, ms: number, signal: AbortSignal, bits = 12000) {
  return new Promise<Blob | null>((resolve) => {
    if (signal.aborted) {
      resolve(null);
      return;
    }
    let rec: MediaRecorder;
    try {
      rec = new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: bits });
    } catch {
      resolve(null);
      return;
    }
    const parts: Blob[] = [];
    let settled = false;
    const finish = (blob: Blob | null) => {
      if (settled) return;
      settled = true;
      resolve(blob);
    };
    rec.ondataavailable = (event) => {
      if (event.data.size) parts.push(event.data);
    };
    rec.onstop = () => finish(parts.length ? new Blob(parts, { type: mime.split(";")[0] }) : null);
    rec.onerror = () => finish(null);
    const timer = window.setTimeout(() => {
      if (rec.state === "recording") rec.stop();
    }, ms);
    signal.addEventListener("abort", () => {
      window.clearTimeout(timer);
      if (rec.state === "recording") rec.stop();
      else finish(null);
    }, { once: true });
    try {
      rec.start();
    } catch {
      window.clearTimeout(timer);
      finish(null);
    }
  });
}

export function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const timer = window.setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      window.clearTimeout(timer);
      resolve();
    }, { once: true });
  });
}
