import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { diagnoseTutorAnswer } from "@/lib/ai/tutor";
import { SourceInvalidError } from "@/lib/ai/concepts";
import { db } from "@/lib/db";
import { tutorSessions, tutorTurns } from "@/lib/db/schema";
import {
  getConceptForCourse,
  getConceptSources,
  getOwnedTutorSession,
  getStoredQuestion,
  parseStoredDiagnosis,
  toMaterialSource,
  toTutorSource,
} from "@/lib/tutor/data";
import { toTutorApiError } from "@/lib/tutor/errors";
import { resolveTurnState } from "@/lib/tutor/state-machine";
import type { TutorDiagnosisPayload } from "@/lib/tutor/types";
import {
  createRequestId,
  elapsedMs,
  getModelName,
  logRequest,
} from "@/lib/logging";
import { isSameOrigin } from "@/lib/security/origin";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { getSessionId } from "@/lib/security/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const requestSchema = z.object({
  turnId: z.string().uuid(),
  answer: z.string().trim().min(1).max(4000),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const startedAt = performance.now();
  const requestId = createRequestId();

  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const sessionId = await getSessionId();

  if (!sessionId) {
    return NextResponse.json(
      { code: "SESSION_EXPIRED", message: "当前会话已失效，请重新开始" },
      { status: 401 },
    );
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
      { code: "ANSWER_REQUIRED", message: "请先写下你的回答" },
      { status: 400 },
    );
  }

  const owned = getOwnedTutorSession(id, sessionId);

  if (!owned) {
    return NextResponse.json(
      { code: "SESSION_NOT_FOUND", message: "复习会话不存在" },
      { status: 404 },
    );
  }

  const existingTurn = db
    .select()
    .from(tutorTurns)
    .where(
      and(
        eq(tutorTurns.id, parsed.data.turnId),
        eq(tutorTurns.sessionId, id),
      ),
    )
    .get();

  if (existingTurn) {
    const stored = parseStoredDiagnosis(existingTurn.diagnosisJson);

    if (stored) {
      return NextResponse.json(stored);
    }
  }

  if (
    owned.tutorSession.state === "completed" ||
    owned.tutorSession.state === "reveal"
  ) {
    return NextResponse.json(
      { code: "TUTOR_COMPLETED", message: "本次复习已结束" },
      { status: 409 },
    );
  }

  const rate = consumeRateLimit(`tutor-turn:${sessionId}`, 10, 60_000);

  if (!rate.allowed) {
    return NextResponse.json(
      {
        code: "RATE_LIMITED",
        message: `请求过于频繁，请 ${rate.retryAfterSeconds} 秒后再试`,
      },
      {
        status: 429,
        headers: { "retry-after": String(rate.retryAfterSeconds) },
      },
    );
  }

  const question = getStoredQuestion(id);
  const concept = getConceptForCourse(
    owned.course.id,
    owned.tutorSession.conceptId,
  );

  if (!question || !concept) {
    return NextResponse.json(
      { code: "TUTOR_STATE_INVALID", message: "复习状态异常，请重新开始" },
      { status: 409 },
    );
  }

  const sourceRows = getConceptSources(owned.course.id, concept.id);

  if (sourceRows.length === 0) {
    const apiError = toTutorApiError(new SourceInvalidError());
    return NextResponse.json(
      { code: apiError.code, message: apiError.message },
      { status: apiError.status },
    );
  }

  const attempt = owned.tutorSession.attempt + 1;

  try {
    const diagnosis = await diagnoseTutorAnswer({
      conceptName: concept.name,
      question: question.question,
      expectedPoints: question.expectedPoints,
      referenceExplanation: question.explanation,
      hints: question.hints,
      sources: sourceRows.map(toMaterialSource),
      answer: parsed.data.answer,
      attempt,
    });
    const { state, reveal } = resolveTurnState(diagnosis.result, attempt);
    const hintLevel =
      diagnosis.result === "correct"
        ? owned.tutorSession.hintLevel
        : Math.max(owned.tutorSession.hintLevel, 1);
    const sourceMap = new Map(
      sourceRows.map((source) => [source.id, toTutorSource(source)]),
    );
    const citedSources = diagnosis.sourceIds
      .map((sourceId) => sourceMap.get(sourceId))
      .filter((source): source is NonNullable<typeof source> => Boolean(source));
    const payload: TutorDiagnosisPayload = {
      result: diagnosis.result,
      covered: diagnosis.covered,
      missing: diagnosis.missing,
      misconceptions: diagnosis.misconceptions,
      message: reveal ? diagnosis.explanation : diagnosis.hint,
      explanation: reveal ? diagnosis.explanation : null,
      reveal,
      state,
      attempt,
      hintLevel,
      sources: citedSources,
    };
    const now = new Date();

    db.transaction((tx) => {
      tx.insert(tutorTurns)
        .values({
          id: parsed.data.turnId,
          sessionId: id,
          role: "student",
          content: parsed.data.answer,
          diagnosisJson: JSON.stringify({
            kind: "diagnosis",
            response: payload,
            diagnosis,
          }),
          citationsJson: JSON.stringify(diagnosis.sourceIds),
          createdAt: now,
        })
        .run();

      tx.insert(tutorTurns)
        .values({
          id: randomUUID(),
          sessionId: id,
          role: "tutor",
          content: payload.message,
          diagnosisJson: JSON.stringify({
            kind: "diagnosis",
            response: payload,
            diagnosis,
          }),
          citationsJson: JSON.stringify(diagnosis.sourceIds),
          createdAt: new Date(now.getTime() + 1),
        })
        .run();

      tx.update(tutorSessions)
        .set({ state, attempt, hintLevel })
        .where(eq(tutorSessions.id, id))
        .run();
    });

    logRequest({
      requestId,
      courseId: owned.course.id,
      stage: "tutor_turn",
      durationMs: elapsedMs(startedAt),
      model: getModelName(),
    });

    return NextResponse.json(payload);
  } catch (error) {
    const apiError = toTutorApiError(error);

    logRequest(
      {
        requestId,
        courseId: owned.course.id,
        stage: "tutor_turn_error",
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
