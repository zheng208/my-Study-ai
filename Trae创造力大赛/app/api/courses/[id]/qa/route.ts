import { NextResponse } from "next/server";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { courses, sources } from "@/lib/db/schema";
import { checkRateLimit, RATE_LIMITS } from "@/lib/security/rate-limit";
import { isSameOrigin } from "@/lib/security/origin";
import { getSessionId } from "@/lib/security/session";
import { retrieveTopSources } from "@/lib/retrieval/retrieve";
import { generateQaAnswer, QaGenerationError } from "@/lib/ai/qa";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteProps = { params: Promise<{ id: string }> };

const bodySchema = z.object({
  question: z.string().trim().min(2).max(500),
});

const FALLBACK_MESSAGE =
  "当前课程材料没有覆盖这个问题。你可以补充相关课件页或笔记后再试。";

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

  const rl = checkRateLimit(sessionId, RATE_LIMITS.qa);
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
      { error: "INVALID_INPUT", message: "问题至少 2 个字符" },
      { status: 400 },
    );
  }

  const course = db
    .select({ id: courses.id, status: courses.status })
    .from(courses)
    .where(and(eq(courses.id, id), eq(courses.sessionId, sessionId)))
    .get();

  if (!course || course.status !== "ready") {
    return NextResponse.json(
      { error: "COURSE_NOT_READY", message: "课程尚未生成完成" },
      { status: 404 },
    );
  }

  const allSources = db
    .select()
    .from(sources)
    .where(eq(sources.courseId, id))
    .all();

  if (allSources.length === 0) {
    return NextResponse.json({
      coverage: "none",
      answer: FALLBACK_MESSAGE,
      citations: [],
      sourceLabels: [],
    });
  }

  const retrieved = retrieveTopSources(parsed.data.question, allSources, 5);

  if (
    retrieved.length === 0 ||
    (retrieved[0]?.score ?? 0) < 0.08
  ) {
    return NextResponse.json({
      coverage: "none",
      answer: FALLBACK_MESSAGE,
      citations: [],
      sourceLabels: [],
    });
  }

  const retrievedInputs = retrieved.map((s) => ({
    id: s.sourceId,
    label:
      s.type === "slide"
        ? `PPT ${s.pageNumber}`
        : `笔记 ${(s.paragraphIndex ?? 0) + 1}`,
    title: s.title,
    text: s.text,
  }));

  let answer;
  try {
    answer = await generateQaAnswer(parsed.data.question, retrievedInputs);
  } catch (err) {
    if (err instanceof QaGenerationError) {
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

  if (!answer) {
    return NextResponse.json({
      coverage: "none",
      answer: FALLBACK_MESSAGE,
      citations: [],
      sourceLabels: [],
    });
  }

  const validRetrieval = new Set(retrieved.map((s) => s.sourceId));
  const finalCitations = answer.citationIds.filter((id) => validRetrieval.has(id));
  const finalAnswer = answer.answer.replace(
    /\[sourceId:([a-zA-Z0-9_-]+)\]/g,
    (_m, sid) => (validRetrieval.has(sid) ? "" : ""),
  );

  const sourceLabels = finalCitations.map((sid) => {
    const s = allSources.find((src) => src.id === sid);
    if (!s) return null;
    return {
      sourceId: sid,
      label:
        s.type === "slide"
          ? `PPT ${s.pageNumber}`
          : `笔记 ${(s.paragraphIndex ?? 0) + 1}`,
      text: s.text,
      title: s.title,
      type: s.type,
      pageNumber: s.pageNumber,
      paragraphIndex: s.paragraphIndex,
    };
  }).filter((x): x is NonNullable<typeof x> => x !== null);

  return NextResponse.json({
    coverage: finalCitations.length > 0 ? "partial" : "none",
    answer: finalAnswer,
    citations: finalCitations,
    sourceLabels,
  });
}
