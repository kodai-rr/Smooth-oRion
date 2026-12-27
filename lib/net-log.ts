import { lookup } from "node:dns/promises";
import { redactText, redactUrl, traceSummary, type NetTrace } from "./net-trace";

const LIMIT = 300;
const traces: NetTrace[] = [];
let wrapped = false;

export function recentTraces() {
  return traces.slice();
}

export function noteTrace(input: Omit<NetTrace, "id" | "summary"> & { summary?: string }) {
  const trace: NetTrace = {
    ...input,
    id: `${input.at}-${traces.length}-${Math.random().toString(16).slice(2, 8)}`,
    host: input.host.slice(0, 120),
    ip: input.ip.slice(0, 64),
    route: redactText(input.route).slice(0, 180),
    summary: redactText(input.summary || traceSummary(input)),
  };
  traces.push(trace);
  if (traces.length > LIMIT) traces.splice(0, traces.length - LIMIT);
  return trace;
}

export function installOutboundTrace() {
  if (wrapped || typeof globalThis.fetch !== "function") return;
  wrapped = true;
  const original = globalThis.fetch.bind(globalThis);
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const started = Date.now();
    const href = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method || (typeof input === "object" && "method" in input ? input.method : "GET") || "GET").toUpperCase();
    const place = redactUrl(href);
    if (!place.host || place.host === "127.0.0.1" || place.host === "localhost") {
      return original(input, init);
    }
    const ipTask = lookup(place.host).then((found) => found.address).catch(() => "");
    try {
      const response = await original(input, init);
      const ip = await ipTask;
      noteTrace({
        at: Date.now(),
        dir: "out",
        category: "http",
        method,
        host: place.host,
        ip,
        route: place.route,
        status: response.status,
        ms: Date.now() - started,
      });
      return response;
    } catch (error) {
      const ip = await ipTask;
      noteTrace({
        at: Date.now(),
        dir: "out",
        category: "http",
        method,
        host: place.host,
        ip,
        route: place.route,
        status: 0,
        ms: Date.now() - started,
        summary: error instanceof Error ? error.message : "Request failed",
      });
      throw error;
    }
  };
}
