export type NetTrace = {
  id: string;
  at: number;
  dir: "in" | "out";
  category: "http" | "peer" | "relay";
  method: string;
  host: string;
  ip: string;
  route: string;
  status: number;
  ms: number;
  summary: string;
};

const SECRET_QUERY = /^(?:access_token|refresh_token|client_secret|code|token|key|authorization|password|secret)$/i;

export function redactUrl(value: string) {
  try {
    const url = new URL(value, "http://local.invalid");
    for (const name of [...url.searchParams.keys()]) {
      if (SECRET_QUERY.test(name)) url.searchParams.set(name, "[redacted]");
    }
    url.username = "";
    url.password = "";
    const path = `${url.pathname}${url.search}`;
    return { host: url.hostname === "local.invalid" ? "" : url.hostname, route: path.slice(0, 180) };
  } catch {
    return { host: "", route: value.replace(/([?&](?:access_token|refresh_token|client_secret|code|token|key|password|secret)=)[^&]*/gi, "$1[redacted]").slice(0, 180) };
  }
}

export function redactText(value: string) {
  return value
    .replace(/(authorization|bearer)\s*[:=]\s*.+/gi, "$1 [redacted]")
    .replace(/(token|secret|password|api[_-]?key)\s*[:=]\s*\S+/gi, "$1 [redacted]")
    .replace(/Bearer\s+\S+/gi, "Bearer [redacted]")
    .slice(0, 240);
}

export function traceSummary(trace: Pick<NetTrace, "method" | "host" | "route" | "status" | "ms" | "ip">) {
  const where = trace.host || "local";
  const ip = trace.ip ? ` · ${trace.ip}` : "";
  return redactText(`${trace.method} ${where}${trace.route} → ${trace.status || "—"} · ${trace.ms} ms${ip}`);
}

export function tracesToCsv(rows: NetTrace[]) {
  const header = ["time", "direction", "category", "method", "host", "ip", "route", "status", "ms", "summary"];
  const lines = rows.map((row) => [
    new Date(row.at).toISOString(),
    row.dir,
    row.category,
    row.method,
    row.host,
    row.ip,
    row.route,
    String(row.status),
    String(row.ms),
    row.summary,
  ].map(csvCell).join(","));
  return [header.join(","), ...lines].join("\n");
}

function csvCell(value: string) {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}
