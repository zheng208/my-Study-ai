import { NextResponse } from "next/server";
import { isSameOrigin } from "@/lib/security/origin";
import { ensureSession } from "@/lib/security/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  await ensureSession();

  return NextResponse.json({ ok: true });
}
