import { activateStoredRelay, createStoredRelay, deactivateStoredRelay, deleteStoredRelay, renameStoredRelay, storedRelayViews } from "@/lib/relay-access";
import { localRelayStatus, startLocalSignal, stopLocalSignal } from "@/lib/local-signal-server";
import { personalRelayStatus, startPersonalRelay, stopPersonalRelay } from "@/lib/personal-relay";
import { localHost } from "@/lib/security";
import { NextResponse } from "next/server";

function samePage(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === (request.headers.get("host") || "");
  } catch {
    return false;
  }
}

export const dynamic = "force-dynamic";

function payload() {
  return {
    relays: storedRelayViews(),
    local: localRelayStatus(),
    personal: personalRelayStatus(),
  };
}

export function GET(request: Request) {
  if (!localHost(request)) return NextResponse.json({ error: "Stored relays stay on this computer." }, { status: 403 });
  return NextResponse.json(payload(), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  if (!localHost(request)) return NextResponse.json({ error: "Stored relays stay on this computer." }, { status: 403 });
  if (!samePage(request)) return NextResponse.json({ error: "That request was refused." }, { status: 403 });
  const body = await request.json().catch(() => ({})) as { create?: string; activate?: string; deactivate?: string; delete?: string; rename?: string; name?: string };
  if (body.create === "personal" || body.create === "local") {
    const created = createStoredRelay(body.create);
    if (created.kind === "local") {
      await stopLocalSignal();
      startLocalSignal();
    } else {
      await stopPersonalRelay();
      await startPersonalRelay();
    }
    return NextResponse.json({ ...payload(), created: created.id }, { headers: { "Cache-Control": "no-store" } });
  }
  if (typeof body.activate === "string" && body.activate) {
    const relay = activateStoredRelay(body.activate);
    if (!relay) return NextResponse.json({ error: "That stored relay is gone." }, { status: 404 });
    if (relay.kind === "local") {
      await stopLocalSignal();
      startLocalSignal();
    } else {
      await stopPersonalRelay();
      await startPersonalRelay();
    }
    return NextResponse.json(payload(), { headers: { "Cache-Control": "no-store" } });
  }
  if (typeof body.deactivate === "string" && body.deactivate) {
    const before = storedRelayViews().find((item) => item.id === body.deactivate);
    const relay = deactivateStoredRelay(body.deactivate);
    if (!relay || !before) return NextResponse.json({ error: "That stored relay is gone." }, { status: 404 });
    if (before.active && relay.kind === "local") await stopLocalSignal();
    if (before.active && relay.kind === "personal") await stopPersonalRelay();
    return NextResponse.json(payload(), { headers: { "Cache-Control": "no-store" } });
  }
  if (typeof body.rename === "string" && body.rename) {
    const relay = renameStoredRelay(body.rename, typeof body.name === "string" ? body.name : "");
    if (!relay) return NextResponse.json({ error: "That relay name was not saved." }, { status: 400 });
    return NextResponse.json(payload(), { headers: { "Cache-Control": "no-store" } });
  }
  if (typeof body.delete === "string" && body.delete) {
    const relay = deleteStoredRelay(body.delete);
    if (!relay) return NextResponse.json({ error: "That stored relay is gone." }, { status: 404 });
    if (relay.active && relay.kind === "local") await stopLocalSignal();
    if (relay.active && relay.kind === "personal") await stopPersonalRelay();
    return NextResponse.json(payload(), { headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.json(payload(), { headers: { "Cache-Control": "no-store" } });
}
