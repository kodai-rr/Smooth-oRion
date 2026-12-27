import { NextResponse } from "next/server";
import { ADDRESS_SCHEME } from "@/lib/pqc-address";
import { rememberClient } from "@/lib/pqc-keyring";
import { UPDATE_REPO } from "@/lib/update-source";
import { wantsLocalOnly } from "@/lib/airgap";
import { cachedUpdateStatus } from "@/lib/update-check";
import { applyRelease, updateStatus } from "@/lib/updates";
import { crossSite, limited, localHost } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  rememberClient(request);
  if (wantsLocalOnly(request)) {
    return NextResponse.json({ current: "3.0.0", latest: null, releases: [], updateAvailable: false, error: "Local-only mode paused the release check.", scheme: ADDRESS_SCHEME }, { headers: { "Cache-Control": "no-store" } });
  }
  const force = new URL(request.url).searchParams.get("force") === "1";
  const status = await cachedUpdateStatus(() => updateStatus(), force);
  // Network addresses are sealed with ADDRESS_SCHEME. The check response carries it; the screen does not.
  return NextResponse.json({ ...status, scheme: ADDRESS_SCHEME }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  rememberClient(request);
  if (!localHost(request)) {
    return NextResponse.json({ error: "Updates install only on this computer." }, { status: 403 });
  }
  if (crossSite(request)) {
    return NextResponse.json({ error: "That request was refused." }, { status: 403 });
  }
  if (limited("update-install", 8, 10 * 60_000)) {
    return NextResponse.json({ error: "Wait a moment before trying the update again." }, { status: 429 });
  }
  const body = (await request.json().catch(() => null)) as { tag?: unknown } | null;
  const tag = typeof body?.tag === "string" ? body.tag : "";
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: { progress: number; log?: string; error?: boolean; done?: boolean }) => {
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };
      try {
        send({ progress: 2, log: tag ? `Starting ${tag}` : "No release was selected." });
        if (!tag) throw new Error("No release was selected.");
        const result = await applyRelease(tag, send);
        send({ progress: 100, log: `Update ${result.tag} is in place. Restart Smooth Orion to run it.`, done: true });
      } catch (error) {
        const message = error instanceof Error ? error.message : "The update did not apply.";
        send({ progress: 100, log: message, error: true });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson",
      "Cache-Control": "no-store",
      "X-Update-Repo": UPDATE_REPO,
    },
  });
}
