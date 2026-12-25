import { dropIdleLocalPeople, dropLocalPeople, dropLocalPerson, localRelayStatus, pauseLocalSignal, revokeLocalSignal, startLocalSignal, stopLocalSignal } from "@/lib/local-signal-server";
import { ensureActiveRelay, setAutoConnect } from "@/lib/relay-access";
import { NextResponse } from "next/server";
import { localHost } from "@/lib/security";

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

export function GET(request: Request) {
  if (!localHost(request)) return NextResponse.json({ error: "The local relay status stays on this computer." }, { status: 403 });
  return NextResponse.json(localRelayStatus(), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  if (!localHost(request)) return NextResponse.json({ error: "The local relay stays on this computer." }, { status: 403 });
  if (!samePage(request)) return NextResponse.json({ error: "That request was refused." }, { status: 403 });
  const body = await request.json().catch(() => ({})) as { revoke?: boolean; pause?: boolean; drop?: string; dropAll?: boolean; dropIdle?: boolean; connect?: boolean; disconnect?: boolean; autoConnect?: boolean };
  if (typeof body.autoConnect === "boolean") {
    setAutoConnect("local", body.autoConnect);
    if (body.autoConnect) {
      ensureActiveRelay("local");
      startLocalSignal();
    }
    return NextResponse.json(localRelayStatus(), { headers: { "Cache-Control": "no-store" } });
  }
  if (body.disconnect) return NextResponse.json(await stopLocalSignal(), { headers: { "Cache-Control": "no-store" } });
  if (body.connect) {
    ensureActiveRelay("local");
    return NextResponse.json(startLocalSignal(), { headers: { "Cache-Control": "no-store" } });
  }
  if (body.revoke) return NextResponse.json(revokeLocalSignal(), { headers: { "Cache-Control": "no-store" } });
  if (typeof body.pause === "boolean") return NextResponse.json(pauseLocalSignal(body.pause), { headers: { "Cache-Control": "no-store" } });
  if (typeof body.drop === "string" && body.drop) return NextResponse.json(dropLocalPerson(body.drop), { headers: { "Cache-Control": "no-store" } });
  if (body.dropAll) return NextResponse.json(dropLocalPeople(), { headers: { "Cache-Control": "no-store" } });
  if (body.dropIdle) return NextResponse.json(dropIdleLocalPeople(), { headers: { "Cache-Control": "no-store" } });
  ensureActiveRelay("local");
  return NextResponse.json(startLocalSignal(), { headers: { "Cache-Control": "no-store" } });
}
