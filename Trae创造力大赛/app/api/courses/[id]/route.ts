import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  concepts,
  courses,
  focusPoints,
  sources,
} from "@/lib/db/schema";
import { isSameOrigin } from "@/lib/security/origin";
import { getSessionId } from "@/lib/security/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteProps = {
  params: Promise<{ id: string }>;
};

export async function GET(_request: Request, { params }: RouteProps) {
  const { id } = await params;
  const sessionId = await getSessionId();

  if (!sessionId) {
    return NextResponse.json(
      { error: "SESSION_EXPIRED", message: "当前会话已失效，请重新开始" },
      { status: 401 },
    );
  }

  const course = db
    .select()
    .from(courses)
    .where(and(eq(courses.id, id), eq(courses.sessionId, sessionId)))
    .get();

  if (!course || course.status === "deleted") {
    return NextResponse.json(
      { error: "COURSE_NOT_FOUND", message: "课程不存在或尚未生成完成" },
      { status: 404 },
    );
  }

  const conceptRows = db
    .select()
    .from(concepts)
    .where(eq(concepts.courseId, id))
    .all();

  const sourceRows = db
    .select()
    .from(sources)
    .where(eq(sources.courseId, id))
    .orderBy(sources.pageNumber, sources.paragraphIndex)
    .all();

  const focusRows = db
    .select()
    .from(focusPoints)
    .where(eq(focusPoints.courseId, id))
    .orderBy(focusPoints.score)
    .all()
    .reverse();

  return NextResponse.json({
    course,
    concepts: conceptRows,
    sources: sourceRows,
    focusPoints: focusRows.map((fp) => ({
      id: fp.id,
      conceptId: fp.conceptId,
      score: fp.score,
      reasons: JSON.parse(fp.reasonsJson) as string[],
    })),
  });
}

export async function DELETE(request: Request, { params }: RouteProps) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const sessionId = await getSessionId();

  if (!sessionId) {
    return NextResponse.json(
      { error: "SESSION_EXPIRED", message: "当前会话已失效，请重新开始" },
      { status: 401 },
    );
  }

  const course = db
    .select()
    .from(courses)
    .where(and(eq(courses.id, id), eq(courses.sessionId, sessionId)))
    .get();

  if (!course) {
    return NextResponse.json(
      { error: "COURSE_NOT_FOUND", message: "课程不存在" },
      { status: 404 },
    );
  }

  db.delete(courses).where(eq(courses.id, id)).run();

  return NextResponse.json({ ok: true });
}
