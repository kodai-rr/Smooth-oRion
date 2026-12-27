export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { installOutboundTrace } = await import("./lib/net-log");
    installOutboundTrace();
    const { bootRelays } = await import("./lib/relay-access");
    const { startLocalSignal } = await import("./lib/local-signal-server");
    const { startPersonalRelay } = await import("./lib/personal-relay");
    const boot = bootRelays();
    if (boot.local) startLocalSignal();
    if (boot.personal) void startPersonalRelay();
    const { access } = await import("node:fs/promises");
    const { spawn } = await import("node:child_process");
    const { join } = await import("node:path");
    const worker = join(process.cwd(), "public", "speech-worker.js");
    try {
      await access(worker);
    } catch {
      spawn(process.execPath, ["scripts/build-speech-worker.mjs"], { cwd: process.cwd(), stdio: "ignore" });
    }
  }
}
