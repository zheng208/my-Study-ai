import { describe, expect, it } from "vitest";
import type { AssessmentRecord } from "../../shared/contracts/domain";
import {
  apiFailureSchema,
  apiSuccessSchema,
  generateReportResponseSchema,
} from "../../shared/contracts/api";
import { API_ERROR_CODES } from "../../server/http/response";
import { createGenerateReportHandler } from "../../server/http/generate-report-handler";
import {
  REPORT_OUTPUT_ERRORS,
  generateReport,
} from "../../server/llm/generate-report";
import { LlmProviderError } from "../../server/llm/provider";
import { createRateLimiter } from "../../server/security/rate-limit";
import { createAssessment } from "./fixtures";
import { sequenceProvider } from "./generation-fixtures";
import {
  createAnswerRecord,
  createPracticeSession,
  createReportCopy,
  createReportRequest,
} from "./practice-fixtures";

function fullAssessments(session = createPracticeSession()): AssessmentRecord[] {
  return (
    session.baseline?.questionSet.questions.map((question) =>
      createAssessment(question, ["covered", "covered"]),
    ) ?? []
  );
}

function fullAnswers(session = createPracticeSession()) {
  return (
    session.baseline?.questionSet.questions.map((question) =>
      createAnswerRecord({ id: `answer-${question.id}`, questionId: question.id }),
    ) ?? []
  );
}

function makeHandler(
  overrides: Partial<Parameters<typeof createGenerateReportHandler>[0]> = {},
) {
  return createGenerateReportHandler({
    provider: sequenceProvider([JSON.stringify(createReportCopy())]),
    limiter: createRateLimiter({ limit: 10, windowMs: 60_000 }),
    promptVersion: "defense-loop-prompt-v1.0",
    now: () => new Date("2026-12-08T00:00:00.000Z"),
    requestId: () => "req-report",
    ...overrides,
  });
}

