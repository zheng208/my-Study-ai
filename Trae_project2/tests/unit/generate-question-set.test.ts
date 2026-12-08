import { describe, expect, it } from "vitest";
import { SCORING_VERSION } from "../../shared/contracts/domain";
import { computeQuestionSetHash } from "../../shared/baseline/hash";
import {
  GENERATE_OUTPUT_ERRORS,
  generateQuestionSet,
} from "../../server/llm/generate-question-set";
import { TEST_DATE, TEST_PROMPT_VERSION } from "./fixtures";
import {
  createGenerateRequest,
  createModelOutput,
  sequenceProvider,
} from "./generation-fixtures";

const fixedNow = () => new Date(TEST_DATE);

describe("真实问题生成编排", () => {
  it("接受合法输出并返回可复算的题集哈希", async () => {
    const request = createGenerateRequest();
    const provider = sequenceProvider([JSON.stringify(createModelOutput())]);

    const result = await generateQuestionSet(request, provider, {
      scoringVersion: SCORING_VERSION,
      now: fixedNow,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(provider.calls).toBe(1);
    expect(result.response.questions).toHaveLength(8);
    expect(result.response.questionSetId).toBe("qs-request-1");
    expect(result.response.warnings).toEqual([]);
    expect(result.modelAlias).toBe("test-model");
    expect(result.promptVersion).toBe(TEST_PROMPT_VERSION);

    const recomputed = await computeQuestionSetHash(
      {
        id: "baseline-request-1",
        project: request.project,
        rubric: request.rubric,
        settings: request.settings,
        questionSet: {
          id: result.response.questionSetId,
          questions: result.response.questions,
          providerMeta: {
            provider: "test-provider",
            modelAlias: "test-model",
            promptVersion: TEST_PROMPT_VERSION,
            generatedAt: TEST_DATE,
          },
        },
        questionSetHash: "0".repeat(64),
        createdAt: TEST_DATE,
      },
      SCORING_VERSION,
    );
    expect(recomputed).toBe(result.response.questionSetHash);
  });

  it("允许一次修复：首次非法 JSON，修复后成功", async () => {
    const provider = sequenceProvider([
      "这不是 JSON",
      JSON.stringify(createModelOutput()),
    ]);
    const result = await generateQuestionSet(createGenerateRequest(), provider, {
      scoringVersion: SCORING_VERSION,
      now: fixedNow,
    });
    expect(result.ok).toBe(true);
    expect(provider.calls).toBe(2);
  });

  it("修复后仍非法则失败，且只调用两次", async () => {
    const provider = sequenceProvider(["{}", "{}"]);
    const result = await generateQuestionSet(createGenerateRequest(), provider, {
      scoringVersion: SCORING_VERSION,
      now: fixedNow,
    });
    expect(result).toEqual({ ok: false, code: GENERATE_OUTPUT_ERRORS.invalidOutput });
    expect(provider.calls).toBe(2);
  });

  it("拒绝编造的材料引用，并在修复失败后报错", async () => {
    const fabricated = createModelOutput();
    const first = fabricated.questions[0];
    if (!first) throw new Error("测试输出缺少问题");
    first.grounding = [
      { sourceType: "material", sourceQuote: "用户量提升了 300%", label: "虚构数据" },
    ];
    const provider = sequenceProvider([
      JSON.stringify(fabricated),
      JSON.stringify(fabricated),
    ]);

    const result = await generateQuestionSet(createGenerateRequest(), provider, {
      scoringVersion: SCORING_VERSION,
      now: fixedNow,
    });
    expect(result).toEqual({ ok: false, code: GENERATE_OUTPUT_ERRORS.invalidOutput });
    expect(provider.calls).toBe(2);
  });

  it("拒绝编造的项目分析引用", async () => {
    const output = createModelOutput();
    output.analysis.claims = [
      {
        id: "claim-x",
        text: "学校背书",
        sourceType: "material",
        sourceQuote: "学校已推荐本项目",
      },
    ];
    const provider = sequenceProvider([JSON.stringify(output), JSON.stringify(output)]);
    const result = await generateQuestionSet(createGenerateRequest(), provider, {
      scoringVersion: SCORING_VERSION,
      now: fixedNow,
    });
    expect(result.ok).toBe(false);
  });

  it("拒绝缺少维度、题数不符或难度不一致的输出", async () => {
    const missingDimension = createModelOutput();
    missingDimension.questions = missingDimension.questions.map((question) => ({
      ...question,
      dimension: "logic" as const,
    }));
    const provider = sequenceProvider([
      JSON.stringify(missingDimension),
      JSON.stringify(missingDimension),
    ]);
    expect(
      await generateQuestionSet(createGenerateRequest(), provider, {
        scoringVersion: SCORING_VERSION,
        now: fixedNow,
      }),
    ).toEqual({ ok: false, code: GENERATE_OUTPUT_ERRORS.invalidOutput });

    const wrongCount = sequenceProvider([
      JSON.stringify(createModelOutput()),
      JSON.stringify(createModelOutput()),
    ]);
    expect(
      await generateQuestionSet(
        createGenerateRequest({
          settings: { questionCount: 9, difficulty: "standard", maxFollowUpsPerSession: 3 },
        }),
        wrongCount,
        { scoringVersion: SCORING_VERSION, now: fixedNow },
      ),
    ).toEqual({ ok: false, code: GENERATE_OUTPUT_ERRORS.invalidOutput });

    const wrongDifficulty = createModelOutput();
    wrongDifficulty.questions = wrongDifficulty.questions.map((question) => ({
      ...question,
      difficulty: "strict" as const,
    }));
    const difficultyProvider = sequenceProvider([
      JSON.stringify(wrongDifficulty),
      JSON.stringify(wrongDifficulty),
    ]);
    expect(
      await generateQuestionSet(createGenerateRequest(), difficultyProvider, {
        scoringVersion: SCORING_VERSION,
        now: fixedNow,
      }),
    ).toEqual({ ok: false, code: GENERATE_OUTPUT_ERRORS.invalidOutput });
  });

  it("兼容 Markdown 代码块包裹的 JSON", async () => {
    const provider = sequenceProvider([
      `\`\`\`json\n${JSON.stringify(createModelOutput())}\n\`\`\``,
    ]);
    const result = await generateQuestionSet(createGenerateRequest(), provider, {
      scoringVersion: SCORING_VERSION,
      now: fixedNow,
    });
    expect(result.ok).toBe(true);
  });

  it("含花括号但无法解析的输出会触发一次修复", async () => {
    const provider = sequenceProvider(["{broken}", JSON.stringify(createModelOutput())]);
    const result = await generateQuestionSet(createGenerateRequest(), provider, {
      scoringVersion: SCORING_VERSION,
      now: fixedNow,
    });
    expect(result.ok).toBe(true);
    expect(provider.calls).toBe(2);
  });

  it("题集结构非法时触发修复，不返回伪造题集", async () => {
    const duplicated = createModelOutput();
    const first = duplicated.questions[0];
    const second = duplicated.questions[1];
    if (!first || !second) throw new Error("测试输出缺少问题");
    second.id = first.id;
    const provider = sequenceProvider([JSON.stringify(duplicated), JSON.stringify(duplicated)]);

    const result = await generateQuestionSet(createGenerateRequest(), provider, {
      scoringVersion: SCORING_VERSION,
      now: fixedNow,
    });
    expect(result).toEqual({ ok: false, code: GENERATE_OUTPUT_ERRORS.invalidOutput });
  });

  it("特殊字符和代码围栏外的文本不会绕过 JSON 提取", async () => {
    const provider = sequenceProvider([
      `说明文字 ${JSON.stringify(createModelOutput())} 结尾说明`,
    ]);
    const result = await generateQuestionSet(createGenerateRequest(), provider, {
      scoringVersion: SCORING_VERSION,
      now: fixedNow,
    });
    expect(result.ok).toBe(true);
  });

  it("自定义提示词版本写入题集元数据", async () => {
    const request = createGenerateRequest();
    const provider = sequenceProvider([JSON.stringify(createModelOutput())]);
    const result = await generateQuestionSet(request, provider, {
      scoringVersion: SCORING_VERSION,
      promptVersion: "defense-loop-prompt-v2.0",
      now: fixedNow,
    });
    expect(result.ok && result.promptVersion).toBe("defense-loop-prompt-v2.0");
  });
});
