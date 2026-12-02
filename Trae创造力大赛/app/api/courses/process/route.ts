import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import {
  generateConcepts,
  LlmNotConfiguredError,
  LlmOutputError,
  LlmRequestError,
  SourceInvalidError,
  type ConceptSourceInput,
} from "@/lib/ai/concepts";
import { db } from "@/lib/db";
import { buildFocusPoints } from "@/lib/focus-points";
import {
  createRequestId,
  elapsedMs,
  getModelName,
  logRequest,
} from "@/lib/logging";
import {
  conceptEvidences,
  concepts as conceptsTable,
  courses,
  evidences,
  focusPoints as focusPointsTable,
  sources,
} from "@/lib/db/schema";
import {
  NoTextLayerError,
  parseCourseDocument,
  ParseFailedError,
  TooManyPagesError,
  type ParsedPage,
} from "@/lib/parsers";
import { splitNoteParagraphs } from "@/lib/parsers/notes";
import { isSameOrigin } from "@/lib/security/origin";
import { ensureSession } from "@/lib/security/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_FILE_SIZE = 50 * 1024 * 1024;
const MIN_NOTES_LENGTH = 50;
const MAX_NOTES_LENGTH = 50_000;
const MAX_COURSE_NAME_LENGTH = 50;
const MAX_SCHOOL_LENGTH = 80;

type ErrorCode =
  | "FILE_TOO_LARGE"
  | "TOO_MANY_PAGES"
  | "NO_TEXT_LAYER"
  | "NOTES_REQUIRED"
  | "PARSE_FAILED"
  | "LLM_TIMEOUT"
  | "SOURCE_INVALID"
  | "SESSION_EXPIRED"
  | "INVALID_REQUEST"
  | "PROCESS_FAILED";

const ERROR_MESSAGES: Record<ErrorCode, string> = {
  FILE_TOO_LARGE: "文件超过 50 MB",
  TOO_MANY_PAGES: "课件超过 30 页",
  NO_TEXT_LAYER: "未提取到足够文字，请上传文字版",
  NOTES_REQUIRED: "请至少粘贴 50 个字符的笔记",
  PARSE_FAILED: "文件无法解析，请重新上传",
  LLM_TIMEOUT: "模型响应超时，请重试",
  SOURCE_INVALID: "无法确认回答来源，请重试",
  SESSION_EXPIRED: "当前会话已失效，请重新开始",
  INVALID_REQUEST: "请求格式不正确，请重试",
  PROCESS_FAILED: "课程生成失败，请重试",
};

type SourceRecord = {
  id: string;
  type: "slide" | "note";
  pageNumber: number | null;
  paragraphIndex: number | null;
  title: string | null;
  text: string;
  label: string;
};

const NDJSON_HEADERS = {
  "content-type": "application/x-ndjson; charset=utf-8",
  "cache-control": "no-store",
};

function ndjson(payload: object, status = 200): Response {
  return new Response(`${JSON.stringify(payload)}\n`, {
    status,
    headers: NDJSON_HEADERS,
  });
}

function errorResponse(code: ErrorCode, status = 400): Response {
  return ndjson(
    {
      type: "error",
      code,
      message: ERROR_MESSAGES[code],
    },
    status,
  );
}

function validationError(message: string, status = 400): Response {
  return ndjson({ type: "error", code: "INVALID_REQUEST", message }, status);
}

