import { describe, expect, it } from "vitest";
import {
  apiFailureSchema,
  apiSuccessSchema,
  evaluateAnswerResponseSchema,
  generateReportResponseSchema,
  generateSessionResponseSchema,
} from "../../shared/contracts/api";
import type { EvaluateAnswerResponse } from "../../shared/contracts/api";
import { SCORING_VERSION } from "../../shared/contracts/domain";
import type { AssessmentRecord, Question } from "../../shared/contracts/domain";
import type { LlmEvaluation } from "../../shared/contracts/llm";
import { createEvaluateAnswerHandler } from "../../server/http/evaluate-answer-handler";
import { createGenerateReportHandler } from "../../server/http/generate-report-handler";
import { createGenerateSessionHandler } from "../../server/http/generate-session-handler";
import { API_ERROR_CODES } from "../../server/http/response";
import { createRateLimiter } from "../../server/security/rate-limit";
import { TEST_DATE, TEST_PROMPT_VERSION, createQuestion } from "../unit/fixtures";
import {
  createGenerateRequest,
  createModelOutput,
  sequenceProvider,
} from "../unit/generation-fixtures";
import {
  createAnswerRecord,
  createFailedAssessment,
  createReportCopy,
  createReportRequest,
  createPracticeSession,
} from "../unit/practice-fixtures";

