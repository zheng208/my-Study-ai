import type { ZodError } from "zod";
import { evaluateAnswerResponseSchema } from "../../shared/contracts/api";
import type { EvaluateAnswerRequest, EvaluateAnswerResponse } from "../../shared/contracts/api";
import type {
  EvidenceResult,
  GapRecord,
  Question,
} from "../../shared/contracts/domain";
import { llmEvaluationSchema } from "../../shared/contracts/llm";
import type { LlmEvaluation } from "../../shared/contracts/llm";
import { computeGapSeverity } from "../../shared/scoring/severity";
import { quoteAppearsInText } from "../../shared/text/quote";
import { extractJsonObject } from "./json";
import {
  PROMPT_VERSION,
  buildEvaluateAnswerPrompt,
  buildRepairPrompt,
} from "./prompt-builder";
import type { PromptPair } from "./prompt-builder";
import type { LlmProvider } from "./provider";

export const EVALUATE_OUTPUT_ERRORS = {
  invalidOutput: "INVALID_MODEL_OUTPUT",
} as const;

export type EvaluateOutputErrorCode =
  (typeof EVALUATE_OUTPUT_ERRORS)[keyof typeof EVALUATE_OUTPUT_ERRORS];

export interface EvaluateAnswerOptions {
  promptVersion?: string;
  now?: () => Date;
}

export type EvaluateAnswerResult =
  | {
      ok: true;
      response: EvaluateAnswerResponse;
      modelAlias: string;
      promptVersion: string;
    }
  | { ok: false; code: EvaluateOutputErrorCode };

export const MAX_FOLLOW_UPS_PER_ROUND = 3;

function zodIssues(error: ZodError): string[] {
  return error.issues.map((issue) => {
    const path = issue.path.join(".") || "root";
    return `${path}: ${issue.message}`;
  });
}

function validQuote(candidate: string | undefined, answerText: string): string | undefined {
  if (!candidate || !answerText.trim()) return undefined;
  return quoteAppearsInText(candidate, answerText) ? candidate : undefined;
}

function normalizeEvidence(
  question: Question,
  output: LlmEvaluation,
  answerText: string,
): EvidenceResult[] {
  const provided = new Map<string, LlmEvaluation["evidence"][number]>();
  for (const result of output.evidence) {
    if (!provided.has(result.evidenceId)) provided.set(result.evidenceId, result);
  }

  // 以预期证据顺序重建，忽略不存在或重复的证据 ID，遗漏项按 missing 补齐。
  return question.expectedEvidence.map((expected) => {
    const result = provided.get(expected.id);
    if (!result) {
      return {
        evidenceId: expected.id,
        status: "missing",
        reason: "模型未返回该预期证据，按缺失处理",
      };
    }
    const answerQuote = validQuote(result.answerQuote, answerText);
    return {
      evidenceId: expected.id,
      status: result.status,
      reason: result.reason,
      ...(answerQuote ? { answerQuote } : {}),
    };
  });
}

function normalizeGaps(
  question: Question,
  evidence: EvidenceResult[],
  output: LlmEvaluation,
  answerText: string,
): GapRecord[] {
  const evidenceById = new Map(evidence.map((result) => [result.evidenceId, result]));
  const expectedById = new Map(
    question.expectedEvidence.map((expected) => [expected.id, expected]),
  );
  const seen = new Set<string>();
  const gaps: GapRecord[] = [];

  for (const draft of output.gaps) {
    const evidenceId = draft.evidenceId;
    if (!evidenceId) continue;
    const expected = expectedById.get(evidenceId);
    const result = evidenceById.get(evidenceId);
    if (!expected || !result || seen.has(evidenceId)) continue;

    const severity = computeGapSeverity(result.status, expected.critical);
    if (!severity) continue;

    seen.add(evidenceId);
    const answerQuote = validQuote(draft.answerQuote, answerText);
    gaps.push({
      id: `gap-${question.id}-${evidenceId}`,
      questionId: question.id,
      evidenceId,
      dimension: question.dimension,
      severity,
      missingEvidence: draft.missingEvidence,
      impact: draft.impact,
      suggestion: draft.suggestion,
      ...(answerQuote ? { answerQuote } : {}),
    });
  }

  // 关键证据完全缺失时必须出现在高风险缺口列表；模型遗漏时用确定性文案补齐。
  for (const expected of question.expectedEvidence) {
    const result = evidenceById.get(expected.id);
    if (!expected.critical || result?.status !== "missing" || seen.has(expected.id)) continue;
    seen.add(expected.id);
    gaps.push({
      id: `gap-${question.id}-${expected.id}`,
      questionId: question.id,
      evidenceId: expected.id,
      dimension: question.dimension,
      severity: "high",
      missingEvidence: expected.description,
      impact: "关键证据缺失，本题的论证链条无法成立。",
      suggestion: `补充能定位的数据、对比、过程或限制说明，用来支撑“${expected.description}”。`,
    });
  }

  return gaps;
}

