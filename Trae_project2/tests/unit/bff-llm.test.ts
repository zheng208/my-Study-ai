import { describe, expect, it, vi } from "vitest";
import { DEFAULT_LLM_TIMEOUT_MS, readLlmEnv } from "../../server/llm/env";
import {
  PROMPT_VERSION,
  UNTRUSTED_END,
  UNTRUSTED_START,
  buildGenerateSessionPrompt,
  buildRepairPrompt,
} from "../../server/llm/prompt-builder";
import {
  LlmProviderError,
  createOpenAiCompatibleProvider,
} from "../../server/llm/provider";
import type { FetchLike } from "../../server/llm/provider";
import { createGenerateRequest } from "./generation-fixtures";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function recordingFetch(
  response: Response,
): { fetchImpl: FetchLike; calls: Array<{ url: string; init: RequestInit }> } {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  return {
    calls,
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      return response;
    },
  };
}

const baseConfig = {
  baseUrl: "https://llm.example.com/v1/",
  apiKey: "secret-key",
  model: "model-a",
};

describe("模型环境变量", () => {
  it("默认超时早于部署平台硬上限", () => {
    expect(DEFAULT_LLM_TIMEOUT_MS).toBe(25_000);
  });

  it("缺少必需配置时返回 null，不猜测默认值", () => {
    expect(readLlmEnv({})).toBeNull();
    expect(readLlmEnv({ LLM_BASE_URL: "https://x", LLM_MODEL: "m" })).toBeNull();
    expect(readLlmEnv({ LLM_BASE_URL: "https://x", LLM_API_KEY: "k" })).toBeNull();
  });

  it("规范化地址、默认别名和超时", () => {
    const config = readLlmEnv({
      LLM_BASE_URL: "  https://llm.example.com/v1///  ",
      LLM_API_KEY: " key ",
      LLM_MODEL: " model-a ",
    });
    expect(config).toEqual({
      baseUrl: "https://llm.example.com/v1",
      apiKey: "key",
      model: "model-a",
      providerName: "openai-compatible",
      modelAlias: "model-a",
      timeoutMs: DEFAULT_LLM_TIMEOUT_MS,
    });
  });

  it("接受自定义名称与合法超时，非法超时回退默认值", () => {
    const custom = readLlmEnv({
      LLM_BASE_URL: "https://llm.example.com/v1",
      LLM_API_KEY: "key",
      LLM_MODEL: "model-a",
      LLM_PROVIDER_NAME: "custom-provider",
      LLM_MODEL_ALIAS: "alias-a",
      LLM_TIMEOUT_MS: "5000",
    });
    expect(custom).toMatchObject({
      providerName: "custom-provider",
      modelAlias: "alias-a",
      timeoutMs: 5000,
    });

    for (const value of ["abc", "10", "999999"]) {
      expect(
        readLlmEnv({
          LLM_BASE_URL: "https://llm.example.com/v1",
          LLM_API_KEY: "key",
          LLM_MODEL: "model-a",
          LLM_TIMEOUT_MS: value,
        })?.timeoutMs,
      ).toBe(DEFAULT_LLM_TIMEOUT_MS);
    }
  });
});

describe("提示词边界", () => {
  it("系统提示要求纯 JSON，并把材料标记为不可信", () => {
    const prompt = buildGenerateSessionPrompt(createGenerateRequest());
    expect(PROMPT_VERSION).toBe("defense-loop-prompt-v1.0");
    expect(prompt.system).toContain("只输出一个 JSON 对象");
    expect(prompt.system).toContain("不可信数据");
    expect(prompt.user).toContain(UNTRUSTED_START);
    expect(prompt.user).toContain(UNTRUSTED_END);
    expect(prompt.user).toContain("criterion-logic");
    expect(prompt.user).toContain("恰好 8 个问题");
  });

  it("修复提示去重并限制问题数量，不包含用户原文之外的内容", () => {
    const base = buildGenerateSessionPrompt(createGenerateRequest());
    const issues = ["a", "a", "b", ...Array.from({ length: 15 }, (_, index) => `issue-${index}`)];
    const repair = buildRepairPrompt(base, issues);
    expect(repair.system).toBe(base.system);
    expect(repair.user).toContain("不要解释");
    const bulletCount = repair.user.split("\n").filter((line) => line.startsWith("- ")).length;
    expect(bulletCount).toBe(12);
  });
});

