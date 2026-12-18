import { NextResponse } from "next/server";
import { rememberClient } from "@/lib/pqc-keyring";
import { limited } from "@/lib/security";

export const dynamic = "force-dynamic";

function photoUrl(name: string | undefined) {
  if (!name) return null;
  const slash = name.indexOf("/");
  if (slash < 1) return null;
  const bucket = name.slice(0, slash);
  const rest = name.slice(slash + 1);
  return `https://${bucket}.openstreetcam.org/${rest}`;
}

export async function GET(request: Request) {
  rememberClient(request);
  if (limited("street", 40, 60_000)) return NextResponse.json({ error: "Too many requests. Wait a minute." }, { status: 429 });
  const url = new URL(request.url);
  const lat = Number(url.searchParams.get("lat"));
  const lon = Number(url.searchParams.get("lon"));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return NextResponse.json({ status: "soon" });
  }
  try {
    const body = new URLSearchParams({
      lat: lat.toFixed(5),
      lng: lon.toFixed(5),
      radius: "400",
      page: "1",
      ipp: "3",
    });
    const response = await fetch("https://api.kartaview.org/1.0/list/nearby-photos/", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "SmoothOrion/1.0",
      },
      body,
      signal: AbortSignal.timeout(14000),
    });
    if (!response.ok) return NextResponse.json({ status: "soon" });
    const payload = (await response.json()) as { currentPageItems?: { lth_name?: string; th_name?: string; name?: string; shot_date?: string; lat?: string; lng?: string }[] };
    const item = payload.currentPageItems?.[0];
    const image = photoUrl(item?.lth_name || item?.th_name || item?.name);
    if (!item || !image) return NextResponse.json({ status: "soon" });
    return NextResponse.json({
      status: "ready",
      image,
      shot: item.shot_date || "",
      lat: Number(item.lat),
      lon: Number(item.lng),
      credit: "KartaView contributors, CC BY-SA",
    });
  } catch {
    return NextResponse.json({ status: "soon" });
  }
}
