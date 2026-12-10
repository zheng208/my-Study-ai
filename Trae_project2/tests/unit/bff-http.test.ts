import { describe, expect, it } from "vitest";
import {
  apiFailureSchema,
  apiSuccessSchema,
  generateSessionResponseSchema,
} from "../../shared/contracts/api";
import { SCORING_VERSION } from "../../shared/contracts/domain";
import {
  API_ERROR_CODES,
  failureResponse,
  successResponse,
} from "../../server/http/response";
import {
  createGenerateSessionHandler,
  type GenerateSessionHandlerDeps,
} from "../../server/http/generate-session-handler";
import { createRequestId, resolveRequestId } from "../../server/http/request-id";
import { LlmProviderError } from "../../server/llm/provider";
import {
  bucketKeyForClient,
  createRateLimiter,
} from "../../server/security/rate-limit";
import { TEST_DATE, TEST_PROMPT_VERSION } from "./fixtures";
import {
  createGenerateRequest,
  createModelOutput,
  sequenceProvider,
} from "./generation-fixtures";

function makeHandler(
  overrides: Partial<GenerateSessionHandlerDeps> = {},
): ReturnType<typeof createGenerateSessionHandler> {
  return createGenerateSessionHandler({
    provider: sequenceProvider([JSON.stringify(createModelOutput())]),
    limiter: createRateLimiter({ limit: 10, windowMs: 60_000 }),
    scoringVersion: SCORING_VERSION,
    promptVersion: TEST_PROMPT_VERSION,
    now: () => new Date(TEST_DATE),
    requestId: () => "req-test",
    ...overrides,
  });
}

