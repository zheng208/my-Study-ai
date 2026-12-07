import { DIMENSIONS } from "../contracts/domain";
import type {
  AnswerRecord,
  AssessmentRecord,
  Dimension,
  EvidenceStatus,
  ExpectedEvidence,
  Question,
  QuestionSet,
  RoundMetrics,
  RubricSnapshot,
} from "../contracts/domain";
import { evidenceValue } from "./severity";

interface AssessedEvidence {
  questionId: string;
  evidence: ExpectedEvidence;
  status: EvidenceStatus;
}

function round4(value: number): number {
  return Math.round((value + Number.EPSILON) * 10000) / 10000;
}

function collectAssessedEvidence(
  question: Question,
  assessment: AssessmentRecord,
): AssessedEvidence[] {
  if (assessment.status === "failed") return [];

  const expectedById = new Map(question.expectedEvidence.map((evidence) => [evidence.id, evidence]));
  const seen = new Set<string>();
  const result: AssessedEvidence[] = [];

  for (const evidenceResult of assessment.evidence) {
    const expected = expectedById.get(evidenceResult.evidenceId);
    if (!expected || seen.has(expected.id)) continue;
    seen.add(expected.id);
    result.push({
      questionId: question.id,
      evidence: expected,
      status: evidenceResult.status,
    });
  }

  return result;
}

function collectSkippedEvidence(question: Question): AssessedEvidence[] {
  return question.expectedEvidence.map((evidence) => ({
    questionId: question.id,
    evidence,
    status: "missing",
  }));
}

function scoreAssessedEvidence(assessed: AssessedEvidence[]): number | null {
  const assessedWeight = assessed.reduce((sum, item) => sum + item.evidence.weight, 0);
  if (assessedWeight === 0) return null;

  const weightedValue = assessed.reduce(
    (sum, item) => sum + evidenceValue(item.status) * item.evidence.weight,
    0,
  );
  return round4((weightedValue / assessedWeight) * 100);
}

export function computeQuestionScore(
  question: Question,
  assessment: AssessmentRecord,
): number | null {
  // 未返回的证据不参与单题分母，避免把未评估误当作 missing；完整度由整轮指标单独表达。
  return scoreAssessedEvidence(collectAssessedEvidence(question, assessment));
}

function firstByQuestionId<T extends { questionId: string }>(records: T[]): Map<string, T> {
  const result = new Map<string, T>();
  for (const record of records) {
    if (!result.has(record.questionId)) result.set(record.questionId, record);
  }
  return result;
}

export function computeRoundMetrics(
  questionSet: QuestionSet,
  answers: AnswerRecord[],
  assessments: AssessmentRecord[],
  rubric: RubricSnapshot,
  effectiveDurationSeconds: number,
): RoundMetrics {
  const mainAnswers = firstByQuestionId(answers.filter((answer) => answer.kind === "main"));
  const assessmentsByQuestion = firstByQuestionId(assessments);
  const dimensionScores = {} as Record<Dimension, number | null>;
  const assessedEvidence: AssessedEvidence[] = [];
  let totalExpectedWeight = 0;
  let completedAnswerCount = 0;

  for (const dimension of DIMENSIONS) {
    const scores = questionSet.questions
      .filter((question) => question.dimension === dimension)
      .map((question) => {
        const answer = mainAnswers.get(question.id);
        if (answer?.skipped) return 0;
        const assessment = assessmentsByQuestion.get(question.id);
        return assessment ? computeQuestionScore(question, assessment) : null;
      })
      .filter((score): score is number => score !== null);

    dimensionScores[dimension] = scores.length
      ? round4(scores.reduce((sum, score) => sum + score, 0) / scores.length)
      : null;
  }

  for (const question of questionSet.questions) {
    totalExpectedWeight += question.expectedEvidence.reduce(
      (sum, evidence) => sum + evidence.weight,
      0,
    );

    const answer = mainAnswers.get(question.id);
    if (answer && !answer.skipped) completedAnswerCount += 1;

    if (answer?.skipped) {
      assessedEvidence.push(...collectSkippedEvidence(question));
      continue;
    }

    const assessment = assessmentsByQuestion.get(question.id);
    if (assessment) {
      assessedEvidence.push(...collectAssessedEvidence(question, assessment));
    }
  }

  const weights = new Map(rubric.dimensions.map((dimension) => [dimension.id, dimension.weight]));
  const hasNullDimension = DIMENSIONS.some((dimension) => dimensionScores[dimension] === null);
  const overallScore = hasNullDimension
    ? null
    : round4(
        DIMENSIONS.reduce((sum, dimension) => {
          const score = dimensionScores[dimension];
          return sum + (score ?? 0) * (weights.get(dimension) ?? 0);
        }, 0),
      );

  const assessedWeight = assessedEvidence.reduce((sum, item) => sum + item.evidence.weight, 0);
  const weightedCoverage = assessedEvidence.reduce(
    (sum, item) => sum + evidenceValue(item.status) * item.evidence.weight,
    0,
  );
  const highRiskGapKeys = new Set(
    assessedEvidence
      .filter((item) => item.evidence.critical && item.status === "missing")
      .map((item) => `${item.questionId}:${item.evidence.id}`),
  );

  return {
    dimensionScores,
    overallScore,
    evidenceCoverage:
      assessedWeight > 0 ? round4((weightedCoverage / assessedWeight) * 100) : null,
    assessmentCompleteness:
      totalExpectedWeight > 0 ? round4(assessedWeight / totalExpectedWeight) : 0,
    highRiskGapCount: highRiskGapKeys.size,
    questionCompletionRate: round4(completedAnswerCount / questionSet.questions.length),
    effectiveDurationSeconds,
  };
}
