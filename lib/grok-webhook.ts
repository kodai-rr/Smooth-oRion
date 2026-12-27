import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

export type GrokSend = {
  kind: "draft" | "summary" | "task" | "test";
  title: string;
  text: string;
};

const BLOCKED_HOST = /(^|\.)(localhost|local|internal|lan|home|corp)$/i;

export function webhookUrl(value: string) {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 500) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  if (url.port && url.port !== "443") return null;
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!host || isIP(host) || host.includes(":")) return null;
  if (!host.includes(".") || BLOCKED_HOST.test(host)) return null;
  if (url.pathname === "/" || url.pathname.length < 2) return null;
  url.hash = "";
  return url.toString();
}

export function webhookToken(value: string) {
  const trimmed = value.trim();
  if (trimmed.length < 8 || trimmed.length > 400) return null;
  if (/[\u0000-\u001f\s]/.test(trimmed)) return null;
  return trimmed;
}

export function grokPayload(input: GrokSend) {
  const text = input.text.replace(/\s+/g, " ").trim().slice(0, 8000);
  const title = input.title.replace(/\s+/g, " ").trim().slice(0, 180);
  return {
    source: "smooth-orion",
    kind: input.kind,
    title: title || "Smooth Orion",
    text,
  };
}

export async function assertPublicWebhook(urlText: string) {
  const safe = webhookUrl(urlText);
  if (!safe) throw new Error("Use the HTTPS webhook URL from the Grok Bot routine. IP addresses are not accepted.");
  const host = new URL(safe).hostname;
  const records = await lookup(host, { all: true });
  if (!records.length) throw new Error("That webhook host could not be resolved.");
  for (const record of records) {
    if (privateAddress(record.address)) {
      throw new Error("That webhook host resolves to a private address.");
    }
  }
  return safe;
}

export async function postGrokWebhook(urlText: string, token: string, payload: ReturnType<typeof grokPayload>) {
  const safe = await assertPublicWebhook(urlText);
  const key = webhookToken(token);
  if (!key) throw new Error("Save the routine bearer token before sending.");
  if (!payload.text) throw new Error("Write something before sending it to Grok Bot.");
  const response = await fetch(safe, {
    method: "POST",
    redirect: "error",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(12_000),
  });
  const body = await response.json().catch(() => null) as { success?: boolean; error?: string; message?: string } | null;
  if (response.status !== 200 || body?.success === false) {
    const detail = body?.error || body?.message || `Grok Bot returned ${response.status}.`;
    throw new Error(detail);
  }
  return { ok: true as const, status: response.status };
}

function privateAddress(address: string) {
  if (address === "::1" || address === "127.0.0.1") return true;
  if (address.startsWith("10.") || address.startsWith("127.") || address.startsWith("192.168.") || address.startsWith("169.254.")) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(address)) return true;
  if (address.startsWith("fc") || address.startsWith("fd") || address.startsWith("fe80:")) return true;
  return false;
}
