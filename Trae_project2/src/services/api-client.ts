import {
  apiFailureSchema,
  apiSuccessMetaSchema,
  evaluateAnswerRequestSchema,
  evaluateAnswerResponseSchema,
  generateReportRequestSchema,
  generateReportResponseSchema,
  generateSessionRequestSchema,
  generateSessionResponseSchema,
} from "../../shared/contracts/api";
import type {
  ApiSuccessMeta,
  EvaluateAnswerResponse,
  GenerateReportResponse,
  GenerateSessionResponse,
} from "../../shared/contracts/api";

export const GENERATE_SESSION_ENDPOINT = "/api/generate-session";
export const EVALUATE_ANSWER_ENDPOINT = "/api/evaluate-answer";
export const GENERATE_REPORT_ENDPOINT = "/api/generate-report";
export const CLIENT_APP_VERSION = "0.1.0";

export const API_CLIENT_ERRORS = {
  invalidRequest: "INVALID_REQUEST",
  network: "NETWORK_ERROR",
  invalidResponse: "INVALID_RESPONSE",
} as const;

export const API_ERROR_MESSAGES: Record<string, string> = {
  INVALID_REQUEST: "提交的内容没有通过服务端校验，请检查后重试。",
  PAYLOAD_TOO_LARGE: "提交内容过长，请精简后再试。",
  RATE_LIMITED: "请求过于频繁，请稍后再试。",
  MODEL_NOT_CONFIGURED: "模型服务尚未配置，暂时无法完成本次请求。",
  MODEL_TIMEOUT: "模型响应超时，请重试。",
  MODEL_ERROR: "模型服务暂时不可用，请重试。",
  INVALID_MODEL_OUTPUT: "模型输出未通过校验，没有保存任何结果，请重试。",
  REPORT_DATA_INSUFFICIENT: "本轮没有可评估的数据，无法生成报告。",
  INTERNAL_ERROR: "服务暂时不可用，请稍后重试。",
  NETWORK_ERROR: "网络连接失败，请检查网络后重试。",
  INVALID_RESPONSE: "服务返回了无法识别的内容，请重试。",
};

const generateSessionSuccessSchema = generateSessionResponseSchema;
const evaluateAnswerSuccessSchema = evaluateAnswerResponseSchema;
const generateReportSuccessSchema = generateReportResponseSchema;

export interface ApiSuccessResult<T> {
  ok: true;
  response: T;
  meta: ApiSuccessMeta;
  status: number;
}

export interface ApiFailureResult {
  ok: false;
  code: string;
  message: string;
  retryable: boolean;
  status?: number;
  requestId?: string;
  fieldErrors?: Record<string, string>;
  retryAfterSeconds?: number;
}

export type ApiResult<T> = ApiSuccessResult<T> | ApiFailureResult;
export type GenerateSessionApiResult = ApiResult<GenerateSessionResponse>;
export type EvaluateAnswerApiResult = ApiResult<EvaluateAnswerResponse>;
export type GenerateReportApiResult = ApiResult<GenerateReportResponse>;

export interface ApiClientDeps {
  fetchImpl?: (input: string, init: RequestInit) => Promise<Response>;
  endpoint?: string;
  /** 客户端等待上限；必须晚于服务端模型超时、早于平台硬上限。 */
  timeoutMs?: number;
}

// Provider 45 秒 → 客户端 55 秒 → 部署平台约 60 秒。
export const DEFAULT_REQUEST_TIMEOUT_MS = 55_000;

interface FailureDetails {
  retryable?: boolean;
  status?: number;
  requestId?: string;
  fieldErrors?: Record<string, string>;
  retryAfterSeconds?: number;
  /** 覆盖错误码默认文案；用于区分“网络失败”和“客户端等待超时”。 */
  message?: string;
}

