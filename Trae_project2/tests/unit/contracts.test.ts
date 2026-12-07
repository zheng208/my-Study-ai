import { describe, expect, it } from "vitest";
import {
  answerRecordSchema,
  questionSetSchema,
  rubricSnapshotSchema,
  sessionBaselineSchema,
} from "../../shared/contracts/domain";
import { llmFollowUpSchema, llmReportCopySchema } from "../../shared/contracts/llm";
import { createAnswer, createBaseline, createQuestion, createQuestionSet, createRubric } from "./fixtures";

describe("领域契约", () => {
  it("接受满足四维、题量、证据和顺序约束的题集", () => {
    expect(questionSetSchema.safeParse(createQuestionSet()).success).toBe(true);
    expect(sessionBaselineSchema.safeParse(createBaseline()).success).toBe(true);
  });

  it("拒绝缺少评分维度的题集", () => {
    const questionSet = createQuestionSet();
    questionSet.questions = questionSet.questions.map((question) =>
      question.dimension === "risk" ? { ...question, dimension: "logic" } : question,
    );
    expect(questionSetSchema.safeParse(questionSet).success).toBe(false);
  });

  it("拒绝重复证据 ID 和错误关键权重", () => {
    const duplicateEvidence = createQuestion(1);
    const secondEvidence = duplicateEvidence.expectedEvidence[1];
    if (!secondEvidence) throw new Error("测试题缺少普通证据");
    duplicateEvidence.expectedEvidence[1] = { ...secondEvidence, id: "question-1-critical" };
    expect(questionSetSchema.safeParse({ ...createQuestionSet(), questions: [duplicateEvidence, ...createQuestionSet().questions.slice(1)] }).success).toBe(false);

    const invalidWeight = createQuestion(1);
    const criticalEvidence = invalidWeight.expectedEvidence[0];
    if (!criticalEvidence) throw new Error("测试题缺少关键证据");
    invalidWeight.expectedEvidence[0] = { ...criticalEvidence, weight: 1 };
    expect(questionSetSchema.safeParse({ ...createQuestionSet(), questions: [invalidWeight, ...createQuestionSet().questions.slice(1)] }).success).toBe(false);
  });

  it("校验四维权重总和及浮点容差", () => {
    const rubric = createRubric();
    rubric.dimensions = rubric.dimensions.map((dimension, index) => ({
      ...dimension,
      weight: index === 3 ? 0.25005 : 0.25,
    }));
    expect(rubricSnapshotSchema.safeParse(rubric).success).toBe(true);

    rubric.dimensions = rubric.dimensions.map((dimension, index) => ({
      ...dimension,
      weight: index === 3 ? 0.251 : 0.25,
    }));
    expect(rubricSnapshotSchema.safeParse(rubric).success).toBe(false);
  });

  it("拒绝实际题量或难度与基线设置不一致", () => {
    const baseline = createBaseline();
    const mismatch = {
      ...baseline,
      settings: { ...baseline.settings, questionCount: 9 },
    };
    expect(sessionBaselineSchema.safeParse(mismatch).success).toBe(false);

    const questionSet = createQuestionSet();
    const firstQuestion = questionSet.questions[0];
    if (!firstQuestion) throw new Error("测试题集缺少第一题");
    questionSet.questions[0] = { ...firstQuestion, difficulty: "strict" };
    expect(sessionBaselineSchema.safeParse({ ...baseline, questionSet }).success).toBe(false);
  });

  it("允许空文本的跳过回答，拒绝空文本正式回答", () => {
    const question = createQuestion(1);
    expect(answerRecordSchema.safeParse(createAnswer(question, true)).success).toBe(true);
    expect(answerRecordSchema.safeParse({ ...createAnswer(question), text: "  " }).success).toBe(false);
  });
});

describe("LLM 原始输出契约", () => {
  it("需要追问时必须带文本和目标证据", () => {
    expect(llmFollowUpSchema.safeParse({ needed: false }).success).toBe(true);
    expect(llmFollowUpSchema.safeParse({ needed: true }).success).toBe(false);
  });

  it("报告文案拒绝模型夹带综合分", () => {
    const result = llmReportCopySchema.safeParse({
      headline: "需要补充验证数据",
      strengths: [],
      priorityActions: ["补充对照实验"],
      overallScore: 99,
    });
    expect(result.success).toBe(false);
  });
});