function postRequest(
  body: unknown,
  headers: Record<string, string> = {},
): Request {
  return new Request("http://localhost/api/generate-session", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

async function readFailure(response: Response) {
  return apiFailureSchema.parse(await response.json());
}

describe("生成接口 HTTP 层", () => {
  it("合法请求返回 200 和可校验的成功体", async () => {
    const response = await makeHandler()(postRequest(createGenerateRequest()));

    expect(response.status).toBe(200);
    expect(response.headers.get("x-request-id")).toBe("req-test");
    expect(response.headers.get("cache-control")).toBe("no-store");

    const body = apiSuccessSchema(generateSessionResponseSchema).parse(await response.json());
    expect(body.ok).toBe(true);
    expect(body.data.questions).toHaveLength(8);
    expect(body.meta).toMatchObject({
      requestId: "req-test",
      promptVersion: TEST_PROMPT_VERSION,
      modelAlias: "test-model",
    });
  });

  it("整体生成超过预算时返回结构化 MODEL_TIMEOUT，而不是等待网关", async () => {
    const hangingProvider = {
      providerName: "test-provider",
      modelAlias: "test-model",
      complete: () => new Promise<string>(() => {}),
    };

    const response = await makeHandler({
      provider: hangingProvider,
      requestTimeoutMs: 5,
    })(postRequest(createGenerateRequest()));

    expect(response.status).toBe(504);
    const body = await readFailure(response);
    expect(body.error.code).toBe(API_ERROR_CODES.modelTimeout);
    expect(body.error.retryable).toBe(true);
  });

  it("回显合法请求 ID，非法请求头不进入响应", async () => {
    const handler = makeHandler({ requestId: undefined });
    const echoed = await handler(postRequest(createGenerateRequest(), { "x-request-id": "trace-123" }));
    expect(echoed.headers.get("x-request-id")).toBe("trace-123");

    const invalid = await handler(postRequest(createGenerateRequest(), { "x-request-id": "bad id!" }));
    expect(invalid.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("非 POST 请求返回 405，不读取请求体", async () => {
    const response = await makeHandler()(
      new Request("http://localhost/api/generate-session", { method: "GET" }),
    );
    expect(response.status).toBe(405);
    expect(await readFailure(response)).toMatchObject({
      error: { code: API_ERROR_CODES.methodNotAllowed, retryable: false },
    });
  });

  it("请求体读取失败返回 400，不抛出未处理异常", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.error(new Error("body broken"));
      },
    });
    const init: RequestInit & { duplex: "half" } = {
      method: "POST",
      body: stream,
      duplex: "half",
    };
    const request = new Request("http://localhost/api/generate-session", init);

    const response = await makeHandler()(request);
    expect(response.status).toBe(400);
    expect(await readFailure(response)).toMatchObject({
      error: { code: API_ERROR_CODES.invalidRequest, retryable: true },
    });
  });

  it("非法 JSON 和 Schema 不合法都返回 400，且不回显用户内容", async () => {
    const handler = makeHandler();

    const badJson = await handler(postRequest("{"));
    expect(badJson.status).toBe(400);
    const badJsonBody = await readFailure(badJson);
    expect(badJsonBody.error.code).toBe(API_ERROR_CODES.invalidRequest);
    expect(badJsonBody.error.message).not.toContain("{");

    const badShape = await handler(postRequest({ requestId: "x", project: { title: "秘密项目" } }));
    expect(badShape.status).toBe(400);
    const badShapeBody = await readFailure(badShape);
    expect(badShapeBody.error.fieldErrors).toBeDefined();
    expect(Object.keys(badShapeBody.error.fieldErrors ?? {}).length).toBeGreaterThan(0);
    expect(JSON.stringify(badShapeBody)).not.toContain("秘密项目");
  });

  it("超过大小上限返回 413", async () => {
    const response = await makeHandler({ maxBodyChars: 10 })(postRequest(createGenerateRequest()));
    expect(response.status).toBe(413);
    expect(await readFailure(response)).toMatchObject({
      error: { code: API_ERROR_CODES.payloadTooLarge },
    });
  });

  it("限流和未配置模型分别返回 429 / 503", async () => {
    const limited = await makeHandler({
      limiter: { check: () => ({ allowed: false, retryAfterSeconds: 7 }) },
    })(postRequest(createGenerateRequest()));
    expect(limited.status).toBe(429);
    expect(await readFailure(limited)).toMatchObject({
      error: { code: API_ERROR_CODES.rateLimited, retryable: true, retryAfterSeconds: 7 },
    });

    const notConfigured = await makeHandler({ provider: null })(
      postRequest(createGenerateRequest()),
    );
    expect(notConfigured.status).toBe(503);
    expect(await readFailure(notConfigured)).toMatchObject({
      error: { code: API_ERROR_CODES.notConfigured, retryable: false },
    });
  });

  it("模型超时、模型错误和未知异常使用稳定错误码", async () => {
    const timeout = await makeHandler({
      provider: {
        providerName: "p",
        modelAlias: "m",
        complete: async () => {
          throw new LlmProviderError("timeout", "超时");
        },
      },
    })(postRequest(createGenerateRequest()));
    expect(timeout.status).toBe(504);
    expect(await readFailure(timeout)).toMatchObject({
      error: { code: API_ERROR_CODES.modelTimeout, retryable: true },
    });

    const modelError = await makeHandler({
      provider: {
        providerName: "p",
        modelAlias: "m",
        complete: async () => {
          throw new LlmProviderError("http", "上游错误", 502);
        },
      },
    })(postRequest(createGenerateRequest()));
    expect(modelError.status).toBe(502);
    expect(await readFailure(modelError)).toMatchObject({
      error: { code: API_ERROR_CODES.modelError, retryable: true },
    });

    const internal = await makeHandler({
      provider: {
        providerName: "p",
        modelAlias: "m",
        complete: async () => {
          throw new Error("unexpected");
        },
      },
    })(postRequest(createGenerateRequest()));
    expect(internal.status).toBe(500);
    const internalBody = await readFailure(internal);
    expect(internalBody.error.code).toBe(API_ERROR_CODES.internalError);
    expect(JSON.stringify(internalBody)).not.toContain("unexpected");
  });

  it("模型两次输出非法时返回 502，不返回假题集", async () => {
    const response = await makeHandler({
      provider: sequenceProvider(["不是 JSON", "仍然不是 JSON"]),
    })(postRequest(createGenerateRequest()));
    expect(response.status).toBe(502);
    expect(await readFailure(response)).toMatchObject({
      error: { code: API_ERROR_CODES.invalidModelOutput, retryable: true },
    });
  });

  it("响应辅助函数默认 400，成功体包含 meta", async () => {
    const failure = failureResponse(API_ERROR_CODES.invalidRequest, "请求不合法", false, "req-a");
    expect(failure.status).toBe(400);
    expect(await readFailure(failure)).toMatchObject({ meta: { requestId: "req-a" } });

    const success = successResponse({ value: 1 }, { requestId: "req-b", promptVersion: "v1" });
    expect(success.status).toBe(200);
    expect(await success.json()).toMatchObject({
      ok: true,
      data: { value: 1 },
      meta: { requestId: "req-b", promptVersion: "v1" },
    });
  });
});

describe("请求 ID 与限流", () => {
  it("只接受安全字符的请求 ID，否则生成新的", () => {
    expect(resolveRequestId("trace_1", () => "generated")).toBe("trace_1");
    expect(resolveRequestId("bad id!", () => "generated")).toBe("generated");
    expect(resolveRequestId(null, () => "generated")).toBe("generated");
    expect(createRequestId()).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("固定窗口限流可阻止超额请求，窗口结束后恢复", () => {
    let current = 0;
    const limiter = createRateLimiter({ limit: 2, windowMs: 1000, now: () => current });

    expect(limiter.check("client-a")).toEqual({ allowed: true });
    expect(limiter.check("client-a")).toEqual({ allowed: true });
    expect(limiter.check("client-a")).toEqual({ allowed: false, retryAfterSeconds: 1 });
    expect(limiter.check("client-b")).toEqual({ allowed: true });

    current = 1000;
    expect(limiter.check("client-a")).toEqual({ allowed: true });
  });

  it("限流键不包含明文 IP", () => {
    const first = bucketKeyForClient("203.0.113.7, 10.0.0.1");
    const second = bucketKeyForClient("203.0.113.7");
    const other = bucketKeyForClient("198.51.100.2");

    expect(first).toBe(second);
    expect(first).not.toBe(other);
    expect(first).not.toContain("203.0.113.7");
    expect(bucketKeyForClient(null)).toBe(bucketKeyForClient(""));
  });
});
