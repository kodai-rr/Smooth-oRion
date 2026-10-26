import { NextResponse } from "next/server";
import { eyePicture } from "@/lib/eye";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const box = new URL(request.url).searchParams.get("box");
  const picture = await eyePicture(box);
  return NextResponse.json(picture, {
    headers: { "Cache-Control": "no-store" },
  });
}
