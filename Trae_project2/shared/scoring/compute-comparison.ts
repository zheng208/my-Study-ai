import { DIMENSIONS } from "../contracts/domain";
import type {
  ComparisonResult,
  RoundMetrics,
  RoundRecord,
  SessionBaseline,
} from "../contracts/domain";

export const COMPARISON_REASONS = {
  questionSetMismatch: "QUESTION_SET_MISMATCH",
  baselineHashMismatch: "BASELINE_HASH_MISMATCH",
  scoringVersionMismatch: "SCORING_VERSION_MISMATCH",
  promptVersionMismatch: "PROMPT_VERSION_MISMATCH",
  reportMissing: "REPORT_MISSING",
  round1Incomplete: "ROUND_1_INCOMPLETE",
  round2Incomplete: "ROUND_2_INCOMPLETE",
} as const;

function emptyDeltas(): ComparisonResult["deltas"] {
  return { dimensions: {} };
}

function invalid(reasonCodes: string[]): ComparisonResult {
  return {
    comparable: false,
    reliability: "invalid",
    reasonCodes,
    deltas: emptyDeltas(),
  };
}

function round4(value: number): number {
  return Math.round((value + Number.EPSILON) * 10000) / 10000;
}

function isComplete(metrics: RoundMetrics): boolean {
  return (
    metrics.assessmentCompleteness === 1 &&
    metrics.overallScore !== null &&
    metrics.evidenceCoverage !== null &&
    DIMENSIONS.every((dimension) => metrics.dimensionScores[dimension] !== null)
  );
}

function computeDeltas(round1: RoundMetrics, round2: RoundMetrics): ComparisonResult["deltas"] {
  const deltas = emptyDeltas();

  if (round1.overallScore !== null && round2.overallScore !== null) {
    deltas.overallScore = round4(round2.overallScore - round1.overallScore);
  }
  if (round1.evidenceCoverage !== null && round2.evidenceCoverage !== null) {
    deltas.evidenceCoverage = round4(round2.evidenceCoverage - round1.evidenceCoverage);
  }

  deltas.highRiskGapCount = round2.highRiskGapCount - round1.highRiskGapCount;
  deltas.completionRate = round4(round2.questionCompletionRate - round1.questionCompletionRate);
  deltas.durationSeconds = round2.effectiveDurationSeconds - round1.effectiveDurationSeconds;

  for (const dimension of DIMENSIONS) {
    const before = round1.dimensionScores[dimension];
    const after = round2.dimensionScores[dimension];
    if (before !== null && after !== null) {
      deltas.dimensions[dimension] = round4(after - before);
    }
  }

  return deltas;
}

export function computeComparison(
  round1: RoundRecord,
  round2: RoundRecord,
  baseline: SessionBaseline,
): ComparisonResult {
  if (
    round1.roundNo !== 1 ||
    round2.roundNo !== 2 ||
    round1.questionSetId !== baseline.questionSet.id ||
    round2.questionSetId !== baseline.questionSet.id
  ) {
    return invalid([COMPARISON_REASONS.questionSetMismatch]);
  }

  if (!round1.report || !round2.report) {
    return {
      comparable: false,
      reliability: "partial",
      reasonCodes: [COMPARISON_REASONS.reportMissing],
      deltas: emptyDeltas(),
    };
  }

  const report1 = round1.report;
  const report2 = round2.report;
  const invalidReasons: string[] = [];

  if (
    report1.questionSetHash !== baseline.questionSetHash ||
    report2.questionSetHash !== baseline.questionSetHash ||
    report1.questionSetHash !== report2.questionSetHash
  ) {
    invalidReasons.push(COMPARISON_REASONS.baselineHashMismatch);
  }
  if (report1.scoringVersion !== report2.scoringVersion) {
    invalidReasons.push(COMPARISON_REASONS.scoringVersionMismatch);
  }
  if (
    report1.promptVersion !== baseline.questionSet.providerMeta.promptVersion ||
    report2.promptVersion !== baseline.questionSet.providerMeta.promptVersion ||
    report1.promptVersion !== report2.promptVersion
  ) {
    invalidReasons.push(COMPARISON_REASONS.promptVersionMismatch);
  }

  if (invalidReasons.length > 0) return invalid(invalidReasons);

  const complete1 = isComplete(report1.metrics);
  const complete2 = isComplete(report2.metrics);
  const reasonCodes: string[] = [];
  if (!complete1) reasonCodes.push(COMPARISON_REASONS.round1Incomplete);
  if (!complete2) reasonCodes.push(COMPARISON_REASONS.round2Incomplete);

  return {
    comparable: true,
    reliability: complete1 && complete2 ? "full" : "partial",
    reasonCodes,
    deltas: computeDeltas(report1.metrics, report2.metrics),
  };
}
