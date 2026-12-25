/** Follow the signaling sockets for the path in use. A socket that never opens is a dead relay. */
export function watchRelaySockets(urls: string[], onChange: (open: boolean) => void, timeoutMs = 7000) {
  if (typeof WebSocket === "undefined" || urls.length === 0) {
    onChange(false);
    return () => {};
  }
  let stopped = false;
  const sockets: WebSocket[] = [];
  const report = () => {
    if (stopped) return;
    const open = sockets.some((socket) => socket.readyState === WebSocket.OPEN);
    const pending = sockets.some((socket) => socket.readyState === WebSocket.CONNECTING);
    if (open) onChange(true);
    else if (!pending) onChange(false);
  };
  const timer = setTimeout(() => {
    if (stopped) return;
    if (!sockets.some((socket) => socket.readyState === WebSocket.OPEN)) onChange(false);
  }, timeoutMs);
  for (const url of urls) {
    try {
      const socket = new WebSocket(url);
      sockets.push(socket);
      socket.addEventListener("open", report);
      socket.addEventListener("close", report);
      socket.addEventListener("error", () => socket.close());
    } catch {
      // A relay address that cannot be opened is not a usable relay.
    }
  }
  if (sockets.length === 0) onChange(false);
  return () => {
    stopped = true;
    clearTimeout(timer);
    for (const socket of sockets) socket.close();
  };
}
