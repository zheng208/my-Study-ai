import { generateSessionRequestSchema } from "../../shared/contracts/api";
import { generateQuestionSet } from "../llm/generate-question-set";
import { PROMPT_VERSION } from "../llm/prompt-builder";
import { LlmProviderError } from "../llm/provider";
import type { LlmProvider } from "../llm/provider";
import { bucketKeyForClient } from "../security/rate-limit";
import type { RateLimiter } from "../security/rate-limit";
import { resolveRequestId } from "./request-id";
import { API_ERROR_CODES, failureResponse, successResponse } from "./response";

export interface GenerateSessionHandlerDeps {
  provider: LlmProvider | null;
  limiter: RateLimiter;
  scoringVersion: string;
  promptVersion?: string;
  now?: () => Date;
  requestId?: (request: Request) => string;
  maxBodyChars?: number;
  /** 整个生成流程（含一次修复调用）的总预算；必须早于部署网关超时。 */
  requestTimeoutMs?: number;
}

const DEFAULT_MAX_BODY_CHARS = 100_000;
const DEFAULT_REQUEST_TIMEOUT_MS = 25_000;

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new LlmProviderError("timeout", "模型请求超时")),
      timeoutMs,
    );
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

export type GenerateSessionHandler = (request: Request) => Promise<Response>;

export function createGenerateSessionHandler(
  deps: GenerateSessionHandlerDeps,
): GenerateSessionHandler {
  const now = deps.now ?? (() => new Date());
  const requestIdFor =
    deps.requestId ?? ((request: Request) => resolveRequestId(request.headers.get("x-request-id")));
  const maxBodyChars = deps.maxBodyChars ?? DEFAULT_MAX_BODY_CHARS;
  const requestTimeoutMs = deps.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;

  return async function handle(request: Request): Promise<Response> {
    const requestId = requestIdFor(request);

    if (request.method !== "POST") {
      return failureResponse(
        API_ERROR_CODES.methodNotAllowed,
        "该接口只接受 POST 请求",
        false,
        requestId,
        { status: 405 },
      );
    }

    const limit = deps.limiter.check(
      bucketKeyForClient(request.headers.get("x-forwarded-for")),
    );
    if (!limit.allowed) {
      return failureResponse(
        API_ERROR_CODES.rateLimited,
        "请求过于频繁，请稍后再试",
        true,
        requestId,
        { status: 429, retryAfterSeconds: limit.retryAfterSeconds },
      );
    }

    let text: string;
    try {
      text = await request.text();
    } catch {
      return failureResponse(
        API_ERROR_CODES.invalidRequest,
        "无法读取请求内容",
        true,
        requestId,
      );
    }

    if (text.length > maxBodyChars) {
      return failureResponse(
        API_ERROR_CODES.payloadTooLarge,
        "请求内容过长",
        false,
        requestId,
        { status: 413 },
      );
    }

    let payload: unknown;
    try {
      payload = JSON.parse(text);
    } catch {
      return failureResponse(
        API_ERROR_CODES.invalidRequest,
        "请求内容必须是合法 JSON",
        false,
        requestId,
      );
    }

    const parsed = generateSessionRequestSchema.safeParse(payload);
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const path = issue.path.join(".") || "request";
        if (!(path in fieldErrors)) fieldErrors[path] = "字段不符合要求";
      }
      return failureResponse(
        API_ERROR_CODES.invalidRequest,
        "请求参数不合法",
        false,
        requestId,
        { status: 400, fieldErrors },
      );
    }

    if (!deps.provider) {
      return failureResponse(
        API_ERROR_CODES.notConfigured,
        "模型服务尚未配置",
        false,
        requestId,
        { status: 503 },
      );
    }

    try {
      const result = await withTimeout(
        generateQuestionSet(parsed.data, deps.provider, {
          scoringVersion: deps.scoringVersion,
          promptVersion: deps.promptVersion ?? PROMPT_VERSION,
          now,
        }),
        requestTimeoutMs,
      );

      if (!result.ok) {
        return failureResponse(
          API_ERROR_CODES.invalidModelOutput,
          "模型输出未通过校验，请重试",
          true,
          requestId,
          { status: 502 },
        );
      }

      return successResponse(result.response, {
        requestId,
        promptVersion: result.promptVersion,
        modelAlias: result.modelAlias,
        promptBuiltAt: now().toISOString(),
      });
    } catch (error) {
      if (error instanceof LlmProviderError) {
        if (error.code === "timeout") {
          return failureResponse(
            API_ERROR_CODES.modelTimeout,
            "模型响应超时，请重试",
            true,
            requestId,
            { status: 504 },
          );
        }
        return failureResponse(
          API_ERROR_CODES.modelError,
          "模型服务暂不可用，请重试",
          true,
          requestId,
          { status: 502 },
        );
      }
      return failureResponse(
        API_ERROR_CODES.internalError,
        "服务暂时不可用",
        false,
        requestId,
        { status: 500 },
      );
    }
  };
}
