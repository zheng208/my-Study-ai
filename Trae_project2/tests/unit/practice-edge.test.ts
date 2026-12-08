import { describe, expect, it, vi } from "vitest";
import type {
  AssessmentRecord,
  SessionRecord,
} from "../../shared/contracts/domain";
import { createEvaluateAnswerHandler } from "../../server/http/evaluate-answer-handler";
import { createGenerateReportHandler } from "../../server/http/generate-report-handler";
import {
  buildReportWarnings,
  collectReportGaps,
} from "../../server/llm/generate-report";
import { evaluateAnswer } from "../../server/llm/evaluate-answer";
import { LlmProviderError } from "../../server/llm/provider";
import { createRateLimiter } from "../../server/security/rate-limit";
import type { KeyValueStorage } from "../../src/db/session-repository";
import {
  completeRoundAndGenerateReport,
  evaluateQuestion,
  mergeAssessment,
  retryGenerateReport,
  saveAnswer,
  saveAnswerDraft,
  skipQuestion,
  upsertAnswer,
  upsertAssessment,
} from "../../src/services/practice";
import { createAssessment, createQuestion } from "./fixtures";
import { sequenceProvider } from "./generation-fixtures";
import {
  ANSWER_TEXT,
  TEST_DATE,
  TEST_PROMPT_VERSION,
  createAnswerRecord,
  createEvaluationOutput,
  createEvaluateRequest,
  createPracticeSession,
  createReportCopy,
  createReportRequest,
} from "./practice-fixtures";

function createMemoryStorage(options: { failFromWrite?: number } = {}): KeyValueStorage {
  const data = new Map<string, string>();
  let writes = 0;
  return {
    get length() {
      return data.size;
    },
    key(index: number) {
      return Array.from(data.keys())[index] ?? null;
    },
    getItem(key: string) {
      return data.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      if (options.failFromWrite !== undefined && writes >= options.failFromWrite) {
        throw new Error("quota exceeded");
      }
      writes += 1;
      data.set(key, value);
    },
    removeItem(key: string) {
      data.delete(key);
    },
  };
}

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
    meta: { requestId: "req-server", promptVersion: TEST_PROMPT_VERSION },
  });
}

function brokenRequestBody(): Request {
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
  return new Request("http://localhost/api", init);
}

