import type { Page } from "@playwright/test";
import type {
  EvaluateAnswerRequest,
  GenerateReportRequest,
  GenerateSessionRequest,
} from "../../shared/contracts/api";
import {
  PROMPT_VERSION,
  SCORING_VERSION,
} from "../../shared/contracts/domain";
import type { Dimension, Question } from "../../shared/contracts/domain";
import { computeQuestionSetHash } from "../../shared/baseline/hash";

const DIMENSION_ORDER: Dimension[] = [
  "logic",
  "logic",
  "evidence",
  "evidence",
  "innovation",
  "innovation",
  "risk",
  "risk",
];

const GROUNDING_QUOTE = "我们在软件工程课程中设计了一套课程小组协作看板";

function buildQuestions(
  count: number,
  difficulty: "standard" | "strict",
): Question[] {
  return Array.from({ length: count }, (_, index) => {
    const order = index + 1;
    const dimension = DIMENSION_ORDER[index % DIMENSION_ORDER.length] ?? "logic";
    return {
      id: `question-${order}`,
      order,
      category: "项目验证",
      dimension,
      rubricItemIds: [`criterion-${dimension}`],
      text: `第 ${order} 题：你如何证明这个结论来自真实使用？`,
      whyAsked: "核对项目材料中的验证依据",
      grounding: [
        {
          sourceType: "material",
          sourceQuote: GROUNDING_QUOTE,
          label: "项目简介",
        },
      ],
      expectedEvidence: [
        {
          id: `question-${order}-critical`,
          description: "给出可核验的测试、对比或观察数据",
          weight: 2,
          critical: true,
        },
        {
          id: `question-${order}-normal`,
          description: "说明实现限制或已知风险",
          weight: 1,
          critical: false,
        },
      ],
      difficulty,
      hint: "回到项目材料中找一个可核验的事实。",
    };
  });
}

function successMeta(requestId: string) {
  return {
    requestId,
    promptVersion: PROMPT_VERSION,
    modelAlias: "e2e-model",
    promptBuiltAt: new Date().toISOString(),
  };
}

async function buildGenerateSessionResponse(body: GenerateSessionRequest) {
  const questions = buildQuestions(
    body.settings.questionCount,
    body.settings.difficulty,
  );
  const questionSet = {
    id: "qs-e2e",
    questions,
    providerMeta: {
      provider: "e2e",
      modelAlias: "e2e-model",
      promptVersion: PROMPT_VERSION,
      generatedAt: new Date().toISOString(),
    },
  };
  const questionSetHash = await computeQuestionSetHash(
    {
      id: "baseline-e2e",
      project: body.project,
      rubric: body.rubric,
      settings: body.settings,
      questionSet,
      questionSetHash: "0".repeat(64),
      createdAt: new Date().toISOString(),
    },
    SCORING_VERSION,
  );

  return {
    ok: true as const,
    data: {
      analysis: {
        summary: "材料显示这是一个课程小组协作看板项目。",
        claims: [
          {
            id: "claim-1",
            text: "项目是课程小组协作看板",
            sourceType: "material" as const,
            sourceQuote: "课程小组协作看板",
          },
        ],
        uncertainties: [],
      },
      questions,
      questionSetId: questionSet.id,
      providerMeta: questionSet.providerMeta,
      questionSetHash,
      warnings: [],
    },
    meta: successMeta(body.requestId),
  };
}

function buildEvaluateAnswerResponse(body: EvaluateAnswerRequest) {
  const { expectedEvidence } = body.question;
  const evidence = expectedEvidence.map((item) => ({
    evidenceId: item.id,
    status: "covered" as const,
    reason: "回答覆盖了该预期证据",
  }));

  return {
    ok: true as const,
    data: {
      questionId: body.question.id,
      evidence,
      gaps: [],
      followUp: { needed: false },
      completeness: {
        expectedEvidenceCount: expectedEvidence.length,
        assessedEvidenceCount: expectedEvidence.length,
      },
    },
    meta: successMeta(body.requestId),
  };
}

function buildGenerateReportResponse(body: GenerateReportRequest) {
  const isSecondRound = body.roundNo === 2;
  const score = isSecondRound ? 84 : 70;

  return {
    ok: true as const,
    data: {
      headline: isSecondRound ? "第二轮证据更完整" : "第一轮证据仍需补强",
      strengths: ["能说明项目背景与目标"],
      priorityActions: ["补充同一任务的对比数据"],
      gaps: [],
      metrics: {
        dimensionScores: {
          logic: score,
          evidence: score,
          innovation: 80,
          risk: 75,
        },
        overallScore: score,
        evidenceCoverage: 100,
        assessmentCompleteness: 1,
        highRiskGapCount: 0,
        questionCompletionRate: 1,
        effectiveDurationSeconds: 240,
      },
      warnings: [],
    },
    meta: successMeta(body.requestId),
  };
}

export async function mockApi(page: Page): Promise<void> {
  await page.route("**/api/generate-session", async (route) => {
    const body = route.request().postDataJSON() as GenerateSessionRequest;
    const payload = await buildGenerateSessionResponse(body);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(payload),
    });
  });

  await page.route("**/api/evaluate-answer", async (route) => {
    const body = route.request().postDataJSON() as EvaluateAnswerRequest;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(buildEvaluateAnswerResponse(body)),
    });
  });

  await page.route("**/api/generate-report", async (route) => {
    const body = route.request().postDataJSON() as GenerateReportRequest;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(buildGenerateReportResponse(body)),
    });
  });
}
