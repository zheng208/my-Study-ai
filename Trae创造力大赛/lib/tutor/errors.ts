import {
  LlmNotConfiguredError,
  LlmOutputError,
  LlmRequestError,
  SourceInvalidError,
} from "@/lib/ai/concepts";

export type TutorApiError = {
  status: number;
  code: string;
  message: string;
};

export function toTutorApiError(error: unknown): TutorApiError {
  if (error instanceof LlmNotConfiguredError) {
    return {
      status: 503,
      code: "LLM_NOT_CONFIGURED",
      message: "模型未配置，请设置 LLM_API_KEY 与 LLM_MODEL 后重试",
    };
  }

  if (error instanceof SourceInvalidError) {
    return {
      status: 502,
      code: "SOURCE_INVALID",
      message: "无法确认回答来源，请重试",
    };
  }

  if (error instanceof LlmOutputError || error instanceof LlmRequestError) {
    return {
      status: 504,
      code: "LLM_TIMEOUT",
      message: "模型响应超时，请重试",
    };
  }

  return {
    status: 500,
    code: "TUTOR_FAILED",
    message: "学习教练暂时不可用，请重试",
  };
}
