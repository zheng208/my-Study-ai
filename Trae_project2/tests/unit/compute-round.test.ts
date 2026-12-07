import { describe, expect, it } from "vitest";
import { computeQuestionScore, computeRoundMetrics } from "../../shared/scoring/compute-round";
import { computeGapSeverity, evidenceValue } from "../../shared/scoring/severity";
import type { AssessmentRecord, Dimension, EvidenceStatus } from "../../shared/contracts/domain";
import {
  createAnswer,
  createAssessment,
  createQuestion,
  createQuestionSet,
  createRubric,
} from "./fixtures";

describe("证据状态与严重度", () => {
  it("使用固定证据值", () => {
    expect(evidenceValue("covered")).toBe(1);
    expect(evidenceValue("partial")).toBe(0.5);
    expect(evidenceValue("missing")).toBe(0);
  });

  it.each([
    ["missing", true, "high"],
    ["partial", true, "medium"],
    ["missing", false, "medium"],
    ["partial", false, "low"],
    ["covered", true, null],
    ["covered", false, null],
  ] as const)("%s / critical=%s 映射为 %s", (status, critical, expected) => {
    expect(computeGapSeverity(status, critical)).toBe(expected);
  });
});

describe("computeQuestionScore", () => {
  it("按关键证据权重计算固定样例 83.3333", () => {
    const question = createQuestion(1);
    const assessment = createAssessment(question, ["covered", "partial"]);
    expect(computeQuestionScore(question, assessment)).toBe(83.3333);
  });

  it("失败评估返回 null 而不是 0", () => {
    const question = createQuestion(1);
    const assessment = createAssessment(question, [], "failed");
    expect(computeQuestionScore(question, assessment)).toBeNull();
  });

  it("部分评估只使用已评估证据，不把遗漏 ID 当作 missing", () => {
    const question = createQuestion(1);
    const assessment = createAssessment(question, ["covered"], "partial");
    expect(computeQuestionScore(question, assessment)).toBe(100);
  });

  it("忽略不属于题目的证据 ID", () => {
    const question = createQuestion(1);
    const assessment = createAssessment(question, ["covered", "partial"]);
    assessment.evidence.push({
      evidenceId: "unknown-evidence",
      status: "missing",
      reason: "额外 ID 不应参与评分",
    });
    expect(computeQuestionScore(question, assessment)).toBe(83.3333);
  });
});