function postJson(path: string, body: unknown): Request {
  return new Request(`http://localhost/api/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function createLimiter() {
  return createRateLimiter({ limit: 100, windowMs: 60_000 });
}

function evaluationOutputFor(question: Question): string {
  const output: LlmEvaluation = {
    evidence: question.expectedEvidence.map((evidence) => ({
      evidenceId: evidence.id,
      status: "covered",
      reason: "回答覆盖了该预期证据",
    })),
    gaps: [],
    followUp: { needed: false },
  };
  return JSON.stringify(output);
}

function toAssessment(evaluation: EvaluateAnswerResponse): AssessmentRecord {
  return {
    questionId: evaluation.questionId,
    evidence: evaluation.evidence,
    gaps: evaluation.gaps,
    status: "complete",
  };
}

async function generateQuestions(): Promise<{
  questions: Question[];
  questionSetHash: string;
}> {
  const handler = createGenerateSessionHandler({
    provider: sequenceProvider([JSON.stringify(createModelOutput(8))]),
    limiter: createLimiter(),
    scoringVersion: SCORING_VERSION,
    promptVersion: TEST_PROMPT_VERSION,
    now: () => new Date(TEST_DATE),
    requestId: () => "req-gen",
  });

  const response = await handler(postJson("generate-session", createGenerateRequest()));
  expect(response.status).toBe(200);
  const body = apiSuccessSchema(generateSessionResponseSchema).parse(await response.json());
  expect(body.meta.promptVersion).toBe(TEST_PROMPT_VERSION);
  return { questions: body.data.questions, questionSetHash: body.data.questionSetHash };
}

async function runEvaluation(
  questions: Question[],
  outputs: string[],
): Promise<{ evaluations: EvaluateAnswerResponse[]; failed: string[] }> {
  const handler = createEvaluateAnswerHandler({
    provider: sequenceProvider(outputs),
    limiter: createLimiter(),
    promptVersion: TEST_PROMPT_VERSION,
    now: () => new Date(TEST_DATE),
    requestId: () => "req-eval",
  });

  const evaluations: EvaluateAnswerResponse[] = [];
  const failed: string[] = [];

  for (const question of questions) {
    const response = await handler(
      postJson(
        "evaluate-answer",
        createEvaluationRequest(question),
      ),
    );
    if (response.status === 200) {
      const body = apiSuccessSchema(evaluateAnswerResponseSchema).parse(
        await response.json(),
      );
      evaluations.push(body.data);
    } else {
      const body = apiFailureSchema.parse(await response.json());
      expect(body.error.code).toBe(API_ERROR_CODES.invalidModelOutput);
      failed.push(question.id);
    }
  }

  return { evaluations, failed };
}

function createEvaluationRequest(question: Question) {
  return {
    requestId: `eval-${question.id}`,
    sessionId: "session-test",
    roundNo: 1 as const,
    question,
    answer: createAnswerRecord({ id: `answer-${question.id}`, questionId: question.id }),
    mode: "main" as const,
    followUpCountThisRound: 0,
  };
}

function buildReportRequest(assessments: AssessmentRecord[]) {
  const session = createPracticeSession();
  const questions = session.baseline?.questionSet.questions ?? [];
  const answers = questions.map((question) =>
    createAnswerRecord({ id: `answer-${question.id}`, questionId: question.id }),
  );
  return createReportRequest(session, { answers, assessments });
}

async function requestReport(body: unknown) {
  const handler = createGenerateReportHandler({
    provider: sequenceProvider([JSON.stringify(createReportCopy())]),
    limiter: createLimiter(),
    promptVersion: TEST_PROMPT_VERSION,
    now: () => new Date(TEST_DATE),
    requestId: () => "req-report",
  });
  return handler(postJson("generate-report", body));
}

describe("API 集成：生成 → 评估 → 报告", () => {
  it("按顺序串联三个接口时，题集、证据与报告契约保持一致", async () => {
    const { questions } = await generateQuestions();
    expect(questions).toHaveLength(8);

    const { evaluations, failed } = await runEvaluation(
      questions,
      questions.map(evaluationOutputFor),
    );
    expect(failed).toHaveLength(0);
    expect(evaluations).toHaveLength(8);
    evaluations.forEach((evaluation, index) => {
      expect(evaluation.questionId).toBe(questions[index]?.id);
      expect(evaluation.evidence).toHaveLength(2);
      expect(evaluation.followUp.needed).toBe(false);
    });

    const response = await requestReport(
      buildReportRequest(evaluations.map(toAssessment)),
    );
    expect(response.status).toBe(200);

    const body = apiSuccessSchema(generateReportResponseSchema).parse(
      await response.json(),
    );
    expect(body.meta.promptVersion).toBe(TEST_PROMPT_VERSION);
    expect(body.data.metrics.overallScore).toBe(100);
    expect(body.data.metrics.assessmentCompleteness).toBe(1);
    expect(body.data.metrics.highRiskGapCount).toBe(0);
    expect(body.data.gaps).toHaveLength(0);
    expect(body.data.warnings).toHaveLength(0);
  });

  it("单题评估失败不伪造分数：报告标记部分数据，缺失题按失败处理", async () => {
    const { questions } = await generateQuestions();
    const failingIndex = 3;
    const failing = questions[failingIndex];
    expect(failing).toBeDefined();

    const outputs: string[] = [];
    questions.forEach((question, index) => {
      if (index === failingIndex) {
        outputs.push("不是 JSON", "仍然不是 JSON");
      } else {
        outputs.push(evaluationOutputFor(question));
      }
    });

    const { evaluations, failed } = await runEvaluation(questions, outputs);
    expect(failed).toEqual([failing?.id]);
    expect(evaluations).toHaveLength(7);

    const assessments: AssessmentRecord[] = [
      ...evaluations.map(toAssessment),
      createFailedAssessment(failing?.id),
    ];

    const response = await requestReport(buildReportRequest(assessments));
    expect(response.status).toBe(200);

    const body = apiSuccessSchema(generateReportResponseSchema).parse(
      await response.json(),
    );
    expect(body.data.metrics.assessmentCompleteness).toBeCloseTo(0.875, 4);
    expect(body.data.metrics.overallScore).not.toBeNull();
    expect(body.data.warnings).toContain(
      "部分题目评估失败，分数和缺口只基于已评估的数据。",
    );
  });

  it("全部题目评估失败时返回 422，不生成假报告", async () => {
    const { questions } = await generateQuestions();
    const assessments = questions.map((question) =>
      createFailedAssessment(question.id),
    );

    const response = await requestReport(buildReportRequest(assessments));
    expect(response.status).toBe(422);

    const body = apiFailureSchema.parse(await response.json());
    expect(body.error.code).toBe(API_ERROR_CODES.reportInsufficientData);
    expect(body.error.retryable).toBe(false);
  });

  it("模型引用材料中不存在的原文时生成接口返回 502，不返回假题集", async () => {
    const modelOutput = createModelOutput(8);
    const first = modelOutput.questions[0];
    expect(first).toBeDefined();
    modelOutput.questions[0] = {
      ...createQuestion(1),
      grounding: [
        {
          sourceType: "material",
          sourceQuote: "材料中并不存在的原文内容",
          label: "实现方式",
        },
      ],
    };

    const handler = createGenerateSessionHandler({
      provider: sequenceProvider([
        JSON.stringify(modelOutput),
        JSON.stringify(modelOutput),
      ]),
      limiter: createLimiter(),
      scoringVersion: SCORING_VERSION,
      promptVersion: TEST_PROMPT_VERSION,
      now: () => new Date(TEST_DATE),
      requestId: () => "req-gen",
    });

    const response = await handler(postJson("generate-session", createGenerateRequest()));
    expect(response.status).toBe(502);

    const body = apiFailureSchema.parse(await response.json());
    expect(body.error.code).toBe(API_ERROR_CODES.invalidModelOutput);
    expect(body.error.retryable).toBe(true);
  });
});
