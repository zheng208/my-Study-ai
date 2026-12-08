import { describe, expect, it } from "vitest";
import {
  apiFailureSchema,
  apiSuccessSchema,
  evaluateAnswerResponseSchema,
} from "../../shared/contracts/api";
import {
  API_ERROR_CODES,
} from "../../server/http/response";
import { createEvaluateAnswerHandler } from "../../server/http/evaluate-answer-handler";
import { evaluateAnswer, normalizeEvaluation } from "../../server/llm/evaluate-answer";
import { buildEvaluateAnswerPrompt } from "../../server/llm/prompt-builder";
import { LlmProviderError } from "../../server/llm/provider";
import { createRateLimiter } from "../../server/security/rate-limit";
import { sequenceProvider } from "./generation-fixtures";
import {
  createEvaluateRequest,
  createEvaluationOutput,
} from "./practice-fixtures";
import { TEST_PROMPT_VERSION } from "./fixtures";

function postRequest(body: unknown): Request {
  return new Request("http://localhost/api/evaluate-answer", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function makeHandler(
  overrides: Partial<Parameters<typeof createEvaluateAnswerHandler>[0]> = {},
) {
  return createEvaluateAnswerHandler({
    provider: sequenceProvider([JSON.stringify(createEvaluationOutput())]),
    limiter: createRateLimiter({ limit: 10, windowMs: 60_000 }),
    promptVersion: TEST_PROMPT_VERSION,
    now: () => new Date("2026-12-08T00:00:00.000Z"),
    requestId: () => "req-eval",
    ...overrides,
  });
}

describe("评估归一化", () => {
  it("补齐遗漏的预期证据，按缺失处理", () => {
    const request = createEvaluateRequest();
    const output = createEvaluationOutput({
      evidence: [
        {
          evidenceId: "question-1-critical",
          status: "covered",
          answerQuote: "同一任务的对比测试",
          reason: "给出了对比",
        },
      ],
      gaps: [],
      followUp: { needed: false },
    });

    const normalized = normalizeEvaluation(request, output);
    expect(normalized).not.toBeNull();
    if (!normalized) return;
    expect(normalized.evidence).toHaveLength(2);
    expect(normalized.evidence[1]).toMatchObject({
      evidenceId: "question-1-normal",
      status: "missing",
    });
    expect(normalized.completeness).toEqual({
      expectedEvidenceCount: 2,
      assessedEvidenceCount: 1,
    });
  });

  it("忽略不存在的证据 ID 与重复 ID，并校验回答原句", () => {
    const request = createEvaluateRequest();
    const output = createEvaluationOutput({
      evidence: [
        {
          evidenceId: "question-1-critical",
          status: "covered",
          answerQuote: "根本不存在的句子",
          reason: "引用不真实",
        },
        {
          evidenceId: "not-expected",
          status: "covered",
          reason: "不存在",
        },
        {
          evidenceId: "question-1-critical",
          status: "missing",
          reason: "重复",
        },
      ],
      gaps: [],
      followUp: { needed: false },
    });

    const normalized = normalizeEvaluation(request, output);
    expect(normalized).not.toBeNull();
    if (!normalized) return;
    expect(normalized.evidence).toHaveLength(2);
    const critical = normalized.evidence[0];
    expect(critical?.status).toBe("covered");
    expect(critical?.answerQuote).toBeUndefined();
    expect(normalized.completeness.assessedEvidenceCount).toBe(1);
  });

  it("按确定性规则重算缺口严重度并忽略已覆盖证据", () => {
    const request = createEvaluateRequest();
    const output = createEvaluationOutput({
      evidence: [
        { evidenceId: "question-1-critical", status: "missing", reason: "关键证据缺失" },
        { evidenceId: "question-1-normal", status: "covered", reason: "已覆盖" },
      ],
      gaps: [
        {
          evidenceId: "question-1-critical",
          missingEvidence: "缺少关键数据",
          impact: "论证无法成立",
          suggestion: "补充关键数据",
        },
        {
          evidenceId: "question-1-critical",
          missingEvidence: "重复缺口",
          impact: "重复",
          suggestion: "重复",
        },
        {
          evidenceId: "question-1-normal",
          missingEvidence: "不应出现",
          impact: "已覆盖",
          suggestion: "忽略",
        },
      ],
      followUp: { needed: false },
    });

    const normalized = normalizeEvaluation(request, output);
    expect(normalized).not.toBeNull();
    if (!normalized) return;
    expect(normalized.gaps).toHaveLength(1);
    expect(normalized.gaps[0]).toMatchObject({
      evidenceId: "question-1-critical",
      severity: "high",
      dimension: "logic",
    });
  });

  it("空回答不保留任何引用原句", () => {
    const normalized = normalizeEvaluation(
      createEvaluateRequest({
        answer: {
          id: "answer-empty",
          questionId: "question-1",
          kind: "main",
          text: "",
          skipped: true,
          submittedAt: "2026-12-08T00:00:00.000Z",
          durationSeconds: 0,
        },
      }),
      createEvaluationOutput(),
    );
    expect(normalized).not.toBeNull();
    if (!normalized) return;
    expect(normalized.evidence.every((item) => item.answerQuote === undefined)).toBe(true);
    expect(normalized.gaps.every((gap) => gap.answerQuote === undefined)).toBe(true);
  });

  it("模型遗漏关键缺失缺口时用确定性文案补齐", () => {
    const normalized = normalizeEvaluation(
      createEvaluateRequest(),
      createEvaluationOutput({
        evidence: [
          { evidenceId: "question-1-critical", status: "missing", reason: "关键证据缺失" },
          { evidenceId: "question-1-normal", status: "covered", reason: "已覆盖" },
        ],
        gaps: [],
        followUp: { needed: false },
      }),
    );
    expect(normalized?.gaps).toHaveLength(1);
    expect(normalized?.gaps[0]).toMatchObject({
      evidenceId: "question-1-critical",
      severity: "high",
    });
  });

  it("追问回答、达到上限或目标证据无效时强制不再追问", () => {
    const request = createEvaluateRequest();
    const output = createEvaluationOutput();

    expect(
      normalizeEvaluation({ ...request, mode: "followup" }, output)?.followUp,
    ).toEqual({ needed: false });
    expect(
      normalizeEvaluation({ ...request, followUpCountThisRound: 3 }, output)?.followUp,
    ).toEqual({ needed: false });
    expect(
      normalizeEvaluation(
        request,
        createEvaluationOutput({
          followUp: {
            needed: true,
            text: "追问",
            targetEvidenceIds: ["not-expected"],
          },
        }),
      )?.followUp,
    ).toEqual({ needed: false });
  });

  it("合法追问保留文本和目标证据", () => {
    const normalized = normalizeEvaluation(
      createEvaluateRequest(),
      createEvaluationOutput(),
    );
    expect(normalized?.followUp).toEqual({
      needed: true,
      text: "你们记录了几次延误，范围如何？",
      targetEvidenceIds: ["question-1-normal"],
    });
  });

  it("追问模式提示词标记补充回答与既有追问", () => {
    const prompt = buildEvaluateAnswerPrompt(
      createEvaluateRequest({
        mode: "followup",
        existingFollowUp: { id: "followup-1", text: "上次的追问" },
      }),
    );
    expect(prompt.user).toContain("追问补充回答");
    expect(prompt.user).toContain("上次的追问");
  });
});

describe("评估模型调用", () => {
  it("首次输出非法 JSON 时修复一次并返回结果", async () => {
    const provider = sequenceProvider([
      "不是 JSON",
      JSON.stringify(createEvaluationOutput()),
    ]);
    const result = await evaluateAnswer(createEvaluateRequest(), provider, {
      promptVersion: TEST_PROMPT_VERSION,
    });

    expect(result.ok).toBe(true);
    expect(provider.calls).toBe(2);
    if (!result.ok) return;
    expect(result.response.evidence).toHaveLength(2);
  });

  it("两次输出都不合法时返回明确错误，不生成假评估", async () => {
    const provider = sequenceProvider(["不是 JSON", "仍然不是 JSON"]);
    const result = await evaluateAnswer(createEvaluateRequest(), provider, {
      promptVersion: TEST_PROMPT_VERSION,
    });
    expect(result).toEqual({ ok: false, code: "INVALID_MODEL_OUTPUT" });
  });
});

describe("评估接口 HTTP 层", () => {
  it("合法请求返回 200 与可校验响应", async () => {
    const response = await makeHandler()(postRequest(createEvaluateRequest()));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");

    const body = apiSuccessSchema(evaluateAnswerResponseSchema).parse(await response.json());
    expect(body.ok).toBe(true);
    expect(body.data.evidence).toHaveLength(2);
    expect(body.meta).toMatchObject({
      requestId: "req-eval",
      promptVersion: TEST_PROMPT_VERSION,
      modelAlias: "test-model",
    });
  });

  it("非法请求、限流与未配置模型返回稳定错误", async () => {
    const handler = makeHandler();
    const invalid = await handler(postRequest({ requestId: "" }));
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toMatchObject({
      error: { code: API_ERROR_CODES.invalidRequest },
    });

    const limited = await makeHandler({
      provider: sequenceProvider([JSON.stringify(createEvaluationOutput())]),
      limiter: { check: () => ({ allowed: false, retryAfterSeconds: 5 }) },
    })(postRequest(createEvaluateRequest()));
    expect(limited.status).toBe(429);
    expect(await limited.json()).toMatchObject({
      error: { code: API_ERROR_CODES.rateLimited, retryAfterSeconds: 5 },
    });

    const notConfigured = await makeHandler({ provider: null })(
      postRequest(createEvaluateRequest()),
    );
    expect(notConfigured.status).toBe(503);
    expect(await notConfigured.json()).toMatchObject({
      error: { code: API_ERROR_CODES.notConfigured },
    });
  });

  it("模型超时与非法输出分别返回 504 / 502", async () => {
    const timeout = await makeHandler({
      provider: {
        providerName: "p",
        modelAlias: "m",
        complete: async () => {
          throw new LlmProviderError("timeout", "超时");
        },
      },
    })(postRequest(createEvaluateRequest()));
    expect(timeout.status).toBe(504);
    expect(await readFailure(timeout)).toMatchObject({
      error: { code: API_ERROR_CODES.modelTimeout, retryable: true },
    });

    const invalid = await makeHandler({
      provider: sequenceProvider(["不是 JSON", "仍然不是 JSON"]),
    })(postRequest(createEvaluateRequest()));
    expect(invalid.status).toBe(502);
    expect(await readFailure(invalid)).toMatchObject({
      error: { code: API_ERROR_CODES.invalidModelOutput, retryable: true },
    });
  });

  it("非 POST 返回 405，请求体超限返回 413", async () => {
    const handler = makeHandler();
    const method = await handler(
      new Request("http://localhost/api/evaluate-answer", { method: "GET" }),
    );
    expect(method.status).toBe(405);

    const tooLarge = await makeHandler({
      provider: sequenceProvider([JSON.stringify(createEvaluationOutput())]),
      limiter: createRateLimiter({ limit: 10, windowMs: 60_000 }),
      maxBodyChars: 10,
    })(postRequest(createEvaluateRequest()));
    expect(tooLarge.status).toBe(413);
  });
});

async function readFailure(response: Response) {
  return apiFailureSchema.parse(await response.json());
}