function normalizeFollowUp(
  question: Question,
  request: EvaluateAnswerRequest,
  output: LlmEvaluation,
): EvaluateAnswerResponse["followUp"] {
  if (request.mode === "followup") return { needed: false };
  if (request.followUpCountThisRound >= MAX_FOLLOW_UPS_PER_ROUND) return { needed: false };
  if (!output.followUp.needed) return { needed: false };

  const expectedIds = new Set(question.expectedEvidence.map((evidence) => evidence.id));
  const targets = Array.from(
    new Set((output.followUp.targetEvidenceIds ?? []).filter((id) => expectedIds.has(id))),
  );
  const text = output.followUp.text?.trim();
  if (!text || targets.length === 0) return { needed: false };

  return { needed: true, text, targetEvidenceIds: targets };
}

export function normalizeEvaluation(
  request: EvaluateAnswerRequest,
  output: LlmEvaluation,
): EvaluateAnswerResponse | null {
  const evidence = normalizeEvidence(request.question, output, request.answer.text);
  const gaps = normalizeGaps(request.question, evidence, output, request.answer.text);
  const followUp = normalizeFollowUp(request.question, request, output);

  const expectedIds = new Set(request.question.expectedEvidence.map((item) => item.id));
  const validProvidedCount = new Set(
    output.evidence
      .map((result) => result.evidenceId)
      .filter((evidenceId) => expectedIds.has(evidenceId)),
  ).size;

  const parsed = evaluateAnswerResponseSchema.safeParse({
    questionId: request.question.id,
    evidence,
    gaps,
    followUp,
    completeness: {
      expectedEvidenceCount: request.question.expectedEvidence.length,
      assessedEvidenceCount: Math.min(validProvidedCount, request.question.expectedEvidence.length),
    },
  });
  return parsed.success ? parsed.data : null;
}

export async function evaluateAnswer(
  request: EvaluateAnswerRequest,
  provider: LlmProvider,
  options: EvaluateAnswerOptions = {},
): Promise<EvaluateAnswerResult> {
  const promptVersion = options.promptVersion ?? PROMPT_VERSION;
  const basePrompt = buildEvaluateAnswerPrompt(request);
  let prompt: PromptPair = basePrompt;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const raw = await provider.complete(prompt);
    const parsedJson = extractJsonObject(raw);
    const parsed =
      parsedJson === null ? null : llmEvaluationSchema.safeParse(parsedJson);

    let issues: string[];
    if (parsed === null) {
      issues = ["root: 输出不是合法的 JSON 对象"];
    } else if (!parsed.success) {
      issues = zodIssues(parsed.error);
    } else {
      const normalized = normalizeEvaluation(request, parsed.data);
      if (normalized) {
        return {
          ok: true,
          response: normalized,
          modelAlias: provider.modelAlias,
          promptVersion,
        };
      }
      return { ok: false, code: EVALUATE_OUTPUT_ERRORS.invalidOutput };
    }

    if (attempt === 0) {
      prompt = buildRepairPrompt(basePrompt, issues);
    }
  }

  return { ok: false, code: EVALUATE_OUTPUT_ERRORS.invalidOutput };
}
