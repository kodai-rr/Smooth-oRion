import { clearPersonalRelay, dropIdlePersonalPeople, dropPersonalPeople, dropPersonalPerson, pausePersonalRelay, personalRelayStatus, revokePersonalRelay, startPersonalRelay, stopPersonalRelay } from "@/lib/personal-relay";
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
  if (!localHost(request)) return NextResponse.json({ error: "The relay status stays on this computer." }, { status: 403 });
  return NextResponse.json(personalRelayStatus(), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  if (!localHost(request)) return NextResponse.json({ error: "The relay starts only on this computer." }, { status: 403 });
  if (!samePage(request)) return NextResponse.json({ error: "That request was refused." }, { status: 403 });
  const body = await request.json().catch(() => ({})) as { revoke?: boolean; pause?: boolean; drop?: string; dropAll?: boolean; dropIdle?: boolean; clear?: boolean; connect?: boolean; disconnect?: boolean; autoConnect?: boolean };
  if (typeof body.autoConnect === "boolean") {
    setAutoConnect("personal", body.autoConnect);
    if (body.autoConnect) {
      ensureActiveRelay("personal");
      await startPersonalRelay();
    }
    return NextResponse.json(personalRelayStatus(), { headers: { "Cache-Control": "no-store" } });
  }
  if (body.disconnect) return NextResponse.json(await stopPersonalRelay(), { headers: { "Cache-Control": "no-store" } });
  if (body.connect) {
    ensureActiveRelay("personal");
    return NextResponse.json(await startPersonalRelay(), { headers: { "Cache-Control": "no-store" } });
  }
  if (body.revoke) return NextResponse.json(revokePersonalRelay(), { headers: { "Cache-Control": "no-store" } });
  if (typeof body.pause === "boolean") return NextResponse.json(pausePersonalRelay(body.pause), { headers: { "Cache-Control": "no-store" } });
  if (typeof body.drop === "string" && body.drop) return NextResponse.json(dropPersonalPerson(body.drop), { headers: { "Cache-Control": "no-store" } });
  if (body.dropAll) return NextResponse.json(dropPersonalPeople(), { headers: { "Cache-Control": "no-store" } });
  if (body.dropIdle) return NextResponse.json(dropIdlePersonalPeople(), { headers: { "Cache-Control": "no-store" } });
  if (body.clear) return NextResponse.json(clearPersonalRelay(), { headers: { "Cache-Control": "no-store" } });
  ensureActiveRelay("personal");
  return NextResponse.json(await startPersonalRelay(), { headers: { "Cache-Control": "no-store" } });
}