function postRequest(url: string, body: unknown): Request {
  return new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

async function readFailure(response: Response) {
  return (await response.json()) as {
    error: { code: string; fieldErrors?: Record<string, string> };
  };
}

describe("报告缺口聚合", () => {
  it("跳过未知题目、未知证据和已覆盖证据，保留可追溯缺口", () => {
    const session = createPracticeSession();
    const question = session.baseline?.questionSet.questions[0];
    if (!question) throw new Error("缺少题目");
    const request = createReportRequest(session, {
      assessments: [
        {
          questionId: "unknown-question",
          evidence: [],
          gaps: [
            {
              id: "gap-unknown-question",
              questionId: "unknown-question",
              dimension: "logic",
              severity: "high",
              missingEvidence: "未知",
              impact: "未知",
              suggestion: "未知",
            },
          ],
          status: "complete",
        },
        {
          questionId: question.id,
          evidence: [
            { evidenceId: "question-1-critical", status: "covered", reason: "已覆盖" },
            { evidenceId: "question-1-normal", status: "missing", reason: "缺失" },
          ],
          gaps: [
            {
              id: "gap-covered",
              questionId: question.id,
              evidenceId: "question-1-critical",
              dimension: "logic",
              severity: "high",
              missingEvidence: "已覆盖不应保留",
              impact: "无",
              suggestion: "无",
            },
            {
              id: "gap-unknown-evidence",
              questionId: question.id,
              evidenceId: "not-expected",
              dimension: "logic",
              severity: "medium",
              missingEvidence: "未知证据",
              impact: "无",
              suggestion: "无",
            },
            {
              id: "gap-no-evidence-mismatch",
              questionId: "other-question",
              dimension: "logic",
              severity: "low",
              missingEvidence: "题目不一致",
              impact: "无",
              suggestion: "无",
            },
            {
              id: "gap-kept",
              questionId: question.id,
              evidenceId: "question-1-normal",
              dimension: "logic",
              severity: "low",
              missingEvidence: "缺少限制说明",
              impact: "边界不清",
              suggestion: "补充限制",
            },
            {
              id: "gap-duplicate",
              questionId: question.id,
              evidenceId: "question-1-normal",
              dimension: "logic",
              severity: "high",
              missingEvidence: "重复",
              impact: "重复",
              suggestion: "重复",
            },
          ],
          status: "complete",
        },
      ],
    });

    const gaps = collectReportGaps(request);
    expect(gaps).toHaveLength(1);
    expect(gaps[0]).toMatchObject({
      id: "gap-kept",
      evidenceId: "question-1-normal",
      severity: "medium",
    });
  });

  it("同级缺口按题目 ID 稳定排序", () => {
    const session = createPracticeSession();
    const questions = session.baseline?.questionSet.questions ?? [];
    const first = questions[0];
    const second = questions[1];
    if (!first || !second) throw new Error("缺少题目");
    const makeAssessment = (questionId: string): AssessmentRecord => ({
      questionId,
      evidence: [],
      gaps: [
        {
          id: `gap-${questionId}`,
          questionId,
          dimension: "logic",
          severity: "low",
          missingEvidence: "整体证据不足",
          impact: "影响结论",
          suggestion: "补充证据",
        },
      ],
      status: "complete",
    });

    const gaps = collectReportGaps(
      createReportRequest(session, {
        assessments: [makeAssessment(second.id), makeAssessment(first.id)],
      }),
    );
    expect(gaps.map((gap) => gap.questionId)).toEqual([first.id, second.id]);
  });

  it("保留没有证据 ID 但题目匹配的缺口，并覆盖警告分支", () => {
    const session = createPracticeSession();
    const question = session.baseline?.questionSet.questions[0];
    if (!question) throw new Error("缺少题目");
    const request = createReportRequest(session, {
      assessments: [
        {
          questionId: question.id,
          evidence: [],
          gaps: [
            {
              id: "gap-no-evidence",
              questionId: question.id,
              dimension: "logic",
              severity: "low",
              missingEvidence: "整体证据不足",
              impact: "影响结论",
              suggestion: "补充整体证据",
            },
            {
              id: "gap-no-status",
              questionId: question.id,
              evidenceId: "question-1-critical",
              dimension: "logic",
              severity: "high",
              missingEvidence: "没有状态",
              impact: "影响结论",
              suggestion: "补充状态",
            },
          ],
          status: "complete",
        },
      ],
    });

    expect(collectReportGaps(request)[0]).toMatchObject({
      id: "gap-no-evidence",
      severity: "low",
    });

    expect(
      buildReportWarnings({
        dimensionScores: { logic: null, evidence: 50, innovation: 50, risk: 50 },
        overallScore: null,
        evidenceCoverage: 50,
        assessmentCompleteness: 0.5,
        highRiskGapCount: 1,
        questionCompletionRate: 0.5,
        effectiveDurationSeconds: 60,
      }),
    ).toEqual([
      "部分题目评估失败，分数和缺口只基于已评估的数据。",
      "本轮有题目被跳过，相关预期证据按缺失处理。",
      "本轮可用数据不足，未计算综合分。",
    ]);
  });
});

describe("评估与报告接口异常路径", () => {
  it("请求体读取失败与非法 JSON 返回 400", async () => {
    const evaluate = createEvaluateAnswerHandler({
      provider: sequenceProvider([JSON.stringify(createEvaluationOutput())]),
      limiter: createRateLimiter({ limit: 10, windowMs: 60_000 }),
      requestId: () => "req",
    });
    const readError = await evaluate(brokenRequestBody());
    expect(readError.status).toBe(400);
    expect((await readFailure(readError)).error.code).toBe("INVALID_REQUEST");

    const badJson = await evaluate(
      postRequest("http://localhost/api/evaluate-answer", "{"),
    );
    expect(badJson.status).toBe(400);

    const report = createGenerateReportHandler({
      provider: sequenceProvider([JSON.stringify(createReportCopy())]),
      limiter: createRateLimiter({ limit: 10, windowMs: 60_000 }),
      requestId: () => "req",
    });
    const reportReadError = await report(brokenRequestBody());
    expect(reportReadError.status).toBe(400);
    const reportBadJson = await report(
      postRequest("http://localhost/api/generate-report", "{"),
    );
    expect(reportBadJson.status).toBe(400);

    const evaluateRoot = await evaluate(
      postRequest("http://localhost/api/evaluate-answer", []),
    );
    expect(evaluateRoot.status).toBe(400);
    expect((await readFailure(evaluateRoot)).error).toMatchObject({
      fieldErrors: { request: "字段不符合要求" },
    });
    const reportRoot = await report(
      postRequest("http://localhost/api/generate-report", []),
    );
    expect(reportRoot.status).toBe(400);
    expect((await readFailure(reportRoot)).error).toMatchObject({
      fieldErrors: { request: "字段不符合要求" },
    });
  });

  it("未知异常返回 500，不泄露内部错误内容", async () => {
    const evaluate = createEvaluateAnswerHandler({
      provider: {
        providerName: "p",
        modelAlias: "m",
        complete: async () => {
          throw new Error("内部细节");
        },
      },
      limiter: createRateLimiter({ limit: 10, windowMs: 60_000 }),
      requestId: () => "req",
    });    const evaluateResponse = await evaluate(
      postRequest("http://localhost/api/evaluate-answer", {
        ...createReportRequest(createPracticeSession(), {}),
        question: createQuestion(1),
        answer: createAnswerRecord(),
        mode: "main",
        followUpCountThisRound: 0,
      }),
    );
    expect(evaluateResponse.status).toBe(500);
    expect(JSON.stringify(await readFailure(evaluateResponse))).not.toContain("内部细节");

    const report = createGenerateReportHandler({
      provider: {
        providerName: "p",
        modelAlias: "m",
        complete: async () => {
          throw new Error("内部细节");
        },
      },
      limiter: createRateLimiter({ limit: 10, windowMs: 60_000 }),
      requestId: () => "req",
    });
    const session = createPracticeSession();
    const reportResponse = await report(
      postRequest(
        "http://localhost/api/generate-report",
        createReportRequest(session, {
          answers: (session.baseline?.questionSet.questions ?? []).map((question) =>
            createAnswerRecord({ id: `answer-${question.id}`, questionId: question.id }),
          ),
          assessments: (session.baseline?.questionSet.questions ?? []).map((question) =>
            createAssessment(question, ["covered", "covered"]),
          ),
        }),
      ),
    );
    expect(reportResponse.status).toBe(500);
  });

  it("未注入 now 与 requestId 时仍能成功评估", async () => {
    const handler = createEvaluateAnswerHandler({
      provider: sequenceProvider([JSON.stringify(createEvaluationOutput())]),
      limiter: createRateLimiter({ limit: 10, windowMs: 60_000 }),
    });
    const response = await handler(
      postRequest(
        "http://localhost/api/evaluate-answer",
        createEvaluateRequest(),
      ),
    );
    expect(response.status).toBe(200);
  });

  it("未注入 now 与 requestId 时仍能成功生成报告", async () => {
    const session = createPracticeSession();
    const handler = createGenerateReportHandler({
      provider: sequenceProvider([JSON.stringify(createReportCopy())]),
      limiter: createRateLimiter({ limit: 10, windowMs: 60_000 }),
    });
    const response = await handler(
      postRequest(
        "http://localhost/api/generate-report",
        createReportRequest(session, {
          answers: (session.baseline?.questionSet.questions ?? []).map((question) =>
            createAnswerRecord({ id: `answer-${question.id}`, questionId: question.id }),
          ),
          assessments: (session.baseline?.questionSet.questions ?? []).map((question) =>
            createAssessment(question, ["covered", "covered"]),
          ),
        }),
      ),
    );
    expect(response.status).toBe(200);
  });

  it("模型 HTTP 错误映射为 502", async () => {
    const evaluate = createEvaluateAnswerHandler({
      provider: {
        providerName: "p",
        modelAlias: "m",
        complete: async () => {
          throw new LlmProviderError("http", "上游错误", 500);
        },
      },
      limiter: createRateLimiter({ limit: 10, windowMs: 60_000 }),
      requestId: () => "req",
    });
    const evaluateResponse = await evaluate(
      postRequest("http://localhost/api/evaluate-answer", {
        requestId: "eval-1",
        sessionId: "session-test",
        roundNo: 1,
        question: createQuestion(1),
        answer: createAnswerRecord(),
        mode: "main",
        followUpCountThisRound: 0,
      }),
    );
    expect(evaluateResponse.status).toBe(502);

    const report = createGenerateReportHandler({
      provider: {
        providerName: "p",
        modelAlias: "m",
        complete: async () => {
          throw new LlmProviderError("http", "上游错误", 500);
        },
      },
      limiter: createRateLimiter({ limit: 10, windowMs: 60_000 }),
      requestId: () => "req",
    });
    const session = createPracticeSession();
    const reportResponse = await report(
      postRequest(
        "http://localhost/api/generate-report",
        createReportRequest(session, {
          answers: (session.baseline?.questionSet.questions ?? []).map((question) =>
            createAnswerRecord({ id: `answer-${question.id}`, questionId: question.id }),
          ),
          assessments: (session.baseline?.questionSet.questions ?? []).map((question) =>
            createAssessment(question, ["covered", "covered"]),
          ),
        }),
      ),
    );
    expect(reportResponse.status).toBe(502);
  });

  it("报告接口限流、超限与非法模型输出返回稳定错误", async () => {
    const session = createPracticeSession();
    const request = createReportRequest(session, {
      answers: (session.baseline?.questionSet.questions ?? []).map((question) =>
        createAnswerRecord({ id: `answer-${question.id}`, questionId: question.id }),
      ),
      assessments: (session.baseline?.questionSet.questions ?? []).map((question) =>
        createAssessment(question, ["covered", "covered"]),
      ),
    });

    const limited = await createGenerateReportHandler({
      provider: sequenceProvider([JSON.stringify(createReportCopy())]),
      limiter: { check: () => ({ allowed: false, retryAfterSeconds: 3 }) },
      requestId: () => "req",
    })(postRequest("http://localhost/api/generate-report", request));
    expect(limited.status).toBe(429);

    const tooLarge = await createGenerateReportHandler({
      provider: sequenceProvider([JSON.stringify(createReportCopy())]),
      limiter: createRateLimiter({ limit: 10, windowMs: 60_000 }),
      requestId: () => "req",
      maxBodyChars: 10,
    })(postRequest("http://localhost/api/generate-report", request));
    expect(tooLarge.status).toBe(413);

    const invalidOutput = await createGenerateReportHandler({
      provider: sequenceProvider(["不是 JSON", "仍然不是 JSON"]),
      limiter: createRateLimiter({ limit: 10, windowMs: 60_000 }),
      requestId: () => "req",
    })(postRequest("http://localhost/api/generate-report", request));
    expect(invalidOutput.status).toBe(502);
  });

  it("结构非法但可修复的输出会触发一次修复并成功", async () => {
    const evaluateProvider = sequenceProvider([
      JSON.stringify({ evidence: "bad" }),
      JSON.stringify(createEvaluationOutput()),
    ]);
    const result = await evaluateAnswer(
      {
        requestId: "eval-1",
        sessionId: "session-test",
        roundNo: 1,
        question: createQuestion(1),
        answer: createAnswerRecord(),
        mode: "main",
        followUpCountThisRound: 0,
      },
      evaluateProvider,
      { promptVersion: TEST_PROMPT_VERSION },
    );
    expect(result.ok).toBe(true);
    expect(evaluateProvider.calls).toBe(2);
  });
});

describe("答题流程异常分支", () => {
  it("两轮会话只更新目标轮次", () => {
    const session = createPracticeSession();
    const round1 = session.rounds[0];
    const question = session.baseline?.questionSet.questions[0];
    if (!round1 || !question) throw new Error("缺少测试数据");
    const twoRounds: SessionRecord = {
      ...session,
      rounds: [round1, { ...round1, roundNo: 2 }],
    };
    const result = saveAnswer(
      twoRounds,
      1,
      {
        questionId: question.id,
        kind: "main",
        text: ANSWER_TEXT,
        skipped: false,
        durationSeconds: 10,
      },
      { storage: createMemoryStorage(), createId: () => "fixed" },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.rounds).toHaveLength(2);
    expect(result.value.rounds[1]?.answers).toHaveLength(0);
  });

  it("同一题的主回答与追问回答分别保留", () => {
    const session = createPracticeSession();
    const question = createQuestion(1);
    const round = session.rounds[0];
    if (!round) throw new Error("缺少轮次");
    const withMain: SessionRecord = {
      ...session,
      rounds: [
        {
          ...round,
          answers: [
            createAnswerRecord({ id: "answer-main", questionId: question.id, kind: "main" }),
          ],
        },
      ],
    };
    const updated = upsertAnswer(
      withMain,
      1,
      createAnswerRecord({
        id: "answer-followup",
        questionId: question.id,
        kind: "followup",
        followUpId: "followup-1",
      }),
      TEST_DATE,
    );
    expect(updated.rounds[0]?.answers).toHaveLength(2);
  });

  it("未提交草稿默认使用当前时间", () => {
    const session = createPracticeSession();
    const question = createQuestion(1);
    const saved = saveAnswerDraft(session, 1, question.id, "草稿", {
      storage: createMemoryStorage(),
    });
    expect(saved.ok).toBe(true);
  });

  it("部分证据未评估时评估状态为 partial", async () => {
    const session = createPracticeSession();
    const question = session.baseline?.questionSet.questions[0];
    if (!question) throw new Error("缺少题目");
    const result = await evaluateQuestion(
      {
        session,
        roundNo: 1,
        question,
        answer: createAnswerRecord({ questionId: question.id }),
        mode: "main",
      },
      {
        storage: createMemoryStorage(),
        fetchImpl: async () =>
          successEnvelope({
            ...createNormalizedEvaluation(),
            completeness: { expectedEvidenceCount: 2, assessedEvidenceCount: 1 },
          }),
        now: () => new Date(TEST_DATE),
      },
    );
    expect(result.ok && result.assessment.status).toBe("partial");
  });

  it("追问回答没有既有评估时直接使用本次结果", async () => {
    const session = createPracticeSession();
    const question = session.baseline?.questionSet.questions[0];
    if (!question) throw new Error("缺少题目");
    const result = await evaluateQuestion(
      {
        session,
        roundNo: 1,
        question,
        answer: createAnswerRecord({
          id: "answer-followup",
          questionId: question.id,
          kind: "followup",
          followUpId: "followup-1",
        }),
        mode: "followup",
      },
      {
        storage: createMemoryStorage(),
        fetchImpl: async () => successEnvelope(createNormalizedEvaluation()),
        now: () => new Date(TEST_DATE),
      },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.assessment.followUp).toBeUndefined();
    expect(result.assessment.evidence).toHaveLength(2);
  });

  it("缺少轮次时拒绝写入并抛出明确错误", () => {    const session = createPracticeSession();
    const question = createQuestion(1);
    expect(() =>
      saveAnswer(session, 2, {
        questionId: question.id,
        kind: "main",
        text: ANSWER_TEXT,
        skipped: false,
        durationSeconds: 10,
      }),
    ).toThrow("ROUND_NOT_FOUND");
    expect(() =>
      upsertAssessment(
        session,
        2,
        createAssessment(question, ["covered", "covered"]),
        TEST_DATE,
      ),
    ).toThrow("ROUND_NOT_FOUND");
  });

  it("未注入 createId 时使用 Web Crypto，缺少 Crypto 时退回时间戳", () => {
    const session = createPracticeSession();
    const question = session.baseline?.questionSet.questions[0];
    if (!question) throw new Error("缺少题目");
    const storage = createMemoryStorage();

    const first = saveAnswer(
      session,
      1,
      {
        questionId: question.id,
        kind: "main",
        text: ANSWER_TEXT,
        skipped: false,
        durationSeconds: 10,
      },
      { storage },
    );
    expect(first.ok && first.value.rounds[0]?.answers[0]?.id).toMatch(/^answer-[0-9a-f-]{36}$/);

    vi.stubGlobal("crypto", {});
    try {
      const second = saveAnswer(
        session,
        1,
        {
          questionId: question.id,
          kind: "main",
          text: ANSWER_TEXT,
          skipped: false,
          durationSeconds: 10,
        },
        { storage: createMemoryStorage() },
      );
      expect(second.ok && second.value.rounds[0]?.answers[0]?.id).toMatch(/^answer-id-/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("评估轮次不存在时不发起请求", async () => {
    let calls = 0;
    const session = createPracticeSession();
    const question = createQuestion(1);
    const result = await evaluateQuestion(
      {
        session,
        roundNo: 2,
        question,
        answer: createAnswerRecord(),
        mode: "main",
      },
      {
        fetchImpl: async () => {
          calls += 1;
          return successEnvelope({});
        },
      },
    );
    expect(result).toMatchObject({ ok: false, code: "ROUND_NOT_FOUND" });
    expect(calls).toBe(0);
  });

  it("追问评估失败时不覆盖已有评估并保留补充文本", async () => {
    const session = createPracticeSession();
    const question = session.baseline?.questionSet.questions[0];
    if (!question) throw new Error("缺少题目");
    const round = session.rounds[0];
    if (!round) throw new Error("缺少轮次");
    const followUp = {
      id: "followup-1",
      questionId: question.id,
      text: "补充说明",
      targetEvidenceIds: ["question-1-normal"],
    };
    const previous: AssessmentRecord = {
      ...createAssessment(question, ["covered", "partial"]),
      followUp,
    };
    const withAssessment: SessionRecord = {
      ...session,
      rounds: [
        {
          ...round,
          answers: [createAnswerRecord({ questionId: question.id })],
          assessments: [previous],
        },
      ],
    };
    const followUpAnswer = createAnswerRecord({
      id: "answer-followup",
      kind: "followup",
      followUpId: followUp.id,
      text: "补充回答",
    });

    const result = await evaluateQuestion(
      {
        session: withAssessment,
        roundNo: 1,
        question,
        answer: followUpAnswer,
        mode: "followup",
        existingFollowUp: followUp,
      },
      {
        storage: createMemoryStorage(),
        fetchImpl: async () =>
          jsonResponse(
            {
              ok: false,
              error: { code: "MODEL_ERROR", message: "失败", retryable: true },
              meta: { requestId: "req" },
            },
            502,
          ),
      },
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toContain("补充回答文本仍保留");
    expect(result.session.rounds[0]?.assessments[0]).toEqual(previous);
  });

  it("评估成功后本地保存失败时返回可见错误", async () => {
    const session = createPracticeSession();
    const question = session.baseline?.questionSet.questions[0];
    if (!question) throw new Error("缺少题目");
    const result = await evaluateQuestion(
      {
        session,
        roundNo: 1,
        question,
        answer: createAnswerRecord({ questionId: question.id }),
        mode: "main",
      },
      {
        storage: createMemoryStorage({ failFromWrite: 0 }),
        fetchImpl: async () => successEnvelope(createNormalizedEvaluation()),
        now: () => new Date(TEST_DATE),
      },
    );
    expect(result).toMatchObject({ ok: false, code: "WRITE_FAILED" });
  });

  it("跳过时的本地保存失败会返回错误", () => {
    const session = createPracticeSession();
    const question = session.baseline?.questionSet.questions[0];
    if (!question) throw new Error("缺少题目");
    const result = skipQuestion(session, 1, question, {
      storage: createMemoryStorage({ failFromWrite: 0 }),
    });
    expect(result.ok).toBe(false);
  });
});

function createNormalizedEvaluation() {
  return {
    questionId: "question-1",
    evidence: [
      { evidenceId: "question-1-critical", status: "covered", reason: "已覆盖" },
      { evidenceId: "question-1-normal", status: "missing", reason: "缺失" },
    ],
    gaps: [],
    followUp: { needed: false },
    completeness: { expectedEvidenceCount: 2, assessedEvidenceCount: 2 },
  };
}

function createReportPayload() {
  return {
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
  };
}

describe("评估合并边界", () => {
  it("合并两轮证据、去除已覆盖缺口并保留追问", () => {
    const question = createQuestion(1);
    const previous: AssessmentRecord = {
      questionId: question.id,
      evidence: [
        { evidenceId: "question-1-critical", status: "covered", reason: "已覆盖" },
        { evidenceId: "question-1-normal", status: "partial", reason: "部分覆盖" },
      ],
      gaps: [
        {
          id: "gap-critical",
          questionId: question.id,
          evidenceId: "question-1-critical",
          dimension: "logic",
          severity: "high",
          missingEvidence: "已覆盖",
          impact: "无",
          suggestion: "无",
        },
        {
          id: "gap-no-id",
          questionId: question.id,
          dimension: "logic",
          severity: "low",
          missingEvidence: "无证据 ID",
          impact: "无",
          suggestion: "无",
        },
      ],
      followUp: {
        id: "followup-1",
        questionId: question.id,
        text: "补充",
        targetEvidenceIds: ["question-1-normal"],
      },
      status: "partial",
    };
    const incoming: AssessmentRecord = {
      questionId: question.id,
      evidence: [
        { evidenceId: "question-1-critical", status: "missing", reason: "本轮缺失" },
        { evidenceId: "question-1-normal", status: "partial", reason: "仍然部分覆盖" },
      ],
      gaps: [
        {
          id: "gap-normal",
          questionId: question.id,
          evidenceId: "question-1-normal",
          dimension: "logic",
          severity: "high",
          missingEvidence: "已覆盖",
          impact: "无",
          suggestion: "无",
        },
        {
          id: "gap-unknown",
          questionId: question.id,
          evidenceId: "not-expected",
          dimension: "logic",
          severity: "high",
          missingEvidence: "未知证据",
          impact: "无",
          suggestion: "无",
        },
      ],
      status: "complete",
    };

    const merged = mergeAssessment(previous, incoming, createAnswerRecord(), {
      question,
    });
    expect(merged.evidence.map((item) => item.status)).toEqual(["covered", "partial"]);
    expect(merged.gaps).toHaveLength(1);
    expect(merged.gaps[0]).toMatchObject({
      evidenceId: "question-1-normal",
      severity: "low",
    });
    expect(merged.followUp).toEqual(previous.followUp);
    expect(merged.followUpAnswer?.text).toBe(ANSWER_TEXT);
  });

  it("上一轮已有的证据在本轮缺失时保留上一轮结果", () => {
    const question = createQuestion(1);
    const previous: AssessmentRecord = {
      questionId: question.id,
      evidence: [
        { evidenceId: "question-1-critical", status: "covered", reason: "已覆盖" },
        { evidenceId: "question-1-normal", status: "partial", reason: "部分覆盖" },
      ],
      gaps: [],
      status: "partial",
    };
    const incoming: AssessmentRecord = {
      questionId: question.id,
      evidence: [
        { evidenceId: "question-1-critical", status: "covered", reason: "已覆盖" },
      ],
      gaps: [],
      status: "partial",
    };
    const merged = mergeAssessment(previous, incoming, createAnswerRecord(), {
      question,
    });
    expect(merged.evidence.map((item) => item.status)).toEqual(["covered", "partial"]);
  });

  it("两轮都缺少证据时补为缺失", () => {    const question = createQuestion(1);
    const previous: AssessmentRecord = {
      questionId: question.id,
      evidence: [],
      gaps: [],
      status: "failed",
    };
    const incoming: AssessmentRecord = {
      questionId: question.id,
      evidence: [],
      gaps: [],
      status: "failed",
    };
    const merged = mergeAssessment(previous, incoming, createAnswerRecord(), {
      question,
    });
    expect(merged.evidence).toHaveLength(2);
    expect(merged.evidence.every((item) => item.status === "missing")).toBe(true);
  });
});

describe("报告重试与保存失败", () => {
  function withAllAnswers(session: SessionRecord): SessionRecord {
    const questions = session.baseline?.questionSet.questions ?? [];
    return {
      ...session,
      rounds: session.rounds.map((round) =>
        round.roundNo === 1
          ? {
              ...round,
              answers: questions.map((question) =>
                createAnswerRecord({ id: `answer-${question.id}`, questionId: question.id }),
              ),
              assessments: questions.map((question) =>
                createAssessment(question, ["covered", "covered"]),
              ),
            }
          : round,
      ),
    };
  }

  it("报告成功但本地保存失败时返回可见错误", async () => {
    const session = withAllAnswers(createPracticeSession());
    const result = await completeRoundAndGenerateReport(session, 1, {
      storage: createMemoryStorage({ failFromWrite: 0 }),
      fetchImpl: async () => successEnvelope(createReportPayload()),
      now: () => new Date(TEST_DATE),
      createId: () => "report-request",
    });
    expect(result).toMatchObject({ ok: false, stage: "save" });
  });

  it("未注入时间与 ID 时仍可完成报告", async () => {
    const session = withAllAnswers(createPracticeSession());
    const result = await completeRoundAndGenerateReport(session, 1, {
      storage: createMemoryStorage(),
      fetchImpl: async () => successEnvelope(createReportPayload()),
    });
    expect(result.ok).toBe(true);
  });

  it("报告请求失败且本地保存失败时仍返回可重试错误", async () => {
    const session = withAllAnswers(createPracticeSession());
    const result = await completeRoundAndGenerateReport(session, 1, {
      storage: createMemoryStorage({ failFromWrite: 0 }),
      fetchImpl: async () =>
        jsonResponse(
          {
            ok: false,
            error: { code: "MODEL_TIMEOUT", message: "超时", retryable: true },
            meta: { requestId: "req-504" },
          },
          504,
        ),
      now: () => new Date(TEST_DATE),
      createId: () => "report-request",
    });
    expect(result).toMatchObject({ ok: false, stage: "request", retryable: true });
  });

  it("未注入时间与 ID 时仍可重试报告", async () => {
    const session = withAllAnswers(createPracticeSession());
    const failed = await completeRoundAndGenerateReport(session, 1, {
      storage: createMemoryStorage(),
      fetchImpl: async () =>
        jsonResponse(
          {
            ok: false,
            error: { code: "MODEL_TIMEOUT", message: "超时", retryable: true },
            meta: { requestId: "req-504" },
          },
          504,
        ),
    });
    if (failed.ok) throw new Error("预期报告失败");
    const retried = await retryGenerateReport(failed.session, {
      storage: createMemoryStorage(),
      fetchImpl: async () => successEnvelope(createReportPayload()),
    });
    expect(retried.ok).toBe(true);
  });

  it("没有可重试的报告请求时直接返回错误", async () => {
    const result = await retryGenerateReport(createPracticeSession());
    expect(result).toMatchObject({ ok: false, stage: "transition" });
  });

  it("失败会话缺少基线时拒绝生成报告", async () => {
    const session = createPracticeSession();
    const broken: SessionRecord = {
      ...session,
      state: "failed",
      baseline: null,
      rounds: [],
      pendingOperation: {
        type: "generate-report",
        requestId: "old",
        startedAt: TEST_DATE,
        roundNo: 1,
      },
    };
    const result = await retryGenerateReport(broken, {
      storage: createMemoryStorage(),
      now: () => new Date(TEST_DATE),
      createId: () => "retry",
    });
    expect(result).toMatchObject({ ok: false, stage: "report", code: "REPORT_FAILED" });
  });
});