describe("computeRoundMetrics", () => {
  it("计算四维、综合分、覆盖率和完成率", () => {
    const questionSet = createQuestionSet();
    const answers = questionSet.questions.map((question) => createAnswer(question));
    const assessments = questionSet.questions.map((question) =>
      createAssessment(question, ["covered", "partial"]),
    );

    const metrics = computeRoundMetrics(
      questionSet,
      answers,
      assessments,
      createRubric(),
      480,
    );

    expect(metrics.dimensionScores).toEqual({
      logic: 83.3333,
      evidence: 83.3333,
      innovation: 83.3333,
      risk: 83.3333,
    });
    expect(metrics.overallScore).toBe(83.3333);
    expect(metrics.evidenceCoverage).toBe(83.3333);
    expect(metrics.assessmentCompleteness).toBe(1);
    expect(metrics.highRiskGapCount).toBe(0);
    expect(metrics.questionCompletionRate).toBe(1);
    expect(metrics.effectiveDurationSeconds).toBe(480);
  });

  it("按自定义四维权重计算综合分", () => {
    const questionSet = createQuestionSet();
    const statusesByDimension: Record<Dimension, [EvidenceStatus, EvidenceStatus]> = {
      logic: ["covered", "covered"],
      evidence: ["covered", "covered"],
      innovation: ["covered", "partial"],
      risk: ["partial", "covered"],
    };
    const assessments = questionSet.questions.map((question) => {
      if (question.id === "question-2") return createAssessment(question, ["missing", "missing"]);
      return createAssessment(question, statusesByDimension[question.dimension]);
    });
    const rubric = createRubric({ logic: 0.4, evidence: 0.3, innovation: 0.2, risk: 0.1 });

    const metrics = computeRoundMetrics(
      questionSet,
      questionSet.questions.map((question) => createAnswer(question)),
      assessments,
      rubric,
      480,
    );

    expect(metrics.dimensionScores).toEqual({
      logic: 50,
      evidence: 100,
      innovation: 83.3333,
      risk: 66.6667,
    });
    expect(metrics.overallScore).toBe(73.3333);
  });

  it("单题失败只降低完整度，不污染其他同维度题", () => {
    const questionSet = createQuestionSet();
    const assessments = questionSet.questions.map((question, index) =>
      index === 0
        ? createAssessment(question, [], "failed")
        : createAssessment(question, ["covered", "covered"]),
    );
    const metrics = computeRoundMetrics(
      questionSet,
      questionSet.questions.map((question) => createAnswer(question)),
      assessments,
      createRubric(),
      300,
    );

    expect(metrics.dimensionScores.logic).toBe(100);
    expect(metrics.overallScore).toBe(100);
    expect(metrics.evidenceCoverage).toBe(100);
    expect(metrics.assessmentCompleteness).toBe(0.875);
  });

  it("某维度全部失败时该维度与正式综合分均为 null", () => {
    const questionSet = createQuestionSet();
    const assessments = questionSet.questions.map((question) =>
      question.dimension === "logic"
        ? createAssessment(question, [], "failed")
        : createAssessment(question),
    );
    const metrics = computeRoundMetrics(
      questionSet,
      questionSet.questions.map((question) => createAnswer(question)),
      assessments,
      createRubric(),
      300,
    );

    expect(metrics.dimensionScores.logic).toBeNull();
    expect(metrics.dimensionScores.evidence).toBe(100);
    expect(metrics.overallScore).toBeNull();
    expect(metrics.assessmentCompleteness).toBe(0.75);
  });

  it("全部失败时保留完成率但不生成覆盖率或综合分", () => {
    const questionSet = createQuestionSet();
    const metrics = computeRoundMetrics(
      questionSet,
      questionSet.questions.map((question) => createAnswer(question)),
      questionSet.questions.map((question) => createAssessment(question, [], "failed")),
      createRubric(),
      300,
    );

    expect(Object.values(metrics.dimensionScores)).toEqual([null, null, null, null]);
    expect(metrics.overallScore).toBeNull();
    expect(metrics.evidenceCoverage).toBeNull();
    expect(metrics.assessmentCompleteness).toBe(0);
    expect(metrics.questionCompletionRate).toBe(1);
  });

  it("全部跳过按 missing 计分且完成率为 0", () => {
    const questionSet = createQuestionSet();
    const metrics = computeRoundMetrics(
      questionSet,
      questionSet.questions.map((question) => createAnswer(question, true)),
      [],
      createRubric(),
      120,
    );

    expect(Object.values(metrics.dimensionScores)).toEqual([0, 0, 0, 0]);
    expect(metrics.overallScore).toBe(0);
    expect(metrics.evidenceCoverage).toBe(0);
    expect(metrics.assessmentCompleteness).toBe(1);
    expect(metrics.highRiskGapCount).toBe(8);
    expect(metrics.questionCompletionRate).toBe(0);
  });

  it("高风险缺口按 questionId + evidenceId 去重", () => {
    const questionSet = createQuestionSet();
    const firstQuestion = questionSet.questions[0];
    if (!firstQuestion) throw new Error("测试题集缺少第一题");
    const firstAssessment: AssessmentRecord = createAssessment(firstQuestion, [
      "missing",
      "covered",
    ]);
    const duplicate = firstAssessment.evidence[0];
    if (!duplicate) throw new Error("测试评估缺少关键证据");
    firstAssessment.evidence.push(duplicate);
    const assessments = questionSet.questions.map((question, index) =>
      index === 0 ? firstAssessment : createAssessment(question, [], "failed"),
    );

    const metrics = computeRoundMetrics(
      questionSet,
      questionSet.questions.map((question) => createAnswer(question)),
      assessments,
      createRubric(),
      100,
    );

    expect(metrics.highRiskGapCount).toBe(1);
  });

  it("重复回答或评估只采用首条，避免重复计分", () => {
    const questionSet = createQuestionSet();
    const firstQuestion = questionSet.questions[0];
    if (!firstQuestion) throw new Error("测试题集缺少第一题");
    const answers = questionSet.questions.map((question) => createAnswer(question));
    answers.push({ ...createAnswer(firstQuestion, true), id: "duplicate-answer" });
    const assessments = questionSet.questions.map((question) => createAssessment(question));
    assessments.push(createAssessment(firstQuestion, ["missing", "missing"]));

    const metrics = computeRoundMetrics(
      questionSet,
      answers,
      assessments,
      createRubric(),
      100,
    );

    expect(metrics.dimensionScores.logic).toBe(100);
    expect(metrics.questionCompletionRate).toBe(1);
    expect(metrics.highRiskGapCount).toBe(0);
  });

  it("未作答且未评估的题不计入覆盖率分母", () => {
    const questionSet = createQuestionSet();
    const firstQuestion = questionSet.questions[0];
    if (!firstQuestion) throw new Error("测试题集缺少第一题");
    const metrics = computeRoundMetrics(
      questionSet,
      [createAnswer(firstQuestion)],
      [createAssessment(firstQuestion, ["partial", "missing"], "partial")],
      createRubric(),
      100,
    );

    expect(metrics.evidenceCoverage).toBe(33.3333);
    expect(metrics.assessmentCompleteness).toBe(0.125);
    expect(metrics.questionCompletionRate).toBe(0.125);
  });
});
