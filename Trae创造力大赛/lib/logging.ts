import { randomUUID } from "node:crypto";

export type RequestLogFields = {
  requestId: string;
  courseId?: string;
  stage: string;
  durationMs?: number;
  errorCode?: string;
  model?: string;
};

export function createRequestId(): string {
  return randomUUID();
}

export function getModelName(): string | undefined {
  return process.env.LLM_MODEL?.trim() || undefined;
}

export function elapsedMs(startedAt: number): number {
  return Math.round(performance.now() - startedAt);
}

/**
 * 只输出课程 ID、阶段、耗时、错误码和模型名称，不记录正文、笔记或答案。
 */
export function logRequest(
  fields: RequestLogFields,
  level: "info" | "warn" | "error" = "info",
): void {
  const payload = JSON.stringify({ level, ...fields });

  if (level === "error") {
    console.error(payload);
    return;
  }

  if (level === "warn") {
    console.warn(payload);
    return;
  }

  console.log(payload);
}
