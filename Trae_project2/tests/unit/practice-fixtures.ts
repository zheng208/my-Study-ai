import { SCORING_VERSION, sessionRecordSchema } from "../../shared/contracts/domain";
import type {
  AnswerRecord,
  AssessmentRecord,
  RoundRecord,
  SessionRecord,
} from "../../shared/contracts/domain";
import type { EvaluateAnswerRequest, GenerateReportRequest } from "../../shared/contracts/api";
import type { LlmEvaluation, LlmReportCopy } from "../../shared/contracts/llm";
import {
  TEST_DATE,
  TEST_HASH,
  TEST_PROMPT_VERSION,
  createBaseline,
  createQuestion,
  createSessionDraft,
} from "./fixtures";

export const ANSWER_TEXT = "我们做了同一任务的对比测试，并记录了发现延误的时间。";

export function createAnswerRecord(
  overrides: Partial<AnswerRecord> = {},
): AnswerRecord {
  return {
    id: "answer-1",
    questionId: "question-1",
    kind: "main",
    text: ANSWER_TEXT,
    skipped: false,
    submittedAt: TEST_DATE,
    durationSeconds: 30,
    ...overrides,
  };
}

export function createPracticeRound(): RoundRecord {
  return {
    roundNo: 1,
    questionSetId: "question-set-1",
    answers: [],
    assessments: [],
    effectiveDurationSeconds: 0,
    startedAt: TEST_DATE,
  };
}

export function createPracticeSession(): SessionRecord {
  return sessionRecordSchema.parse({
    id: "session-test",
    name: "校园二手交易平台",
    state: "round1_practice",
    isExample: false,
    draft: createSessionDraft(),
    baseline: createBaseline(),
    rounds: [createPracticeRound()],
    schemaVersion: 1,
    promptVersion: TEST_PROMPT_VERSION,
    scoringVersion: SCORING_VERSION,
    createdAt: TEST_DATE,
    updatedAt: TEST_DATE,
  });
}

export function createEvaluateRequest(
  overrides: Partial<EvaluateAnswerRequest> = {},
): EvaluateAnswerRequest {
  const question = overrides.question ?? createQuestion(1);
  return {
    requestId: "eval-1",
    sessionId: "session-test",
    roundNo: 1,
    question,
    answer: createAnswerRecord({ questionId: question.id }),
    mode: "main",
    followUpCountThisRound: 0,
    ...overrides,
  };
}

export function createEvaluationOutput(
  overrides: Partial<LlmEvaluation> = {},
): LlmEvaluation {
  return {
    evidence: [
      {
        evidenceId: "question-1-critical",
        status: "covered",
        answerQuote: "同一任务的对比测试",
        reason: "回答给出了同任务对比",
      },
      {
        evidenceId: "question-1-normal",
        status: "partial",
        answerQuote: "记录了发现延误的时间",
        reason: "提到了限制但没有完整过程",
      },
    ],
    gaps: [
      {
        evidenceId: "question-1-normal",
        answerQuote: "记录了发现延误的时间",
        missingEvidence: "缺少完整的观察记录",
        impact: "无法证明记录覆盖全部任务",
        suggestion: "补充观察记录的范围",
      },
    ],
    followUp: {
      needed: true,
      text: "你们记录了几次延误，范围如何？",
      targetEvidenceIds: ["question-1-normal"],
    },
    ...overrides,
  };
}

export function createFailedAssessment(questionId = "question-1"): AssessmentRecord {
  return {
    questionId,
    evidence: [],
    gaps: [],
    status: "failed",
  };
}

export function createReportRequest(
  session: SessionRecord,
  overrides: Partial<GenerateReportRequest> = {},
): GenerateReportRequest {
  const baseline = session.baseline;
  const round = session.rounds.find((item) => item.roundNo === 1);
  if (!baseline || !round) throw new Error("测试会话缺少第一轮基线");
  return {
    requestId: "report-1",
    sessionId: session.id,
    roundNo: 1,
    project: baseline.project,
    rubric: baseline.rubric,
    questionSet: baseline.questionSet,
    answers: round.answers,
    assessments: round.assessments,
    scoringVersion: session.scoringVersion,
    ...overrides,
  };
}

export function createReportCopy(overrides: Partial<LlmReportCopy> = {}): LlmReportCopy {
  return {
    headline: "证据仍需补强",
    strengths: ["能说明实现过程"],
    priorityActions: ["补充同一任务的对比数据"],
    ...overrides,
  };
}

export { TEST_DATE, TEST_HASH, TEST_PROMPT_VERSION };
