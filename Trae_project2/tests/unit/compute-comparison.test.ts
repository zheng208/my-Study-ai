import { describe, expect, it } from "vitest";
import {
  COMPARISON_REASONS,
  computeComparison,
} from "../../shared/scoring/compute-comparison";
import { OTHER_HASH, createBaseline, createMetrics, createRound } from "./fixtures";

describe("computeComparison", () => {
  it("完整且同基准的两轮返回 full 和全部差值", () => {
    const round1 = createRound(1);
    const round2 = createRound(
      2,
      createMetrics({
        dimensionScores: { logic: 70, evidence: 85, innovation: 85, risk: 95 },
        overallScore: 85,
        evidenceCoverage: 80,
        highRiskGapCount: 1,
        questionCompletionRate: 1,
        effectiveDurationSeconds: 240,
      }),
    );

    const result = computeComparison(round1, round2, createBaseline());

    expect(result.comparable).toBe(true);
    expect(result.reliability).toBe("full");
    expect(result.reasonCodes).toEqual([]);
    expect(result.deltas).toEqual({
      overallScore: 10,
      evidenceCoverage: 10,
      highRiskGapCount: -2,
      completionRate: 0.2,
      durationSeconds: -60,
      dimensions: { logic: 10, evidence: 15, innovation: 5, risk: 5 },
    });
  });

  it("基线一致但存在未评估数据时返回 partial，并省略不可比差值", () => {
    const round1 = createRound(
      1,
      createMetrics({
        dimensionScores: { logic: null, evidence: 70, innovation: 80, risk: 90 },
        overallScore: null,
        evidenceCoverage: 65,
        assessmentCompleteness: 0.875,
      }),
    );
    const round2 = createRound(
      2,
      createMetrics({
        dimensionScores: { logic: 60, evidence: 85, innovation: 80, risk: 90 },
        evidenceCoverage: 80,
      }),
    );

    const result = computeComparison(round1, round2, createBaseline());

    expect(result.comparable).toBe(true);
    expect(result.reliability).toBe("partial");
    expect(result.reasonCodes).toEqual([COMPARISON_REASONS.round1Incomplete]);
    expect(result.deltas.overallScore).toBeUndefined();
    expect(result.deltas.dimensions.logic).toBeUndefined();
    expect(result.deltas.dimensions.evidence).toBe(15);
    expect(result.deltas.evidenceCoverage).toBe(15);
  });

  it("第二轮不完整时省略没有双方数据的覆盖率差值", () => {
    const round1 = createRound(1, createMetrics({ evidenceCoverage: null }));
    const round2 = createRound(
      2,
      createMetrics({ assessmentCompleteness: 0.75, overallScore: null }),
    );

    const result = computeComparison(round1, round2, createBaseline());

    expect(result.reliability).toBe("partial");
    expect(result.reasonCodes).toEqual([
      COMPARISON_REASONS.round1Incomplete,
      COMPARISON_REASONS.round2Incomplete,
    ]);
    expect(result.deltas.evidenceCoverage).toBeUndefined();
  });

  it("题库哈希变化时返回 invalid 且不输出差值", () => {
    const result = computeComparison(
      createRound(1),
      createRound(2, createMetrics(), { questionSetHash: OTHER_HASH }),
      createBaseline(),
    );

    expect(result.comparable).toBe(false);
    expect(result.reliability).toBe("invalid");
    expect(result.reasonCodes).toContain(COMPARISON_REASONS.baselineHashMismatch);
    expect(result.deltas).toEqual({ dimensions: {} });
  });

  it("评分版本变化时返回 invalid", () => {
    const result = computeComparison(
      createRound(1),
      createRound(2, createMetrics(), { scoringVersion: "defense-loop-scoring-v2.0" }),
      createBaseline(),
    );

    expect(result.reliability).toBe("invalid");
    expect(result.reasonCodes).toContain(COMPARISON_REASONS.scoringVersionMismatch);
  });

  it("提示词版本变化时返回 invalid", () => {
    const result = computeComparison(
      createRound(1),
      createRound(2, createMetrics(), { promptVersion: "defense-loop-prompt-v2.0" }),
      createBaseline(),
    );

    expect(result.reliability).toBe("invalid");
    expect(result.reasonCodes).toContain(COMPARISON_REASONS.promptVersionMismatch);
  });

  it("轮次引用不同题集时返回 invalid", () => {
    const result = computeComparison(
      createRound(1),
      { ...createRound(2), questionSetId: "another-question-set" },
      createBaseline(),
    );

    expect(result.reliability).toBe("invalid");
    expect(result.reasonCodes).toContain(COMPARISON_REASONS.questionSetMismatch);
  });

  it("报告缺失时不伪造完整对比", () => {
    const result = computeComparison(
      { ...createRound(1), report: undefined },
      createRound(2),
      createBaseline(),
    );

    expect(result.comparable).toBe(false);
    expect(result.reliability).toBe("partial");
    expect(result.reasonCodes).toEqual([COMPARISON_REASONS.reportMissing]);
    expect(result.deltas).toEqual({ dimensions: {} });
  });
});
