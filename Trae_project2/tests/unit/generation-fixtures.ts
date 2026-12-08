import type { GenerateSessionRequest, GenerateSessionResponse } from "../../shared/contracts/api";
import type { LlmGenerateSession } from "../../shared/contracts/llm";
import { PROMPT_VERSION, SCORING_VERSION } from "../../shared/contracts/domain";
import { computeQuestionSetHash } from "../../shared/baseline/hash";
import type { LlmProvider } from "../../server/llm/provider";
import { createQuestion, createSessionDraft } from "./fixtures";
import { TEST_DATE } from "./fixtures";

export function createGenerateRequest(
  overrides: Partial<GenerateSessionRequest> = {},
): GenerateSessionRequest {
  const draft = createSessionDraft();
  return {
    requestId: "request-1",
    project: draft.project,
    rubric: draft.rubric,
    settings: draft.settings,
    client: { appVersion: "0.1.0", locale: "zh-CN" },
    ...overrides,
  };
}

export function createModelOutput(questionCount = 8): LlmGenerateSession {
  return {
    analysis: {
      summary: "项目使用缓存降低重复计算",
      claims: [
        {
          id: "claim-1",
          text: "项目实现了缓存",
          sourceType: "material",
          sourceQuote: "项目使用缓存降低重复计算",
        },
      ],
      uncertainties: [
        {
          type: "evidence",
          description: "缺少对比数据",
          sourceType: "material",
          sourceQuote: "样本量有限",
        },
      ],
    },
    questions: Array.from({ length: questionCount }, (_, index) => createQuestion(index + 1)),
  };
}

export interface RecordingProvider extends LlmProvider {
  readonly calls: number;
}

export function sequenceProvider(outputs: string[]): RecordingProvider {
  let index = 0;
  let callCount = 0;
  return {
    providerName: "test-provider",
    modelAlias: "test-model",
    get calls() {
      return callCount;
    },
    async complete() {
      const output = outputs[Math.min(index, outputs.length - 1)] ?? "";
      index += 1;
      callCount += 1;
      return output;
    },
  };
}

export async function buildGenerateResponse(
  request: GenerateSessionRequest,
  overrides: { questionSetHash?: string } = {},
): Promise<GenerateSessionResponse> {
  const base = createModelOutput();
  const questions = Array.from(
    { length: request.settings.questionCount },
    (_, index) => ({
      ...createQuestion(index + 1),
      difficulty: request.settings.difficulty,
    }),
  );
  const providerMeta = {
    provider: "test-provider",
    modelAlias: "test-model",
    promptVersion: PROMPT_VERSION,
    generatedAt: TEST_DATE,
  };
  const questionSet = { id: "qs-test", questions, providerMeta };
  const questionSetHash = await computeQuestionSetHash(
    {
      id: "baseline-test",
      project: request.project,
      rubric: request.rubric,
      settings: request.settings,
      questionSet,
      questionSetHash: "0".repeat(64),
      createdAt: TEST_DATE,
    },
    SCORING_VERSION,
  );
  return {
    analysis: base.analysis,
    questions,
    questionSetId: questionSet.id,
    providerMeta,
    questionSetHash: overrides.questionSetHash ?? questionSetHash,
    warnings: [],
  };
}
