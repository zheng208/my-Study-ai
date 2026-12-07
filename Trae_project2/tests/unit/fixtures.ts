import { DIMENSIONS, SCORING_VERSION } from "../../shared/contracts/domain";
import type {
  AnswerRecord,
  AssessmentRecord,
  Dimension,
  EvidenceStatus,
  Question,
  QuestionSet,
  RoundMetrics,
  RoundRecord,
  RoundReport,
  RubricSnapshot,
  SessionBaseline,
  SessionDraft,
} from "../../shared/contracts/domain";

export const TEST_DATE = "2026-12-08T00:00:00.000Z";
export const TEST_HASH = "a".repeat(64);
export const OTHER_HASH = "b".repeat(64);
export const TEST_PROMPT_VERSION = "defense-loop-prompt-v1.0";

export function createQuestion(order: number, dimension?: Dimension): Question {
  const resolvedDimension = dimension ?? DIMENSIONS[Math.floor((order - 1) / 2)] ?? "logic";
  return {
    id: `question-${order}`,
    order,
    category: "项目验证",
    dimension: resolvedDimension,
    rubricItemIds: [`criterion-${resolvedDimension}`],
    text: `第 ${order} 个材料锚定问题`,
    whyAsked: "核对项目材料中的论证依据",
    grounding: [
      {
        sourceType: "material",
        sourceQuote: "项目使用缓存降低重复计算",
        label: "实现方式",
      },
    ],
    expectedEvidence: [
      {
        id: `question-${order}-critical`,
        description: "说明关键验证数据",
        weight: 2,
        critical: true,
      },
      {
        id: `question-${order}-normal`,
        description: "说明实现限制",
        weight: 1,
        critical: false,
      },
    ],
    difficulty: "standard",
    hint: "回到自己的项目材料",
  };
}

export function createQuestionSet(): QuestionSet {
  return {
    id: "question-set-1",
    questions: Array.from({ length: 8 }, (_, index) => createQuestion(index + 1)),
    providerMeta: {
      provider: "test-provider",
      modelAlias: "test-model",
      promptVersion: TEST_PROMPT_VERSION,
      generatedAt: TEST_DATE,
    },
  };
}

export function createRubric(weights?: Record<Dimension, number>): RubricSnapshot {
  return {
    templateId: "default",
    dimensions: DIMENSIONS.map((dimension) => ({
      id: dimension,
      label: dimension,
      weight: weights?.[dimension] ?? 0.25,
    })),
    criteria: DIMENSIONS.map((dimension) => ({
      id: `criterion-${dimension}`,
      label: `${dimension} 评分项`,
      dimension,
      weight: 1,
    })),
  };
}

export function createBaseline(
  questionSet = createQuestionSet(),
  rubric = createRubric(),
): SessionBaseline {
  return {
    id: "baseline-1",
    project: {
      projectType: "course",
      title: "校园二手交易平台",
      summary: "项目使用缓存降低重复计算",
      goal: "验证交易流程",
      highlights: "缓存设计",
      implementation: "React 与 Node.js",
      personalContribution: "完成核心模块",
      knownWeaknesses: "样本量有限",
    },
    rubric,
    settings: {
      questionCount: 8,
      difficulty: "standard",
      maxFollowUpsPerSession: 3,
    },
    questionSet,
    questionSetHash: TEST_HASH,
    createdAt: TEST_DATE,
  };
}

export function createSessionDraft(): SessionDraft {
  const baseline = createBaseline();
  return {
    project: baseline.project,
    rubric: baseline.rubric,
    settings: baseline.settings,
  };
}

export function createAssessment(
  question: Question,
  statuses?: EvidenceStatus[],
  status: AssessmentRecord["status"] = "complete",
): AssessmentRecord {
  const expectedEvidence = statuses
    ? question.expectedEvidence.slice(0, statuses.length)
    : question.expectedEvidence;
  return {
    questionId: question.id,
    evidence: expectedEvidence.map((evidence, index) => ({
      evidenceId: evidence.id,
      status: statuses?.[index] ?? "covered",
      answerQuote: "验证数据",
      reason: "固定测试评估",
    })),
    gaps: [],
    status,
  };
}

export function createAnswer(question: Question, skipped = false): AnswerRecord {
  return {
    id: `answer-${question.id}`,
    questionId: question.id,
    kind: "main",
    text: skipped ? "" : "我的项目回答",
    skipped,
    submittedAt: TEST_DATE,
    durationSeconds: 30,
  };
}

export function createMetrics(overrides: Partial<RoundMetrics> = {}): RoundMetrics {
  return {
    dimensionScores: {
      logic: 60,
      evidence: 70,
      innovation: 80,
      risk: 90,
    },
    overallScore: 75,
    evidenceCoverage: 70,
    assessmentCompleteness: 1,
    highRiskGapCount: 3,
    questionCompletionRate: 0.8,
    effectiveDurationSeconds: 300,
    ...overrides,
  };
}

export function createReport(
  roundNo: 1 | 2,
  metrics = createMetrics(),
  overrides: Partial<RoundReport> = {},
): RoundReport {
  return {
    roundNo,
    headline: "固定测试报告",
    strengths: [],
    priorityActions: ["补充验证数据"],
    gaps: [],
    metrics,
    questionSetHash: TEST_HASH,
    scoringVersion: SCORING_VERSION,
    promptVersion: TEST_PROMPT_VERSION,
    generatedAt: TEST_DATE,
    ...overrides,
  };
}

export function createRound(
  roundNo: 1 | 2,
  metrics = createMetrics(),
  reportOverrides: Partial<RoundReport> = {},
): RoundRecord {
  return {
    roundNo,
    questionSetId: "question-set-1",
    answers: [],
    assessments: [],
    report: createReport(roundNo, metrics, reportOverrides),
    effectiveDurationSeconds: metrics.effectiveDurationSeconds,
    startedAt: TEST_DATE,
    completedAt: TEST_DATE,
  };
}
