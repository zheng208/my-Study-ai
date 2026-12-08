import type { ApiFailure } from "../../shared/contracts/api";

export const API_ERROR_CODES = {
  invalidRequest: "INVALID_REQUEST",
  methodNotAllowed: "METHOD_NOT_ALLOWED",
  payloadTooLarge: "PAYLOAD_TOO_LARGE",
  rateLimited: "RATE_LIMITED",
  notConfigured: "MODEL_NOT_CONFIGURED",
  modelTimeout: "MODEL_TIMEOUT",
  modelError: "MODEL_ERROR",
  invalidModelOutput: "INVALID_MODEL_OUTPUT",
  reportInsufficientData: "REPORT_DATA_INSUFFICIENT",
  internalError: "INTERNAL_ERROR",
} as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[keyof typeof API_ERROR_CODES];

export interface SuccessMeta {
  requestId: string;
  promptVersion: string;
  promptBuiltAt?: string;
  modelAlias?: string;
}

export function jsonResponse(body: unknown, status: number, requestId: string): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-request-id": requestId,
    },
  });
}

export function successResponse(data: unknown, meta: SuccessMeta): Response {
  return jsonResponse({ ok: true, data, meta }, 200, meta.requestId);
}

export interface FailureOptions {
  status?: number;
  fieldErrors?: Record<string, string>;
  retryAfterSeconds?: number;
}

export function failureResponse(
  code: ApiErrorCode,
  message: string,
  retryable: boolean,
  requestId: string,
  options: FailureOptions = {},
): Response {
  const body: ApiFailure = {
    ok: false,
    error: {
      code,
      message,
      retryable,
      ...(options.fieldErrors ? { fieldErrors: options.fieldErrors } : {}),
      ...(options.retryAfterSeconds !== undefined
        ? { retryAfterSeconds: options.retryAfterSeconds }
        : {}),
    },
    meta: { requestId },
  };
  return jsonResponse(body, options.status ?? 400, requestId);
}