interface SafeParseSchema<T> {
  safeParse(value: unknown): { success: true; data: T } | { success: false };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function failure(
  code: string,
  fallbackMessage: string,
  details: FailureDetails = {},
): ApiFailureResult {
  return {
    ok: false,
    code,
    message: details.message ?? API_ERROR_MESSAGES[code] ?? fallbackMessage,
    retryable: details.retryable ?? true,
    ...(details.status !== undefined ? { status: details.status } : {}),
    ...(details.requestId !== undefined ? { requestId: details.requestId } : {}),
    ...(details.fieldErrors ? { fieldErrors: details.fieldErrors } : {}),
    ...(details.retryAfterSeconds !== undefined
      ? { retryAfterSeconds: details.retryAfterSeconds }
      : {}),
  };
}

function defaultFetch(input: string, init: RequestInit): Promise<Response> {
  return globalThis.fetch(input, init);
}

/**
 * 平台或网关可能先于应用返回超时/错误，且响应体不符合应用契约
 * （例如 504 {"error":"request_timeout"}）。这里按 HTTP 状态兜底，
 * 避免用户只看到“无法识别的内容”。
 */
export function failureFromHttpStatus(status: number): ApiFailureResult {
  if (status === 504) {
    return failure("MODEL_TIMEOUT", "模型响应超时，请重试。", { retryable: true, status });
  }
  if (status === 502 || status === 503) {
    return failure("MODEL_ERROR", "模型服务暂时不可用，请重试。", {
      retryable: true,
      status,
    });
  }
  if (status === 429) {
    return failure("RATE_LIMITED", "请求过于频繁，请稍后再试。", { retryable: true, status });
  }
  if (status === 408) {
    return failure("NETWORK_ERROR", "请求超时，请检查网络后重试。", {
      retryable: true,
      status,
      message: "请求超时，请检查网络后重试。",
    });
  }
  return failure("INTERNAL_ERROR", "服务暂时不可用，请稍后重试。", {
    retryable: status >= 500,
    status,
  });
}

async function postValidated<TRequest extends { requestId: string }, TResponse>(
  endpoint: string,
  requestSchema: SafeParseSchema<TRequest>,
  responseSchema: SafeParseSchema<TResponse>,
  rawRequest: unknown,
  deps: ApiClientDeps,
  fallbackMessage: string,
): Promise<ApiResult<TResponse>> {
  const parsedRequest = requestSchema.safeParse(rawRequest);
  if (!parsedRequest.success) {
    return failure(API_CLIENT_ERRORS.invalidRequest, fallbackMessage, { retryable: false });
  }

  const fetchImpl = deps.fetchImpl ?? defaultFetch;
  const controller = new AbortController();
  const timeoutMs = deps.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  let payload: unknown;
  try {
    try {
      response = await fetchImpl(deps.endpoint ?? endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-request-id": parsedRequest.data.requestId,
        },
        body: JSON.stringify(parsedRequest.data),
        signal: controller.signal,
      });
    } catch {
      return failure(API_CLIENT_ERRORS.network, fallbackMessage, {
        retryable: true,
        ...(controller.signal.aborted
          ? { message: "请求超时，请检查网络后重试。" }
          : {}),
      });
    }

    try {
      payload = await response.json();
    } catch {
      if (controller.signal.aborted) {
        return failure(API_CLIENT_ERRORS.network, fallbackMessage, {
          retryable: true,
          message: "请求超时，请检查网络后重试。",
        });
      }
      if (!response.ok) return failureFromHttpStatus(response.status);
      return failure(API_CLIENT_ERRORS.invalidResponse, fallbackMessage, {
        retryable: true,
        status: response.status,
      });
    }
  } finally {
    clearTimeout(timer);
  }

  if (isRecord(payload) && payload["ok"] === true) {
    const success = responseSchema.safeParse(payload["data"]);
    const meta = apiSuccessMetaSchema.safeParse(payload["meta"]);
    if (!success.success || !meta.success) {
      return failure(API_CLIENT_ERRORS.invalidResponse, fallbackMessage, {
        retryable: true,
        status: response.status,
      });
    }
    return {
      ok: true,
      response: success.data,
      meta: meta.data,
      status: response.status,
    };
  }

  if (isRecord(payload) && payload["ok"] === false) {
    const parsedFailure = apiFailureSchema.safeParse(payload);
    if (!parsedFailure.success) {
      if (!response.ok) return failureFromHttpStatus(response.status);
      return failure(API_CLIENT_ERRORS.invalidResponse, fallbackMessage, {
        retryable: true,
        status: response.status,
      });
    }
    const { code, retryable, fieldErrors, retryAfterSeconds } = parsedFailure.data.error;
    return failure(code, fallbackMessage, {
      retryable,
      status: response.status,
      requestId: parsedFailure.data.meta.requestId,
      ...(fieldErrors ? { fieldErrors } : {}),
      ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
    });
  }

  // 平台/网关超时等非标准响应：按 HTTP 状态给出可诊断的错误。
  if (!response.ok) return failureFromHttpStatus(response.status);

  return failure(API_CLIENT_ERRORS.invalidResponse, fallbackMessage, {
    retryable: true,
    status: response.status,
  });
}

export async function requestGenerateSession(
  rawRequest: unknown,
  deps: ApiClientDeps = {},
): Promise<GenerateSessionApiResult> {
  return postValidated(
    GENERATE_SESSION_ENDPOINT,
    generateSessionRequestSchema,
    generateSessionSuccessSchema,
    rawRequest,
    deps,
    "生成请求失败，请重试。",
  );
}

export async function requestEvaluateAnswer(
  rawRequest: unknown,
  deps: ApiClientDeps = {},
): Promise<EvaluateAnswerApiResult> {
  return postValidated(
    EVALUATE_ANSWER_ENDPOINT,
    evaluateAnswerRequestSchema,
    evaluateAnswerSuccessSchema,
    rawRequest,
    deps,
    "评估请求失败，请重试。",
  );
}

export async function requestGenerateReport(
  rawRequest: unknown,
  deps: ApiClientDeps = {},
): Promise<GenerateReportApiResult> {
  return postValidated(
    GENERATE_REPORT_ENDPOINT,
    generateReportRequestSchema,
    generateReportSuccessSchema,
    rawRequest,
    deps,
    "报告请求失败，请重试。",
  );
}
