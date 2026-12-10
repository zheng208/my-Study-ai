// 实测部署平台网关约 30 秒即返回 504，必须更早结束模型调用才能返回应用结构化错误。
export const DEFAULT_LLM_TIMEOUT_MS = 25_000;
const MIN_LLM_TIMEOUT_MS = 1_000;
const MAX_LLM_TIMEOUT_MS = 120_000;

export interface LlmEnvConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  providerName: string;
  modelAlias: string;
  timeoutMs: number;
}

function parseTimeout(raw: string | undefined): number {
  if (!raw) return DEFAULT_LLM_TIMEOUT_MS;
  const parsed = Number(raw.trim());
  if (!Number.isFinite(parsed) || parsed < MIN_LLM_TIMEOUT_MS || parsed > MAX_LLM_TIMEOUT_MS) {
    return DEFAULT_LLM_TIMEOUT_MS;
  }
  return Math.trunc(parsed);
}

export function readLlmEnv(
  env: Record<string, string | undefined>,
): LlmEnvConfig | null {
  const baseUrl = env.LLM_BASE_URL?.trim().replace(/\/+$/, "") ?? "";
  const apiKey = env.LLM_API_KEY?.trim() ?? "";
  const model = env.LLM_MODEL?.trim() ?? "";
  if (!baseUrl || !apiKey || !model) return null;

  return {
    baseUrl,
    apiKey,
    model,
    providerName: env.LLM_PROVIDER_NAME?.trim() || "openai-compatible",
    modelAlias: env.LLM_MODEL_ALIAS?.trim() || model,
    timeoutMs: parseTimeout(env.LLM_TIMEOUT_MS),
  };
}