function errorEvent(error: unknown): {
  type: "error";
  code?: ErrorCode;
  message: string;
} {
  if (error instanceof TooManyPagesError) {
    return {
      type: "error",
      code: "TOO_MANY_PAGES",
      message: ERROR_MESSAGES.TOO_MANY_PAGES,
    };
  }

  if (error instanceof NoTextLayerError) {
    return {
      type: "error",
      code: "NO_TEXT_LAYER",
      message: ERROR_MESSAGES.NO_TEXT_LAYER,
    };
  }

  if (error instanceof ParseFailedError) {
    return {
      type: "error",
      code: "PARSE_FAILED",
      message: ERROR_MESSAGES.PARSE_FAILED,
    };
  }

  if (error instanceof LlmNotConfiguredError) {
    return {
      type: "error",
      message: "模型未配置，请设置 LLM_API_KEY 与 LLM_MODEL 后重试",
    };
  }

  if (error instanceof SourceInvalidError) {
    return {
      type: "error",
      code: "SOURCE_INVALID",
      message: ERROR_MESSAGES.SOURCE_INVALID,
    };
  }

  if (error instanceof LlmOutputError || error instanceof LlmRequestError) {
    return {
      type: "error",
      code: "LLM_TIMEOUT",
      message: ERROR_MESSAGES.LLM_TIMEOUT,
    };
  }

  return {
    type: "error",
    code: "PROCESS_FAILED",
    message: "课程生成失败，请重试",
  };
}

async function validateFile(file: File): Promise<ErrorCode | null> {
  if (file.size === 0) {
    return "PARSE_FAILED";
  }

  if (file.size > MAX_FILE_SIZE) {
    return "FILE_TOO_LARGE";
  }

  const fileName = file.name.toLowerCase();
  const isPdf = fileName.endsWith(".pdf");
  const isPptx = fileName.endsWith(".pptx");

  if (!isPdf && !isPptx) {
    return "PARSE_FAILED";
  }

  if (isPdf && file.type && file.type !== "application/pdf") {
    return "PARSE_FAILED";
  }

  const pptxMime =
    "application/vnd.openxmlformats-officedocument.presentationml.presentation";
  if (isPptx && file.type && file.type !== pptxMime) {
    return "PARSE_FAILED";
  }

  const header = new Uint8Array(await file.slice(0, 5).arrayBuffer());

  if (isPdf) {
    const signature = String.fromCharCode(...header);
    if (!signature.startsWith("%PDF-")) {
      return "PARSE_FAILED";
    }
  } else if (header[0] !== 0x50 || header[1] !== 0x4b) {
    return "PARSE_FAILED";
  }

  return null;
}

function buildSources(
  courseId: string,
  pages: ParsedPage[],
  noteParagraphs: string[],
): SourceRecord[] {
  return [
    ...pages.map((page) => ({
      id: `${courseId}:slide-${page.pageNumber}`,
      type: "slide" as const,
      pageNumber: page.pageNumber,
      paragraphIndex: null,
      title: page.title,
      text: page.text,
      label: `PPT ${page.pageNumber}`,
    })),
    ...noteParagraphs.map((text, index) => ({
      id: `${courseId}:note-${index}`,
      type: "note" as const,
      pageNumber: null,
      paragraphIndex: index,
      title: null,
      text,
      label: `笔记 ${index + 1}`,
    })),
  ];
}

