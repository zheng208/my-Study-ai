import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { generateTutorQuestion } from "@/lib/ai/tutor";
import { db } from "@/lib/db";
import { tutorSessions, tutorTurns } from "@/lib/db/schema";
import {
  getConceptForCourse,
  getConceptSources,
  getCourseForSession,
  toMaterialSource,
  toTutorSource,
} from "@/lib/tutor/data";
import { toTutorApiError } from "@/lib/tutor/errors";
import { SourceInvalidError } from "@/lib/ai/concepts";
import {
  createRequestId,
  elapsedMs,
  getModelName,
  logRequest,
} from "@/lib/logging";
import { isSameOrigin } from "@/lib/security/origin";
import { ensureSession } from "@/lib/security/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const requestSchema = z.object({
  courseId: z.string().trim().min(1),
  conceptId: z.string().trim().min(1),
});

export async function POST(request: Request) {
  const startedAt = performance.now();
  const requestId = createRequestId();

  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { code: "INVALID_REQUEST", message: "请求格式不正确，请重试" },
      { status: 400 },
    );
  }

  const parsed = requestSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { code: "INVALID_REQUEST", message: "课程或概念参数不完整" },
      { status: 400 },
    );
  }

  const sessionId = await ensureSession();
  const course = getCourseForSession(parsed.data.courseId, sessionId);

  if (!course || course.status !== "ready") {
    return NextResponse.json(
      { code: "COURSE_NOT_FOUND", message: "课程不存在或尚未生成完成" },
      { status: 404 },
    );
  }

  const concept = getConceptForCourse(course.id, parsed.data.conceptId);

  if (!concept) {
    return NextResponse.json(
      { code: "CONCEPT_NOT_FOUND", message: "概念不存在" },
      { status: 404 },
    );
  }

  const sourceRows = getConceptSources(course.id, concept.id);

  if (sourceRows.length === 0) {
    const error = toTutorApiError(new SourceInvalidError());
    return NextResponse.json(
      { code: error.code, message: error.message },
      { status: error.status },
    );
  }

  try {
    const generated = await generateTutorQuestion({
      conceptName: concept.name,
      conceptSummary: concept.summary,
      sources: sourceRows.map(toMaterialSource),
    });
    const tutorSessionId = randomUUID();
    const now = new Date();
    const sourceMap = new Map(
      sourceRows.map((source) => [source.id, toTutorSource(source)]),
    );
    const citedSources = generated.sourceIds
      .map((sourceId) => sourceMap.get(sourceId))
      .filter((source): source is NonNullable<typeof source> => Boolean(source));

    db.transaction((tx) => {
      tx.insert(tutorSessions)
        .values({
          id: tutorSessionId,
          courseId: course.id,
          conceptId: concept.id,
          state: "awaiting_answer",
          attempt: 0,
          hintLevel: 0,
          createdAt: now,
        })
        .run();

      tx.insert(tutorTurns)
        .values({
          id: randomUUID(),
          sessionId: tutorSessionId,
          role: "tutor",
          content: generated.question,
          diagnosisJson: JSON.stringify({
            kind: "question",
            ...generated,
          }),
          citationsJson: JSON.stringify(generated.sourceIds),
          createdAt: now,
        })
        .run();
    });

    logRequest({
      requestId,
      courseId: course.id,
      stage: "tutor_start",
      durationMs: elapsedMs(startedAt),
      model: getModelName(),
    });

    return NextResponse.json({
      sessionId: tutorSessionId,
      state: "awaiting_answer",
      attempt: 0,
      hintLevel: 0,
      concept: {
        id: concept.id,
        name: concept.name,
        summary: concept.summary,
        masteryState: concept.masteryState,
      },
      question: generated.question,
      sources: citedSources,
    });
  } catch (error) {
    const apiError = toTutorApiError(error);

    logRequest(
      {
        requestId,
        courseId: course.id,
        stage: "tutor_start_error",
        durationMs: elapsedMs(startedAt),
        errorCode: apiError.code,
        model: getModelName(),
      },
      "error",
    );

    return NextResponse.json(
      { code: apiError.code, message: apiError.message },
      { status: apiError.status },
    );
  }
}
