import { NextResponse } from "next/server";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import {
  conceptEvidences,
  concepts,
  courses,
  evidences,
  sources,
  tutorSessions,
  tutorTurns,
} from "@/lib/db/schema";
import { checkRateLimit, RATE_LIMITS } from "@/lib/security/rate-limit";
import { isSameOrigin } from "@/lib/security/origin";
import { getSessionId } from "@/lib/security/session";
import {
  diagnoseAnswer,
  generateHint,
  generateReveal,
  TutorGenerationError,
} from "@/lib/ai/tutor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteProps = { params: Promise<{ id: string }> };

const bodySchema = z.object({
  answer: z.string().trim().min(1).max(1000),
});

export async function POST(request: Request, { params }: RouteProps) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const sessionId = await getSessionId();
  if (!sessionId) {
    return NextResponse.json(
      { error: "SESSION_EXPIRED", message: "当前会话已失效" },
      { status: 401 },
    );
  }

  const rl = checkRateLimit(sessionId, RATE_LIMITS.tutorTurn);
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: "RATE_LIMITED",
        message: `请求过于频繁，请 ${Math.ceil(rl.retryAfterMs / 1000)} 秒后再试`,
      },
      { status: 429, headers: { "Retry-After": `${Math.ceil(rl.retryAfterMs / 1000)}` } },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "INVALID_BODY", message: "请求格式错误" },
      { status: 400 },
    );
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "INVALID_INPUT", message: "请先写一个回答" },
      { status: 400 },
    );
  }

  const tutorSession = db
    .select()
    .from(tutorSessions)
    .where(eq(tutorSessions.id, id))
    .get();

  if (!tutorSession) {
    return NextResponse.json(
      { error: "SESSION_NOT_FOUND", message: "练习不存在" },
      { status: 404 },
    );
  }

  const course = db
    .select({ id: courses.id })
    .from(courses)
    .where(
      and(
        eq(courses.id, tutorSession.courseId),
        eq(courses.sessionId, sessionId),
      ),
    )
    .get();

  if (!course) {
    return NextResponse.json(
      { error: "SESSION_EXPIRED", message: "当前会话已失效" },
      { status: 401 },
    );
  }

  if (
    tutorSession.state !== "awaiting_answer" &&
    tutorSession.state !== "awaiting_retry"
  ) {
    return NextResponse.json(
      { error: "INVALID_STATE", message: "当前状态不能提交回答" },
      { status: 400 },
    );
  }

  const tutorQuestionRow = db
    .select()
    .from(tutorTurns)
    .where(
      and(eq(tutorTurns.sessionId, id), eq(tutorTurns.role, "tutor")),
    )
    .orderBy(tutorTurns.createdAt)
    .limit(1)
    .get();

  const question = tutorQuestionRow?.content ?? "";

  const concept = db
    .select()
    .from(concepts)
    .where(eq(concepts.id, tutorSession.conceptId))
    .get();

  const sourceRows = db
    .select({
      sourceId: evidences.sourceId,
      sourceType: sources.type,
      pageNumber: sources.pageNumber,
      paragraphIndex: sources.paragraphIndex,
      title: sources.title,
      text: sources.text,
    })
    .from(conceptEvidences)
    .innerJoin(evidences, eq(conceptEvidences.evidenceId, evidences.id))
    .innerJoin(sources, eq(evidences.sourceId, sources.id))
    .where(
      and(
        eq(conceptEvidences.conceptId, tutorSession.conceptId),
        eq(evidences.courseId, tutorSession.courseId),
      ),
    )
    .all();

  const sourceInputs = sourceRows.map((r) => ({
    id: r.sourceId,
    label:
      r.sourceType === "slide"
        ? `PPT ${r.pageNumber}`
        : `笔记 ${(r.paragraphIndex ?? 0) + 1}`,
    title: r.title,
    text: r.text,
  }));

  let diagnosis;
  try {
    diagnosis = await diagnoseAnswer(question, parsed.data.answer, sourceInputs);
  } catch (err) {
    if (err instanceof TutorGenerationError) {
      if (err.kind === "config") {
        return NextResponse.json(
          { error: "GENERATION_FAILED", message: "模型服务未配置" },
          { status: 500 },
        );
      }
      if (err.kind === "timeout") {
        return NextResponse.json(
          { error: "LLM_TIMEOUT", message: "模型响应超时，请重试" },
          { status: 502 },
        );
      }
      return NextResponse.json(
        { error: "LLM_TIMEOUT", message: "模型服务暂时不可用" },
        { status: 502 },
      );
    }
    throw err;
  }

  const attempt = tutorSession.attempt + 1;

  const studentTurnId = randomUUID();
  const diagnosisTurnId = randomUUID();

  const newState = (
    diagnosis?.verdict === "correct"
      ? "completed"
      : attempt >= 2
        ? "reveal"
        : "awaiting_retry"
  ) as "completed" | "reveal" | "awaiting_retry";

  const hintOrRevealTurnId = randomUUID();
  let hintContent: string | null = null;
  let hintCitations: string[] = [];
  let revealAnswer: string | null = null;
  let revealExplanation: string | null = null;
  let revealCitations: string[] = [];

  try {
    if (newState === "awaiting_retry" && diagnosis) {
      const hint = await generateHint(question, diagnosis, sourceInputs);
      hintContent = hint?.hint ?? null;
      hintCitations = hint?.citations ?? [];
    } else if (newState === "reveal") {
      const reveal = await generateReveal(question, sourceInputs);
      revealAnswer = reveal?.answer ?? null;
      revealExplanation = reveal?.explanation ?? null;
      revealCitations = reveal?.citations ?? [];
    }
  } catch {
    // LLM fallback: continue without hint/reveal content
  }

  const finalCitations = diagnosis?.citations ?? [];

  const allCitations = Array.from(
    new Set([
      ...finalCitations,
      ...hintCitations,
      ...revealCitations,
    ]),
  );

  const labels = allCitations.map((cid) => {
    const row = sourceRows.find((r) => r.sourceId === cid);
    if (!row) return null;
    return {
      sourceId: cid,
      label:
        row.sourceType === "slide"
          ? `PPT ${row.pageNumber}`
          : `笔记 ${(row.paragraphIndex ?? 0) + 1}`,
      text: row.text,
      type: row.sourceType,
      pageNumber: row.pageNumber,
      paragraphIndex: row.paragraphIndex,
    };
  }).filter((x): x is NonNullable<typeof x> => x !== null);

  db.transaction((tx) => {
    const nowDate = new Date();
    tx.insert(tutorTurns).values({
      id: studentTurnId,
      sessionId: id,
      role: "student",
      content: parsed.data.answer,
      createdAt: nowDate,
    }).run();

    tx.insert(tutorTurns).values({
      id: diagnosisTurnId,
      sessionId: id,
      role: "tutor",
      content: diagnosis?.explanation ?? "暂时无法诊断，请重试。",
      diagnosisJson: JSON.stringify({
        verdict: diagnosis?.verdict ?? "wrong",
      }),
      citationsJson: JSON.stringify(finalCitations),
      createdAt: nowDate,
    }).run();

    if (hintContent) {
      tx.insert(tutorTurns).values({
        id: hintOrRevealTurnId,
        sessionId: id,
        role: "tutor",
        content: hintContent,
        citationsJson: JSON.stringify(hintCitations),
        createdAt: nowDate,
      }).run();
    } else if (revealAnswer) {
      tx.insert(tutorTurns).values({
        id: hintOrRevealTurnId,
        sessionId: id,
        role: "tutor",
        content: `答案：${revealAnswer}\n\n${revealExplanation ?? ""}`,
        citationsJson: JSON.stringify(revealCitations),
        createdAt: nowDate,
      }).run();
    }

    tx.update(tutorSessions)
      .set({
        state: newState,
        attempt,
        hintLevel: newState === "awaiting_retry" ? tutorSession.hintLevel + 1 : tutorSession.hintLevel,
      })
      .where(eq(tutorSessions.id, id))
      .run();

    let newMastery: "unlearned" | "fuzzy" | "confused" | "mastered" =
      concept?.masteryState ?? "unlearned";
    let newScore = concept?.masteryScore ?? 0;

    if (diagnosis?.verdict === "correct") {
      newMastery = "mastered";
      newScore = Math.min(100, newScore + 30);
    } else if (diagnosis?.verdict === "partial") {
      newMastery = newScore >= 50 ? "fuzzy" : "confused";
      newScore = Math.min(80, newScore + 10);
    } else {
      newMastery = "confused";
      newScore = Math.max(0, newScore - 5);
    }

    tx.update(concepts)
      .set({ masteryState: newMastery, masteryScore: newScore })
      .where(eq(concepts.id, tutorSession.conceptId))
      .run();
  }) ;

  return NextResponse.json({
    sessionId: id,
    state: newState,
    attempt,
    verdict: diagnosis?.verdict ?? "wrong",
    explanation: diagnosis?.explanation ?? "暂时无法诊断",
    hint: hintContent,
    reveal: revealAnswer
      ? { answer: revealAnswer, explanation: revealExplanation }
      : null,
    sourceLabels: labels,
    citations: allCitations,
  });
}
