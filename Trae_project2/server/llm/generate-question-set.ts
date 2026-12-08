import type { ZodError } from "zod";
import { generateSessionResponseSchema } from "../../shared/contracts/api";
import type {
  GenerateSessionRequest,
  GenerateSessionResponse,
} from "../../shared/contracts/api";
import { DIMENSIONS, questionSetSchema } from "../../shared/contracts/domain";
import { llmGenerateSessionSchema } from "../../shared/contracts/llm";
import type { LlmGenerateSession } from "../../shared/contracts/llm";
import { computeQuestionSetHash } from "../../shared/baseline/hash";
import { validateAnalysisGrounding, validateQuestionGrounding } from "../validation/grounding";
import { extractJsonObject } from "./json";
import { PROMPT_VERSION, buildGenerateSessionPrompt, buildRepairPrompt } from "./prompt-builder";
import type { PromptPair } from "./prompt-builder";
import type { LlmProvider } from "./provider";

export const GENERATE_OUTPUT_ERRORS = {
  invalidOutput: "INVALID_MODEL_OUTPUT",
} as const;

export type GenerateOutputErrorCode =
  (typeof GENERATE_OUTPUT_ERRORS)[keyof typeof GENERATE_OUTPUT_ERRORS];

export interface GenerateQuestionSetOptions {
  scoringVersion: string;
  promptVersion?: string;
  now?: () => Date;
}

export type GenerateQuestionSetResult =
  | {
      ok: true;
      response: GenerateSessionResponse;
      modelAlias: string;
      promptVersion: string;
    }
  | { ok: false; code: GenerateOutputErrorCode };

interface BuildResponseResult {
  ok: boolean;
  response?: GenerateSessionResponse;
  issues: string[];
}

function zodIssues(error: ZodError): string[] {
  return error.issues.map((issue) => {
    const path = issue.path.join(".") || "root";
    return `${path}: ${issue.message}`;
  });
}

function outputIssues(output: LlmGenerateSession, request: GenerateSessionRequest): string[] {
  const issues: string[] = [];

  if (output.questions.length !== request.settings.questionCount) {
    issues.push(
      `questions: 需要 ${request.settings.questionCount} 个问题，实际为 ${output.questions.length}`,
    );
  }

  const missingDimensions = DIMENSIONS.filter(
    (dimension) => !output.questions.some((question) => question.dimension === dimension),
  );
  if (missingDimensions.length > 0) {
    issues.push(`questions: 缺少维度 ${missingDimensions.join("、")}`);
  }

  output.questions.forEach((question, index) => {
    if (question.difficulty !== request.settings.difficulty) {
      issues.push(`questions.${index}.difficulty: 与练习难度设置不一致`);
    }
    const grounding = validateQuestionGrounding(question, request.project, request.rubric);
    issues.push(
      ...grounding.issues.map((issue) => `${issue.path.join(".")}: ${issue.code}`),
    );
  });

  const analysis = validateAnalysisGrounding(output.analysis, request.project, request.rubric);
  issues.push(...analysis.issues.map((issue) => `${issue.path.join(".")}: ${issue.code}`));

  return issues;
}

async function buildResponse(
  output: LlmGenerateSession,
  request: GenerateSessionRequest,
  provider: LlmProvider,
  options: GenerateQuestionSetOptions,
  promptVersion: string,
  generatedAt: string,
): Promise<BuildResponseResult> {
  const questionSet = questionSetSchema.safeParse({
    id: `qs-${request.requestId}`,
    questions: output.questions,
    providerMeta: {
      provider: provider.providerName,
      modelAlias: provider.modelAlias,
      promptVersion,
      generatedAt,
    },
  });
  if (!questionSet.success) return { ok: false, issues: zodIssues(questionSet.error) };

  const questionSetHash = await computeQuestionSetHash(
    {
      id: `baseline-${request.requestId}`,
      project: request.project,
      rubric: request.rubric,
      settings: request.settings,
      questionSet: questionSet.data,
      questionSetHash: "0".repeat(64),
      createdAt: generatedAt,
    },
    options.scoringVersion,
  );

  const response = generateSessionResponseSchema.safeParse({
    analysis: output.analysis,
    questions: questionSet.data.questions,
    questionSetId: questionSet.data.id,
    providerMeta: questionSet.data.providerMeta,
    questionSetHash,
    warnings: [],
  });
  if (!response.success) return { ok: false, issues: zodIssues(response.error) };

  return { ok: true, response: response.data, issues: [] };
}

export async function generateQuestionSet(
  request: GenerateSessionRequest,
  provider: LlmProvider,
  options: GenerateQuestionSetOptions,
): Promise<GenerateQuestionSetResult> {
  const promptVersion = options.promptVersion ?? PROMPT_VERSION;
  const now = options.now ?? (() => new Date());
  const basePrompt = buildGenerateSessionPrompt(request);
  let prompt: PromptPair = basePrompt;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const raw = await provider.complete(prompt);
    const parsedJson = extractJsonObject(raw);
    const parsed =
      parsedJson === null ? null : llmGenerateSessionSchema.safeParse(parsedJson);

    let issues: string[];
    if (parsed === null) {
      issues = ["root: 输出不是合法的 JSON 对象"];
    } else if (!parsed.success) {
      issues = zodIssues(parsed.error);
    } else {
      issues = outputIssues(parsed.data, request);
      if (issues.length === 0) {
        const built = await buildResponse(
          parsed.data,
          request,
          provider,
          options,
          promptVersion,
          now().toISOString(),
        );
        if (built.ok && built.response) {
          return {
            ok: true,
            response: built.response,
            modelAlias: provider.modelAlias,
            promptVersion,
          };
        }
        issues = built.issues;
      }
    }

    if (attempt === 0) {
      prompt = buildRepairPrompt(basePrompt, issues);
    }
  }

  return { ok: false, code: GENERATE_OUTPUT_ERRORS.invalidOutput };
}
