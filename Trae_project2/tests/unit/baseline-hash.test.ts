import { describe, expect, it, vi } from "vitest";
import { SCORING_VERSION } from "../../shared/contracts/domain";
import {
  computeQuestionSetHash,
  verifyQuestionSetHash,
} from "../../shared/baseline/hash";
import { OTHER_HASH, TEST_PROMPT_VERSION, createBaseline, createRubric } from "./fixtures";

describe("基线 SHA-256", () => {
  it("匹配固定测试向量并通过复算", async () => {
    const baseline = createBaseline();
    const hash = await computeQuestionSetHash(baseline, SCORING_VERSION);
    expect(hash).toBe("112313eea73b8af465fed53f01b145ee46a96ca1044aaab09ad7ea40af9045bb");
    expect(await verifyQuestionSetHash({ ...baseline, questionSetHash: hash }, SCORING_VERSION)).toBe(true);
  });

  it("非评分元数据和对象键顺序不影响结果", async () => {
    const baseline = createBaseline();
    const originalHash = await computeQuestionSetHash(baseline, SCORING_VERSION);
    const reorderedProject = {
      knownWeaknesses: baseline.project.knownWeaknesses,
      personalContribution: baseline.project.personalContribution,
      implementation: baseline.project.implementation,
      highlights: baseline.project.highlights,
      goal: baseline.project.goal,
      summary: baseline.project.summary,
      title: baseline.project.title,
      projectType: baseline.project.projectType,
    };
    const changedMetadata = {
      ...baseline,
      id: "another-baseline",
      createdAt: "2027-01-01T00:00:00.000Z",
      project: reorderedProject,
      rubric: { ...baseline.rubric, customText: undefined },
      questionSet: {
        ...baseline.questionSet,
        id: "another-question-set",
        providerMeta: {
          ...baseline.questionSet.providerMeta,
          provider: "another-provider",
          modelAlias: "another-model",
          generatedAt: "2027-01-01T00:00:00.000Z",
        },
      },
    };
    expect(await computeQuestionSetHash(changedMetadata, SCORING_VERSION)).toBe(originalHash);
  });

  it("材料、题目顺序和证据权重变化都会改变哈希", async () => {
    const baseline = createBaseline();
    const originalHash = await computeQuestionSetHash(baseline, SCORING_VERSION);
    const changedMaterial = {
      ...baseline,
      project: { ...baseline.project, summary: "不同的项目材料" },
    };
    const changedOrder = {
      ...baseline,
      questionSet: {
        ...baseline.questionSet,
        questions: [...baseline.questionSet.questions].reverse(),
      },
    };
    const changedWeight = {
      ...baseline,
      questionSet: {
        ...baseline.questionSet,
        questions: baseline.questionSet.questions.map((question, index) =>
          index === 0
            ? {
                ...question,
                expectedEvidence: question.expectedEvidence.map((evidence, evidenceIndex) =>
                  evidenceIndex === 0 ? { ...evidence, weight: 1 as const } : evidence,
                ),
              }
            : question,
        ),
      },
    };

    expect(await computeQuestionSetHash(changedMaterial, SCORING_VERSION)).not.toBe(originalHash);
    expect(await computeQuestionSetHash(changedOrder, SCORING_VERSION)).not.toBe(originalHash);
    expect(await computeQuestionSetHash(changedWeight, SCORING_VERSION)).not.toBe(originalHash);
  });

  it("四维权重、难度和版本变化都会改变哈希", async () => {
    const baseline = createBaseline();
    const originalHash = await computeQuestionSetHash(baseline, SCORING_VERSION);
    const changedRubric = {
      ...baseline,
      rubric: createRubric({ logic: 0.4, evidence: 0.3, innovation: 0.2, risk: 0.1 }),
    };
    const changedDifficulty = {
      ...baseline,
      settings: { ...baseline.settings, difficulty: "strict" as const },
    };
    const changedPrompt = {
      ...baseline,
      questionSet: {
        ...baseline.questionSet,
        providerMeta: {
          ...baseline.questionSet.providerMeta,
          promptVersion: "defense-loop-prompt-v2.0",
        },
      },
    };

    expect(await computeQuestionSetHash(changedRubric, SCORING_VERSION)).not.toBe(originalHash);
    expect(await computeQuestionSetHash(changedDifficulty, SCORING_VERSION)).not.toBe(originalHash);
    expect(await computeQuestionSetHash(changedPrompt, SCORING_VERSION)).not.toBe(originalHash);
    expect(await computeQuestionSetHash(baseline, "defense-loop-scoring-v2.0")).not.toBe(originalHash);
  });

  it("存储哈希不匹配时校验失败", async () => {
    const baseline = { ...createBaseline(), questionSetHash: OTHER_HASH };
    expect(await verifyQuestionSetHash(baseline, SCORING_VERSION)).toBe(false);
  });

  it("提示词版本来自基线提供方元数据", async () => {
    const baseline = createBaseline();
    const hash = await computeQuestionSetHash(baseline, SCORING_VERSION);
    expect(baseline.questionSet.providerMeta.promptVersion).toBe(TEST_PROMPT_VERSION);
    expect(hash).toHaveLength(64);
  });

  it("Web Crypto 不可用时明确失败，不降级生成假哈希", async () => {
    vi.stubGlobal("crypto", undefined);
    try {
      await expect(computeQuestionSetHash(createBaseline(), SCORING_VERSION)).rejects.toThrow(
        "当前运行时不支持 Web Crypto SHA-256",
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
