import { z } from "zod";

export type LlmProviderErrorCode = "config" | "timeout" | "http" | "malformed_response";

export class LlmProviderError extends Error {
  readonly code: LlmProviderErrorCode;
  readonly status: number | undefined;

  constructor(code: LlmProviderErrorCode, message: string, status?: number) {
    super(message);
    this.name = "LlmProviderError";
    this.code = code;
    this.status = status;
  }
}

export interface LlmCompleteInput {
  system: string;
  user: string;
  /** 输出 token 上限；不传时使用 DEFAULT_MAX_OUTPUT_TOKENS。 */
  maxOutputTokens?: number;
}

export interface LlmProvider {
  readonly providerName: string;
  readonly modelAlias: string;
  complete(input: LlmCompleteInput): Promise<string>;
}

export interface OpenAiCompatibleConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  providerName?: string;
  modelAlias?: string;
  timeoutMs?: number;
}

export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

const completionSchema = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({ content: z.string() }),
      }),
    )
    .min(1),
});

const DEFAULT_TIMEOUT_MS = 25_000;
export const DEFAULT_MAX_OUTPUT_TOKENS = 4096;

export function createOpenAiCompatibleProvider(
  config: OpenAiCompatibleConfig,
  fetchImpl: FetchLike = (input, init) => globalThis.fetch(input, init),
): LlmProvider {
  const baseUrl = config.baseUrl.trim().replace(/\/+$/, "");
  const apiKey = config.apiKey.trim();
  const model = config.model.trim();
  const providerName = config.providerName?.trim() || "openai-compatible";
  const modelAlias = config.modelAlias?.trim() || model;
  const timeoutMs =
    config.timeoutMs !== undefined && config.timeoutMs > 0 ? config.timeoutMs : DEFAULT_TIMEOUT_MS;

  if (!baseUrl || !apiKey || !model) {
    throw new LlmProviderError("config", "模型配置不完整");
  }

  return {
    providerName,
    modelAlias,
    async complete({ system, user, maxOutputTokens }) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetchImpl(`${baseUrl}/chat/completions`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            messages: [
              { role: "system", content: system },
              { role: "user", content: user },
            ],
            temperature: 0.2,
            stream: false,
            response_format: { type: "json_object" },
            max_tokens: maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS,
          }),
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new LlmProviderError("http", "模型服务返回错误状态", response.status);
        }

        let payload: unknown;
        try {
          payload = await response.json();
        } catch {
          throw new LlmProviderError("malformed_response", "模型响应不是合法 JSON");
        }

        const parsed = completionSchema.safeParse(payload);
        if (!parsed.success) {
          throw new LlmProviderError("malformed_response", "模型响应结构不符合预期");
        }

        const content = parsed.data.choices[0]?.message.content.trim() ?? "";
        if (!content) {
          throw new LlmProviderError("malformed_response", "模型返回了空内容");
        }
        return content;
      } catch (error) {
        if (error instanceof LlmProviderError) throw error;
        if (controller.signal.aborted) {
          throw new LlmProviderError("timeout", "模型请求超时");
        }
        throw new LlmProviderError("http", "模型请求失败");
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
