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
import { isSameOrigin } from "@/lib/security/origin";
import { getSessionId } from "@/lib/security/session";
import { generateQuestion, TutorGenerationError } from "@/lib/ai/tutor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  courseId: z.string().trim().min(1),
  conceptId: z.string().trim().min(1),
});

export async function POST(request: Request) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const sessionId = await getSessionId();
  if (!sessionId) {
    return NextResponse.json(
      { error: "SESSION_EXPIRED", message: "当前会话已失效" },
      { status: 401 },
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
      { error: "INVALID_INPUT", message: "缺少课程或概念 ID" },
      { status: 400 },
    );
  }

  const course = db
    .select({ id: courses.id, status: courses.status })
    .from(courses)
    .where(
      and(
        eq(courses.id, parsed.data.courseId),
        eq(courses.sessionId, sessionId),
      ),
    )
    .get();

  if (!course || course.status !== "ready") {
    return NextResponse.json(
      { error: "COURSE_NOT_READY", message: "课程未就绪" },
      { status: 404 },
    );
  }

  const concept = db
    .select()
    .from(concepts)
    .where(
      and(
        eq(concepts.id, parsed.data.conceptId),
        eq(concepts.courseId, parsed.data.courseId),
      ),
    )
    .get();

  if (!concept) {
    return NextResponse.json(
      { error: "CONCEPT_NOT_FOUND", message: "概念不存在" },
      { status: 404 },
    );
  }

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
        eq(conceptEvidences.conceptId, parsed.data.conceptId),
        eq(evidences.courseId, parsed.data.courseId),
      ),
    )
    .all();

  if (sourceRows.length === 0) {
    return NextResponse.json(
      { error: "NO_SOURCE", message: "该概念没有来源" },
      { status: 400 },
    );
  }

  const sourceInputs = sourceRows.map((r) => ({
    id: r.sourceId,
    label:
      r.sourceType === "slide"
        ? `PPT ${r.pageNumber}`
        : `笔记 ${(r.paragraphIndex ?? 0) + 1}`,
    title: r.title,
    text: r.text,
  }));

  let question;
  try {
    question = await generateQuestion(concept.name, concept.summary, sourceInputs);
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

  if (!question) {
    return NextResponse.json(
      { error: "GENERATION_FAILED", message: "问题生成失败" },
      { status: 502 },
    );
  }

  const tutorSessionId = randomUUID();

  const citationsJson = JSON.stringify(question.citations);
  const labels = question.citations.map((cid) => {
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
    tx.insert(tutorSessions)
      .values({
        id: tutorSessionId,
        courseId: parsed.data.courseId,
        conceptId: parsed.data.conceptId,
        state: "awaiting_answer",
        attempt: 0,
        hintLevel: 0,
        createdAt: new Date(),
      })
      .run();

    tx.insert(tutorTurns)
      .values({
        id: randomUUID(),
        sessionId: tutorSessionId,
        role: "tutor",
        content: question.question,
        citationsJson,
        createdAt: new Date(),
      })
      .run();
  }) ;

  return NextResponse.json({
    sessionId: tutorSessionId,
    state: "awaiting_answer",
    question: question.question,
    citations: question.citations,
    sourceLabels: labels,
    attempt: 0,
  });
}
