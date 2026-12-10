import { describe, expect, it } from "vitest";
import {
  API_CLIENT_ERRORS,
  EVALUATE_ANSWER_ENDPOINT,
  GENERATE_REPORT_ENDPOINT,
  GENERATE_SESSION_ENDPOINT,
  requestEvaluateAnswer,
  requestGenerateReport,
  requestGenerateSession,
} from "../../src/services/api-client";
import { PROMPT_VERSION } from "../../shared/contracts/domain";
import { buildGenerateResponse, createGenerateRequest } from "./generation-fixtures";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function successEnvelope(data: unknown): Response {
  return jsonResponse({
    ok: true,
    data,
    meta: { requestId: "req-server", promptVersion: PROMPT_VERSION },
  });
}

describe("生成接口客户端", () => {
  it("向同源接口发送 POST 并校验成功响应", async () => {
    const request = createGenerateRequest();
    const data = await buildGenerateResponse(request);
    let capturedUrl = "";
    let capturedInit: RequestInit | undefined;
    const fetchImpl = async (input: string, init: RequestInit) => {
      capturedUrl = input;
      capturedInit = init;
      return successEnvelope(data);
    };

    const result = await requestGenerateSession(request, { fetchImpl });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.response.questionSetHash).toBe(data.questionSetHash);
    expect(result.response.questions).toHaveLength(8);
    expect(capturedUrl).toBe(GENERATE_SESSION_ENDPOINT);
    expect(capturedInit?.method).toBe("POST");
    expect(capturedInit?.headers).toMatchObject({ "x-request-id": "request-1" });
    expect(JSON.parse(String(capturedInit?.body))).toMatchObject({ requestId: "request-1" });
  });

  it("请求结构不合法时直接返回错误，不发起网络请求", async () => {
    let calls = 0;
    const result = await requestGenerateSession(
      { requestId: "" },
      {
        fetchImpl: async () => {
          calls += 1;
          return jsonResponse({ ok: true });
        },
      },
    );

    expect(result).toMatchObject({
      ok: false,
      code: API_CLIENT_ERRORS.invalidRequest,
      retryable: false,
    });
    expect(calls).toBe(0);
  });

  it("400 字段错误使用本地文案，不回显服务端原文", async () => {
    const result = await requestGenerateSession(createGenerateRequest(), {
      fetchImpl: async () =>
        jsonResponse(
          {
            ok: false,
            error: {
              code: "INVALID_REQUEST",
              message: "内部回显内容",
              retryable: false,
              fieldErrors: { "project.summary": "字段不符合要求" },
            },
            meta: { requestId: "req-400" },
          },
          400,
        ),
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe("INVALID_REQUEST");
    expect(result.retryable).toBe(false);
    expect(result.status).toBe(400);
    expect(result.requestId).toBe("req-400");
    expect(result.fieldErrors).toEqual({ "project.summary": "字段不符合要求" });
    expect(result.message).not.toContain("内部回显内容");
  });

  it("429 保留重试等待时间", async () => {
    const result = await requestGenerateSession(createGenerateRequest(), {
      fetchImpl: async () =>
        jsonResponse(
          {
            ok: false,
            error: { code: "RATE_LIMITED", message: "稍后再试", retryable: true, retryAfterSeconds: 20 },
            meta: { requestId: "req-429" },
          },
          429,
        ),
    });

    expect(result).toMatchObject({
      ok: false,
      code: "RATE_LIMITED",
      retryable: true,
      retryAfterSeconds: 20,
      status: 429,
    });
  });

  it("未知错误码使用统一兜底文案", async () => {
    const result = await requestGenerateSession(createGenerateRequest(), {
      fetchImpl: async () =>
        jsonResponse(
          {
            ok: false,
            error: { code: "SOMETHING_NEW", message: "服务端原文", retryable: true },
            meta: { requestId: "req-new" },
          },
          500,
        ),
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe("SOMETHING_NEW");
    expect(result.message).toBe("生成请求失败，请重试。");
  });

  it("网络异常映射为 NETWORK_ERROR", async () => {
    const result = await requestGenerateSession(createGenerateRequest(), {
      fetchImpl: async () => {
        throw new Error("offline");
      },
    });

    expect(result).toMatchObject({
      ok: false,
      code: API_CLIENT_ERRORS.network,
      retryable: true,
    });
  });

  it("非 JSON 响应按 HTTP 状态兜底，而不是笼统的 INVALID_RESPONSE", async () => {
    const result = await requestGenerateSession(createGenerateRequest(), {
      fetchImpl: async () => new Response("<html>error</html>", { status: 502 }),
    });

    expect(result).toMatchObject({
      ok: false,
      code: "MODEL_ERROR",
      retryable: true,
      status: 502,
    });
  });

  it("平台 504 request_timeout 映射为可重试的 MODEL_TIMEOUT", async () => {
    const result = await requestGenerateSession(createGenerateRequest(), {
      fetchImpl: async () => jsonResponse({ error: "request_timeout" }, 504),
    });

    expect(result).toMatchObject({
      ok: false,
      code: "MODEL_TIMEOUT",
      retryable: true,
      status: 504,
    });
    if (result.ok) return;
    expect(result.message).toContain("超时");
  });

  it("网关 503 与 408 有明确错误映射", async () => {
    const unavailable = await requestGenerateSession(createGenerateRequest(), {
      fetchImpl: async () => new Response("upstream unavailable", { status: 503 }),
    });
    expect(unavailable).toMatchObject({ ok: false, code: "MODEL_ERROR", retryable: true });

    const requestTimeout = await requestGenerateSession(createGenerateRequest(), {
      fetchImpl: async () => new Response("timeout", { status: 408 }),
    });
    expect(requestTimeout).toMatchObject({
      ok: false,
      code: "NETWORK_ERROR",
      retryable: true,
      status: 408,
    });
  });

  it("应用已返回的结构化错误不会被状态码兜底覆盖", async () => {
    const result = await requestGenerateSession(createGenerateRequest(), {
      fetchImpl: async () =>
        jsonResponse(
          {
            ok: false,
            error: { code: "RATE_LIMITED", message: "稍后再试", retryable: true },
            meta: { requestId: "req-rate" },
          },
          429,
        ),
    });

    expect(result).toMatchObject({ ok: false, code: "RATE_LIMITED", requestId: "req-rate" });
  });

  it("客户端等待超时映射为 NETWORK_ERROR 并提示重试", async () => {
    const hangingFetch = (_input: string, init: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => {
          reject(new DOMException("Aborted", "AbortError"));
        });
      });

    const result = await requestGenerateSession(createGenerateRequest(), {
      fetchImpl: hangingFetch,
      timeoutMs: 5,
    });

    expect(result).toMatchObject({
      ok: false,
      code: API_CLIENT_ERRORS.network,
      retryable: true,
    });
    if (result.ok) return;
    expect(result.message).toContain("请求超时");
  });

  it("成功体不符合契约时映射为 INVALID_RESPONSE", async () => {
    const result = await requestGenerateSession(createGenerateRequest(), {
      fetchImpl: async () =>
        successEnvelope({ questions: [], questionSetId: "qs", questionSetHash: "0".repeat(64) }),
    });

    expect(result).toMatchObject({
      ok: false,
      code: API_CLIENT_ERRORS.invalidResponse,
      retryable: true,
    });
  });

  it("失败体结构不合法或无法判定 ok 时映射为 INVALID_RESPONSE", async () => {
    const brokenFailure = await requestGenerateSession(createGenerateRequest(), {
      fetchImpl: async () => jsonResponse({ ok: false, error: { code: "X" } }, 200),
    });
    expect(brokenFailure).toMatchObject({ ok: false, code: API_CLIENT_ERRORS.invalidResponse });

    const unknown = await requestGenerateSession(createGenerateRequest(), {
      fetchImpl: async () => jsonResponse({ hello: "world" }),
    });
    expect(unknown).toMatchObject({ ok: false, code: API_CLIENT_ERRORS.invalidResponse });
  });

  it("服务端 5xx 且响应体不符合契约时按状态码映射为 INTERNAL_ERROR", async () => {
    const result = await requestGenerateSession(createGenerateRequest(), {
      fetchImpl: async () => jsonResponse({ ok: false, error: { code: "X" } }, 500),
    });
    expect(result).toMatchObject({
      ok: false,
      code: "INTERNAL_ERROR",
      retryable: true,
      status: 500,
    });
  });

  it("未注入 fetch 时使用全局 fetch", async () => {
    const original = globalThis.fetch;
    let calls = 0;
    try {
      globalThis.fetch = async () => {
        calls += 1;
        return jsonResponse(
          {
            ok: false,
            error: { code: "MODEL_TIMEOUT", message: "超时", retryable: true },
            meta: { requestId: "req-global" },
          },
          504,
        );
      };
      const result = await requestGenerateSession(createGenerateRequest());
      expect(result.ok).toBe(false);
      expect(calls).toBe(1);
    } finally {
      globalThis.fetch = original;
    }
  });
});

describe("评估与报告接口客户端", () => {
  const evaluationRequest = {
    requestId: "eval-1",
    sessionId: "session-1",
    roundNo: 1,
    question: {
      id: "question-1",
      order: 1,
      category: "项目验证",
      dimension: "logic",
      rubricItemIds: ["criterion-logic"],
      text: "问题",
      whyAsked: "原因",
      grounding: [
        {
          sourceType: "material",
          sourceQuote: "项目使用缓存降低重复计算",
          label: "实现方式",
        },
      ],
      expectedEvidence: [
        { id: "question-1-critical", description: "关键", weight: 2, critical: true },
        { id: "question-1-normal", description: "普通", weight: 1, critical: false },
      ],
      difficulty: "standard",
      hint: "",
    },
    answer: {
      id: "answer-1",
      questionId: "question-1",
      kind: "main",
      text: "回答",
      skipped: false,
      submittedAt: "2026-12-08T00:00:00.000Z",
      durationSeconds: 30,
    },
    mode: "main",
    followUpCountThisRound: 0,
  };

  const evaluationResponse = {
    questionId: "question-1",
    evidence: [
      { evidenceId: "question-1-critical", status: "covered", reason: "已覆盖" },
      { evidenceId: "question-1-normal", status: "missing", reason: "缺失" },
    ],
    gaps: [],
    followUp: { needed: false },
    completeness: { expectedEvidenceCount: 2, assessedEvidenceCount: 2 },
  };

  it("调用评估接口并校验成功响应", async () => {
    let url = "";
    const result = await requestEvaluateAnswer(evaluationRequest, {
      fetchImpl: async (input) => {
        url = input;
        return successEnvelope(evaluationResponse);
      },
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.response.evidence).toHaveLength(2);
    expect(url).toBe(EVALUATE_ANSWER_ENDPOINT);
  });

  it("评估请求不合法时直接返回错误，不发起网络请求", async () => {
    let calls = 0;
    const result = await requestEvaluateAnswer(
      { requestId: "" },
      {
        fetchImpl: async () => {
          calls += 1;
          return successEnvelope(evaluationResponse);
        },
      },
    );
    expect(result).toMatchObject({
      ok: false,
      code: API_CLIENT_ERRORS.invalidRequest,
      retryable: false,
    });
    expect(calls).toBe(0);
  });

  it("报告接口把数据不足映射为本地文案", async () => {
    const result = await requestGenerateReport(
      {
        requestId: "report-1",
        sessionId: "session-1",
        roundNo: 1,
        project: {
          projectType: "course",
          title: "项目",
          summary: "简介",
          goal: "",
          highlights: "",
          implementation: "",
          personalContribution: "",
          knownWeaknesses: "",
        },
        rubric: {
          templateId: "default",
          dimensions: [
            { id: "logic", label: "逻辑", weight: 0.25 },
            { id: "evidence", label: "证据", weight: 0.25 },
            { id: "innovation", label: "创新", weight: 0.25 },
            { id: "risk", label: "风险", weight: 0.25 },
          ],
          criteria: [],
        },
        questionSet: {
          id: "qs-1",
          questions: Array.from({ length: 8 }, (_, index) => ({
            ...evaluationRequest.question,
            id: `question-${index + 1}`,
            order: index + 1,
            dimension: (["logic", "evidence", "innovation", "risk"] as const)[index % 4],
            expectedEvidence: [
              {
                id: `question-${index + 1}-critical`,
                description: "关键",
                weight: 2,
                critical: true,
              },
              {
                id: `question-${index + 1}-normal`,
                description: "普通",
                weight: 1,
                critical: false,
              },
            ],
          })),
          providerMeta: {
            provider: "test",
            modelAlias: "test",
            promptVersion: "v1",
            generatedAt: "2026-12-08T00:00:00.000Z",
          },
        },
        answers: [],
        assessments: [],
        scoringVersion: "v1",
      },
      {
        fetchImpl: async () =>
          jsonResponse(
            {
              ok: false,
              error: {
                code: "REPORT_DATA_INSUFFICIENT",
                message: "服务端原文",
                retryable: false,
              },
              meta: { requestId: "req-report" },
            },
            422,
          ),
      },
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe("REPORT_DATA_INSUFFICIENT");
    expect(result.status).toBe(422);
    expect(result.message).toContain("本轮没有可评估的数据");
  });

  it("报告成功响应通过 Zod 校验后返回", async () => {
    let url = "";
    const result = await requestGenerateReport(
      {
        requestId: "report-1",
        sessionId: "session-1",
        roundNo: 1,
        project: {
          projectType: "course",
          title: "项目",
          summary: "简介",
          goal: "",
          highlights: "",
          implementation: "",
          personalContribution: "",
          knownWeaknesses: "",
        },
        rubric: {
          templateId: "default",
          dimensions: [
            { id: "logic", label: "逻辑", weight: 0.25 },
            { id: "evidence", label: "证据", weight: 0.25 },
            { id: "innovation", label: "创新", weight: 0.25 },
            { id: "risk", label: "风险", weight: 0.25 },
          ],
          criteria: [],
        },
        questionSet: {
          id: "qs-1",
          questions: Array.from({ length: 8 }, (_, index) => ({
            ...evaluationRequest.question,
            id: `question-${index + 1}`,
            order: index + 1,
            dimension: (["logic", "evidence", "innovation", "risk"] as const)[index % 4],
          })),
          providerMeta: {
            provider: "test",
            modelAlias: "test",
            promptVersion: "v1",
            generatedAt: "2026-12-08T00:00:00.000Z",
          },
        },
        answers: [],
        assessments: [],
        scoringVersion: "v1",
      },
      {
        fetchImpl: async (input) => {
          url = input;
          return successEnvelope({
            headline: "标题",
            strengths: [],
            priorityActions: [],
            gaps: [],
            metrics: {
              dimensionScores: { logic: 100, evidence: 100, innovation: 100, risk: 100 },
              overallScore: 100,
              evidenceCoverage: 100,
              assessmentCompleteness: 1,
              highRiskGapCount: 0,
              questionCompletionRate: 1,
              effectiveDurationSeconds: 0,
            },
            warnings: [],
          });
        },
      },
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.response.headline).toBe("标题");
    expect(url).toBe(GENERATE_REPORT_ENDPOINT);
  });
});