describe("OpenAI 兼容 Provider", () => {
  it("发送结构化请求并返回文本内容", async () => {
    const { fetchImpl, calls } = recordingFetch(
      jsonResponse({ choices: [{ message: { content: '{"ok":true}' } }] }),
    );
    const provider = createOpenAiCompatibleProvider(baseConfig, fetchImpl);
    const content = await provider.complete({ system: "system", user: "user" });

    expect(content).toBe('{"ok":true}');
    expect(provider.providerName).toBe("openai-compatible");
    expect(provider.modelAlias).toBe("model-a");
    expect(calls[0]?.url).toBe("https://llm.example.com/v1/chat/completions");
    expect(calls[0]?.init.headers).toMatchObject({ authorization: "Bearer secret-key" });
    const body = JSON.parse(String(calls[0]?.init.body)) as {
      model: string;
      stream: boolean;
      max_tokens: number;
    };
    expect(body).toMatchObject({ model: "model-a", stream: false, max_tokens: 4096 });
  });

  it("支持自定义输出上限，默认 4096", async () => {
    const { fetchImpl, calls } = recordingFetch(
      jsonResponse({ choices: [{ message: { content: "ok" } }] }),
    );
    const provider = createOpenAiCompatibleProvider(baseConfig, fetchImpl);
    await provider.complete({ system: "s", user: "u", maxOutputTokens: 6000 });
    const body = JSON.parse(String(calls[0]?.init.body)) as { max_tokens: number };
    expect(body.max_tokens).toBe(6000);
  });

  it("配置不完整时拒绝创建，避免无密钥请求", () => {
    expect(() =>
      createOpenAiCompatibleProvider({ ...baseConfig, apiKey: "  " }),
    ).toThrowError(LlmProviderError);
    try {
      createOpenAiCompatibleProvider({ ...baseConfig, baseUrl: "" });
    } catch (error) {
      expect(error).toMatchObject({ code: "config" });
    }
  });

  it("HTTP 错误、非法响应和空内容都抛出明确错误", async () => {
    const httpError = createOpenAiCompatibleProvider(
      baseConfig,
      async () => jsonResponse({ error: "rate limited" }, 429),
    );
    await expect(httpError.complete({ system: "s", user: "u" })).rejects.toMatchObject({
      code: "http",
      status: 429,
    });

    const malformedJson = createOpenAiCompatibleProvider(
      baseConfig,
      async () => new Response("not-json", { status: 200 }),
    );
    await expect(malformedJson.complete({ system: "s", user: "u" })).rejects.toMatchObject({
      code: "malformed_response",
    });

    const emptyChoices = createOpenAiCompatibleProvider(
      baseConfig,
      async () => jsonResponse({ choices: [] }),
    );
    await expect(emptyChoices.complete({ system: "s", user: "u" })).rejects.toMatchObject({
      code: "malformed_response",
    });

    const emptyContent = createOpenAiCompatibleProvider(
      baseConfig,
      async () => jsonResponse({ choices: [{ message: { content: "   " } }] }),
    );
    await expect(emptyContent.complete({ system: "s", user: "u" })).rejects.toMatchObject({
      code: "malformed_response",
    });
  });

  it("网络失败映射为 http，超时映射为 timeout", async () => {
    const network = createOpenAiCompatibleProvider(baseConfig, async () => {
      throw new Error("network down");
    });
    await expect(network.complete({ system: "s", user: "u" })).rejects.toMatchObject({
      code: "http",
    });

    const timeoutFetch: FetchLike = (_url, init) =>
      new Promise<Response>((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => {
          reject(new DOMException("Aborted", "AbortError"));
        });
      });
    const timeout = createOpenAiCompatibleProvider(
      { ...baseConfig, timeoutMs: 5 },
      timeoutFetch,
    );
    await expect(timeout.complete({ system: "s", user: "u" })).rejects.toMatchObject({
      code: "timeout",
    });
  });

  it("非正超时回退默认值，自定义别名生效", async () => {
    const { fetchImpl } = recordingFetch(
      jsonResponse({ choices: [{ message: { content: "ok" } }] }),
    );
    const provider = createOpenAiCompatibleProvider(
      { ...baseConfig, timeoutMs: 0, providerName: "custom", modelAlias: "alias" },
      fetchImpl,
    );
    await expect(provider.complete({ system: "s", user: "u" })).resolves.toBe("ok");
    expect(provider.providerName).toBe("custom");
    expect(provider.modelAlias).toBe("alias");
  });

  it("未注入 fetch 时使用全局 fetch", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (input: string) => {
      calls.push(input);
      return jsonResponse({ choices: [{ message: { content: "ok" } }] });
    });
    try {
      const provider = createOpenAiCompatibleProvider(baseConfig);
      await expect(provider.complete({ system: "s", user: "u" })).resolves.toBe("ok");
      expect(calls).toEqual(["https://llm.example.com/v1/chat/completions"]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
