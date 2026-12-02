import { NextResponse } from "next/server";
import { sqlite } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    sqlite.prepare("select 1 as ok").get();

    return NextResponse.json({
      status: "ok",
      database: "ok",
      llmConfigured: Boolean(process.env.LLM_API_KEY && process.env.LLM_MODEL),
    });
  } catch {
    return NextResponse.json(
      {
        status: "degraded",
        database: "error",
        llmConfigured: false,
      },
      { status: 503 },
    );
  }
}
