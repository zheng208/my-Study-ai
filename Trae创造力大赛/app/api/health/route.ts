import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { cleanupStaleSessions, runPeriodicCleanup } from "@/lib/security/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

let startupCleanupDone = false;

export async function GET() {
  if (!startupCleanupDone) {
    startupCleanupDone = true;
    try {
      cleanupStaleSessions();
    } catch (err) {
      console.error("[classpulse] startup cleanup failed:", err);
    }
  }
  runPeriodicCleanup();

  try {
    db.run(sql`select 1`);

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