function postRequest(body: unknown): Request {
  return new Request("http://localhost/api/generate-report", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("确定性报告生成", () => {
  it("分数与覆盖率由确定性代码计算，模型只提供解释文案", async () => {
    const session = createPracticeSession();
    const request = createReportRequest(session, {
      answers: fullAnswers(session),
      assessments: fullAssessments(session),
    });

    const result = await generateReport(request, sequenceProvider([
      JSON.stringify(createReportCopy()),
    ]));

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.response.metrics.overallScore).toBe(100);
    expect(result.response.metrics.evidenceCoverage).toBe(100);
    expect(result.response.metrics.assessmentCompleteness).toBe(1);
    expect(result.response.metrics.highRiskGapCount).toBe(0);
    expect(result.response.headline).toBe("证据仍需补强");
    expect(result.response.warnings).toEqual([]);
  });

  it("部分评估失败时保留可用指标并明确提示部分数据", async () => {
    const session = createPracticeSession();
    const assessments = fullAssessments(session);
    const first = assessments[0];
    if (!first) throw new Error("缺少评估");
    assessments[0] = { ...first, status: "failed", evidence: [], gaps: [] };

    const result = await generateReport(
      createReportRequest(session, {
        answers: fullAnswers(session),
        assessments,
      }),
      sequenceProvider([JSON.stringify(createReportCopy())]),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.response.metrics.assessmentCompleteness).toBeCloseTo(21 / 24, 4);
    expect(result.response.warnings.join(" ")).toContain("部分题目评估失败");
  });

  it("缺口按证据重算严重度并去重", async () => {
    const session = createPracticeSession();
    const questions = session.baseline?.questionSet.questions ?? [];
    const first = questions[0];
    if (!first) throw new Error("缺少题目");
    const assessments: AssessmentRecord[] = questions.map((question) => {
      if (question.id !== first.id) return createAssessment(question, ["covered", "covered"]);
      return {
        questionId: question.id,
        evidence: [
          { evidenceId: "question-1-critical", status: "missing", reason: "缺少关键数据" },
          { evidenceId: "question-1-normal", status: "covered", reason: "已覆盖" },
        ],
        gaps: [
          {
            id: "gap-1",
            questionId: question.id,
            evidenceId: "question-1-critical",
            dimension: "logic",
            severity: "low",
            missingEvidence: "缺少关键数据",
            impact: "论证无法成立",
            suggestion: "补充关键数据",
          },
          {
            id: "gap-2",
            questionId: question.id,
            evidenceId: "question-1-critical",
            dimension: "logic",
            severity: "low",
            missingEvidence: "重复",
            impact: "重复",
            suggestion: "重复",
          },
        ],
        status: "complete",
      };
    });

    const result = await generateReport(
      createReportRequest(session, { answers: fullAnswers(session), assessments }),
      sequenceProvider([JSON.stringify(createReportCopy())]),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.response.gaps).toHaveLength(1);
    expect(result.response.gaps[0]).toMatchObject({
      evidenceId: "question-1-critical",
      severity: "high",
    });
    expect(result.response.metrics.highRiskGapCount).toBe(1);
  });

  it("全部题目都未形成可评估数据时拒绝生成假报告", async () => {
    const session = createPracticeSession();
    const assessments = fullAssessments(session).map((assessment) => ({
      ...assessment,
      status: "failed" as const,
      evidence: [],
      gaps: [],
    }));

    const result = await generateReport(
      createReportRequest(session, { answers: fullAnswers(session), assessments }),
      sequenceProvider([JSON.stringify(createReportCopy())]),
    );

    expect(result).toEqual({
      ok: false,
      code: REPORT_OUTPUT_ERRORS.insufficientData,
    });
  });

  it("报告文案两次非法时返回错误，不拼接假文案", async () => {
    const session = createPracticeSession();
    const result = await generateReport(
      createReportRequest(session, {
        answers: fullAnswers(session),
        assessments: fullAssessments(session),
      }),
      sequenceProvider(["不是 JSON", "仍然不是 JSON"]),
    );
    expect(result).toEqual({ ok: false, code: REPORT_OUTPUT_ERRORS.invalidOutput });
  });

  it("结构非法但可修复时修复一次并成功", async () => {
    const session = createPracticeSession();
    const provider = sequenceProvider([
      JSON.stringify({ headline: "只有标题" }),
      JSON.stringify(createReportCopy()),
    ]);
    const result = await generateReport(
      createReportRequest(session, {
        answers: fullAnswers(session),
        assessments: fullAssessments(session),
      }),
      provider,
    );
    expect(result.ok).toBe(true);
    expect(provider.calls).toBe(2);
  });
});

describe("报告接口 HTTP 层", () => {
  it("合法请求返回 200 与可校验报告", async () => {
    const session = createPracticeSession();
    const request = createReportRequest(session, {
      answers: fullAnswers(session),
      assessments: fullAssessments(session),
    });
    const response = await makeHandler()(postRequest(request));

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = apiSuccessSchema(generateReportResponseSchema).parse(await response.json());
    expect(body.data.metrics.overallScore).toBe(100);
    expect(body.data.headline).toBe("证据仍需补强");
    expect(body.meta.requestId).toBe("req-report");
  });

  it("数据不足返回 422，未配置模型返回 503，超时返回 504", async () => {
    const session = createPracticeSession();
    const insufficient = createReportRequest(session, {
      answers: fullAnswers(session),
      assessments: fullAssessments(session).map((assessment) => ({
        ...assessment,
        status: "failed" as const,
        evidence: [],
        gaps: [],
      })),
    });

    const response = await makeHandler()(postRequest(insufficient));
    expect(response.status).toBe(422);
    expect(await readFailure(response)).toMatchObject({
      error: { code: API_ERROR_CODES.reportInsufficientData, retryable: false },
    });

    const notConfigured = await makeHandler({ provider: null })(postRequest(insufficient));
    expect(notConfigured.status).toBe(503);

    const timeout = await makeHandler({
      provider: {
        providerName: "p",
        modelAlias: "m",
        complete: async () => {
          throw new LlmProviderError("timeout", "超时");
        },
      },
    })(
      postRequest(
        createReportRequest(session, {
          answers: fullAnswers(session),
          assessments: fullAssessments(session),
        }),
      ),
    );
    expect(timeout.status).toBe(504);
  });

  it("非 POST 返回 405，非法请求返回 400", async () => {
    const handler = makeHandler();
    const method = await handler(
      new Request("http://localhost/api/generate-report", { method: "GET" }),
    );
    expect(method.status).toBe(405);

    const invalid = await handler(postRequest({ requestId: "" }));
    expect(invalid.status).toBe(400);
    expect(await readFailure(invalid)).toMatchObject({
      error: { code: API_ERROR_CODES.invalidRequest },
    });
  });
});

async function readFailure(response: Response) {
  return apiFailureSchema.parse(await response.json());
}
