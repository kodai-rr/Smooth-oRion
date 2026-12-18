import { NextResponse } from "next/server";
import { getSession, originFrom, present } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await getSession();
  return NextResponse.json(present(session.data, originFrom(request)), {
    headers: { "Cache-Control": "no-store" },
  });
}
