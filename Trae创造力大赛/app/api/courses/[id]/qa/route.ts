import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import {
  LlmNotConfiguredError,
  LlmOutputError,
  LlmRequestError,
  SourceInvalidError,
} from "@/lib/ai/concepts";
import { generateQaAnswer } from "@/lib/ai/qa";
import { db } from "@/lib/db";
import { concepts as conceptsTable, qaMessages } from "@/lib/db/schema";
import {
  createRequestId,
  elapsedMs,
  getModelName,
  logRequest,
} from "@/lib/logging";
import { retrieveSources, type RetrievalSource } from "@/lib/qa/retrieval";
import type { QaAnswerResponse, QaCitation, QaCoverage } from "@/lib/qa/types";
import { isSameOrigin } from "@/lib/security/origin";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { getSessionId } from "@/lib/security/session";
import { getAllCourseSources, getCourseForSession } from "@/lib/tutor/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_COVERAGE_ANSWER =
  "当前课程材料没有覆盖这个问题。你可以补充相关课件页或笔记后再试。";
const MIN_RETRIEVAL_SCORE = 2;
const TOP_K = 5;

const requestSchema = z.object({
  question: z.string().trim().min(2).max(500),
});

function toLocation(source: RetrievalSource): string {
  return source.type === "slide"
    ? `PPT ${source.pageNumber ?? "?"}`
    : `笔记 ${(source.paragraphIndex ?? 0) + 1}`;
}

function toNote(source: RetrievalSource): string {
  return source.type === "slide"
    ? source.title ?? `课件原文 · 第 ${source.pageNumber ?? "?"} 页`
    : `笔记原文 · 第 ${(source.paragraphIndex ?? 0) + 1} 段`;
}

function toCitation(
  index: number,
  source: RetrievalSource,
): QaCitation {
  return {
    index,
    sourceId: source.id,
    type: source.type,
    location: toLocation(source),
    quote: source.text.slice(0, 220),
    note: toNote(source),
  };
}

function persistMessages(input: {
  courseId: string;
  question: string;
  answer: string;
  coverage: QaCoverage;
  citations: QaCitation[];
}): void {
  const now = new Date();

  db.transaction((tx) => {
    tx.insert(qaMessages)
      .values({
        id: randomUUID(),
        courseId: input.courseId,
        role: "user",
        content: input.question,
        citationsJson: null,
        coverage: null,
        createdAt: now,
      })
      .run();

    tx.insert(qaMessages)
      .values({
        id: randomUUID(),
        courseId: input.courseId,
        role: "assistant",
        content: input.answer,
        citationsJson: JSON.stringify(input.citations),
        coverage: input.coverage,
        createdAt: new Date(now.getTime() + 1),
      })
      .run();
  });
}

function refusalResponse(
  courseId: string,
  question: string,
  log: { requestId: string; startedAt: number; errorCode?: string },
): NextResponse {
  persistMessages({
    courseId,
    question,
    answer: NO_COVERAGE_ANSWER,
    coverage: "none",
    citations: [],
  });

  logRequest(
    {
      requestId: log.requestId,
      courseId,
      stage: "qa_refusal",
      durationMs: elapsedMs(log.startedAt),
      errorCode: log.errorCode,
      model: getModelName(),
    },
    log.errorCode ? "warn" : "info",
  );

  const body: QaAnswerResponse = {
    answer: NO_COVERAGE_ANSWER,
    coverage: "none",
    citations: [],
    retrievalMode: "keyword",
  };

  return NextResponse.json(body);
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const startedAt = performance.now();
  const requestId = createRequestId();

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
      { code: "INVALID_REQUEST", message: "请输入 2—500 个字符的问题" },
      { status: 400 },
    );
  }

  const course = getCourseForSession(id, sessionId);

  if (!course || course.status !== "ready") {
    return NextResponse.json(
      { code: "COURSE_NOT_FOUND", message: "课程不存在或尚未生成完成" },
      { status: 404 },
    );
  }

  const rate = consumeRateLimit(`qa:${sessionId}`, 6, 60_000);

  if (!rate.allowed) {
    logRequest(
      {
        requestId,
        courseId: course.id,
        stage: "qa_rate_limited",
        durationMs: elapsedMs(startedAt),
        errorCode: "RATE_LIMITED",
      },
      "warn",
    );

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

  const question = parsed.data.question;
  const sourceRows = getAllCourseSources(course.id);
  const conceptNames = db
    .select({ name: conceptsTable.name })
    .from(conceptsTable)
    .where(eq(conceptsTable.courseId, course.id))
    .all()
    .map((row) => row.name);

  const retrieved = retrieveSources(question, sourceRows, conceptNames, TOP_K);

  if (retrieved.length === 0 || retrieved[0].score < MIN_RETRIEVAL_SCORE) {
    return refusalResponse(course.id, question, { requestId, startedAt });
  }

  const contexts = retrieved.map((result) => ({
    id: result.source.id,
    label: toLocation(result.source),
    text: result.source.text,
  }));

  try {
    const generation = await generateQaAnswer({ question, sources: contexts });

    if (generation.coverage === "none") {
      return refusalResponse(course.id, question, { requestId, startedAt });
    }

    const citations: QaCitation[] = [];
    const seen = new Set<string>();

    for (const claim of generation.claims) {
      for (const sourceId of claim.sourceIds) {
        if (seen.has(sourceId)) {
          continue;
        }

        const source = retrieved.find(
          (result) => result.source.id === sourceId,
        )?.source;

        if (!source) {
          continue;
        }

        seen.add(sourceId);
        citations.push(toCitation(citations.length + 1, source));
      }
    }

    persistMessages({
      courseId: course.id,
      question,
      answer: generation.answer,
      coverage: generation.coverage,
      citations,
    });

    logRequest({
      requestId,
      courseId: course.id,
      stage: "qa_complete",
      durationMs: elapsedMs(startedAt),
      model: getModelName(),
    });

    const responseBody: QaAnswerResponse = {
      answer: generation.answer,
      coverage: generation.coverage,
      citations,
      retrievalMode: "keyword",
    };

    return NextResponse.json(responseBody);
  } catch (error) {
    if (error instanceof LlmNotConfiguredError) {
      logRequest(
        {
          requestId,
          courseId: course.id,
          stage: "qa_error",
          durationMs: elapsedMs(startedAt),
          errorCode: "LLM_NOT_CONFIGURED",
          model: getModelName(),
        },
        "error",
      );

      return NextResponse.json(
        {
          code: "LLM_NOT_CONFIGURED",
          message: "模型未配置，请设置 LLM_API_KEY 与 LLM_MODEL 后重试",
        },
        { status: 503 },
      );
    }

    if (
      error instanceof SourceInvalidError ||
      error instanceof LlmOutputError ||
      error instanceof LlmRequestError
    ) {
      return refusalResponse(course.id, question, {
        requestId,
        startedAt,
        errorCode:
          error instanceof SourceInvalidError ? "SOURCE_INVALID" : "LLM_TIMEOUT",
      });
    }

    logRequest(
      {
        requestId,
        courseId: course.id,
        stage: "qa_error",
        durationMs: elapsedMs(startedAt),
        errorCode: "QA_FAILED",
        model: getModelName(),
      },
      "error",
    );

    return NextResponse.json(
      { code: "QA_FAILED", message: "问答暂时不可用，请重试" },
      { status: 500 },
    );
  }
}
