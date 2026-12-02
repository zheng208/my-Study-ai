import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { courses } from "@/lib/db/schema";
import { isSameOrigin } from "@/lib/security/origin";
import { SESSION_COOKIE_NAME } from "@/lib/security/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const cookieStore = await cookies();
  const sessionId = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  if (!sessionId) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const course = db
    .select()
    .from(courses)
    .where(and(eq(courses.id, id), eq(courses.sessionId, sessionId)))
    .get();

  if (!course) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  db.delete(courses).where(eq(courses.id, id)).run();

  return NextResponse.json({ ok: true });
}