export async function POST(request: Request) {
  const startedAt = performance.now();
  const requestId = createRequestId();

  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  let form: FormData;

  try {
    form = await request.formData();
  } catch {
    return validationError("请求格式不正确，请重试");
  }

  const file = form.get("file");
  const notesValue = form.get("notes");
  const courseNameValue = form.get("courseName");
  const schoolValue = form.get("school");
  const rightsConfirmed = form.get("rightsConfirmed");

  if (rightsConfirmed !== "true") {
    return validationError("请确认你拥有课程材料的使用权");
  }

  if (!(file instanceof File)) {
    return validationError("请上传一份 PPTX 或 PDF 文件");
  }

  if (
    typeof notesValue !== "string" ||
    notesValue.trim().length < MIN_NOTES_LENGTH
  ) {
    return errorResponse("NOTES_REQUIRED");
  }

  if (notesValue.length > MAX_NOTES_LENGTH) {
    return validationError("笔记不能超过 50,000 个字符");
  }

  const courseName =
    typeof courseNameValue === "string" ? courseNameValue.trim() : "";
  if (courseName.length < 1 || courseName.length > MAX_COURSE_NAME_LENGTH) {
    return validationError("课程名称需为 1—50 个字符");
  }

  const school = typeof schoolValue === "string" ? schoolValue.trim() : "";
  if (school.length > MAX_SCHOOL_LENGTH) {
    return validationError("学校名称不能超过 80 个字符");
  }

  const fileError = await validateFile(file);
  if (fileError) {
    return errorResponse(fileError);
  }

  const sessionId = await ensureSession();
  const courseId = randomUUID();
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (payload: object) => {
        controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
      };

      try {
        const parseStartedAt = performance.now();
        send({ type: "progress", stage: "parse", percent: 15 });

        const pages = await parseCourseDocument(file);
        send({ type: "progress", stage: "parse", percent: 45 });
        logRequest({
          requestId,
          courseId,
          stage: "parse",
          durationMs: elapsedMs(parseStartedAt),
          model: getModelName(),
        });

        const noteParagraphs = splitNoteParagraphs(notesValue);
        const sourceRecords = buildSources(courseId, pages, noteParagraphs);

        send({ type: "progress", stage: "concepts", percent: 55 });

        const conceptsStartedAt = performance.now();
        const conceptInputs: ConceptSourceInput[] = sourceRecords.map(
          ({ id, label, title, text }) => ({ id, label, title, text }),
        );
        const extractedConcepts = await generateConcepts(conceptInputs);

        send({ type: "progress", stage: "index", percent: 85 });
        logRequest({
          requestId,
          courseId,
          stage: "concepts",
          durationMs: elapsedMs(conceptsStartedAt),
          model: getModelName(),
        });

        const sourceMap = new Map(
          sourceRecords.map((source) => [source.id, source]),
        );
        const conceptPlans = extractedConcepts.map((concept) => ({
          ...concept,
          conceptId: randomUUID(),
        }));
        const focusCandidates = buildFocusPoints(
          conceptPlans.map((concept) => ({
            id: concept.conceptId,
            name: concept.name,
            sourceIds: concept.sourceIds,
          })),
          sourceRecords,
        );

        db.transaction((tx) => {
          tx.insert(courses)
            .values({
              id: courseId,
              sessionId,
              name: courseName,
              school: school || null,
              status: "ready",
              createdAt: new Date(),
            })
            .run();

          tx.insert(sources)
            .values(
              sourceRecords.map((source) => ({
                id: source.id,
                courseId,
                type: source.type,
                pageNumber: source.pageNumber,
                paragraphIndex: source.paragraphIndex,
                title: source.title,
                text: source.text,
              })),
            )
            .run();

          for (const concept of conceptPlans) {
            tx.insert(conceptsTable)
              .values({
                id: concept.conceptId,
                courseId,
                name: concept.name,
                summary: concept.summary,
                masteryState: "unlearned",
                masteryScore: 0,
              })
              .run();

            for (const sourceId of concept.sourceIds) {
              const source = sourceMap.get(sourceId);

              if (!source) {
                continue;
              }

              const evidenceId = randomUUID();

              tx.insert(evidences)
                .values({
                  id: evidenceId,
                  courseId,
                  sourceId,
                  quote: source.text.slice(0, 180),
                  relevance: concept.confidence,
                })
                .run();

              tx.insert(conceptEvidences)
                .values({
                  conceptId: concept.conceptId,
                  evidenceId,
                  role: "primary",
                })
                .run();
            }
          }

          if (focusCandidates.length > 0) {
            tx.insert(focusPointsTable)
              .values(
                focusCandidates.map((focusPoint) => ({
                  id: randomUUID(),
                  courseId,
                  conceptId: focusPoint.conceptId,
                  score: focusPoint.score,
                  reasonsJson: JSON.stringify(focusPoint.reasons),
                })),
              )
              .run();
          }
        });

        send({ type: "complete", courseId });
        logRequest({
          requestId,
          courseId,
          stage: "process_complete",
          durationMs: elapsedMs(startedAt),
          model: getModelName(),
        });
      } catch (error) {
        const event = errorEvent(error);

        logRequest(
          {
            requestId,
            courseId,
            stage: "process_error",
            durationMs: elapsedMs(startedAt),
            errorCode: event.code,
            model: getModelName(),
          },
          "error",
        );

        send(event);
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: NDJSON_HEADERS,
  });
}
