import type { ZodError } from "zod";
import { generateReportResponseSchema } from "../../shared/contracts/api";
import type { GenerateReportRequest, GenerateReportResponse } from "../../shared/contracts/api";
import type { GapRecord, RoundMetrics } from "../../shared/contracts/domain";
import { llmReportCopySchema } from "../../shared/contracts/llm";
import type { LlmReportCopy } from "../../shared/contracts/llm";
import { computeRoundMetrics } from "../../shared/scoring/compute-round";
import { computeGapSeverity } from "../../shared/scoring/severity";
import { extractJsonObject } from "./json";
import { PROMPT_VERSION, buildRepairPrompt, buildReportCopyPrompt } from "./prompt-builder";
import type { PromptPair } from "./prompt-builder";
import type { LlmProvider } from "./provider";

export const REPORT_OUTPUT_ERRORS = {
  invalidOutput: "INVALID_MODEL_OUTPUT",
  insufficientData: "REPORT_DATA_INSUFFICIENT",
} as const;

export type ReportOutputErrorCode =
  (typeof REPORT_OUTPUT_ERRORS)[keyof typeof REPORT_OUTPUT_ERRORS];

export interface GenerateReportOptions {
  promptVersion?: string;
}

export type GenerateReportResult =
  | {
      ok: true;
      response: GenerateReportResponse;
      modelAlias: string;
      promptVersion: string;
    }
  | { ok: false; code: ReportOutputErrorCode };

function zodIssues(error: ZodError): string[] {
  return error.issues.map((issue) => {
    const path = issue.path.join(".") || "root";
    return `${path}: ${issue.message}`;
  });
}

function hasUsableMetrics(metrics: RoundMetrics): boolean {
  return (
    metrics.overallScore !== null ||
    metrics.evidenceCoverage !== null ||
    Object.values(metrics.dimensionScores).some((score) => score !== null)
  );
}

function effectiveDurationSeconds(request: GenerateReportRequest): number {
  return request.answers.reduce((sum, answer) => sum + answer.durationSeconds, 0);
}

export function collectReportGaps(request: GenerateReportRequest): GapRecord[] {
  const questionsById = new Map(
    request.questionSet.questions.map((question) => [question.id, question]),
  );
  const statusByQuestion = new Map<string, Map<string, "covered" | "partial" | "missing">>();
  for (const assessment of request.assessments) {
    const statuses = new Map<string, "covered" | "partial" | "missing">();
    for (const evidence of assessment.evidence) {
      statuses.set(evidence.evidenceId, evidence.status);
    }
    statusByQuestion.set(assessment.questionId, statuses);
  }

  const severityRank: Record<GapRecord["severity"], number> = { high: 0, medium: 1, low: 2 };
  const seen = new Set<string>();
  const gaps: GapRecord[] = [];

  for (const assessment of request.assessments) {
    const question = questionsById.get(assessment.questionId);
    if (!question) continue;
    for (const gap of assessment.gaps) {
      const key = `${gap.questionId}:${gap.evidenceId ?? gap.id}`;
      if (seen.has(key)) continue;

      let severity = gap.severity;
      if (gap.evidenceId) {
        const expected = question.expectedEvidence.find(
          (evidence) => evidence.id === gap.evidenceId,
        );
        const status = statusByQuestion.get(assessment.questionId)?.get(gap.evidenceId);
        if (!expected || !status) continue;
        const computed = computeGapSeverity(status, expected.critical);
        if (!computed) continue;
        severity = computed;
      } else if (gap.questionId !== question.id) {
        continue;
      }

      seen.add(key);
      gaps.push({ ...gap, severity });
    }
  }

  gaps.sort((left, right) => {
    const rank = severityRank[left.severity] - severityRank[right.severity];
    if (rank !== 0) return rank;
    return left.questionId.localeCompare(right.questionId);
  });
  return gaps;
}

export function buildReportWarnings(metrics: RoundMetrics): string[] {
  const warnings: string[] = [];
  const hasNullDimension = Object.values(metrics.dimensionScores).some(
    (score) => score === null,
  );
  if (metrics.assessmentCompleteness < 1 || hasNullDimension) {
    warnings.push("部分题目评估失败，分数和缺口只基于已评估的数据。");
  }
  if (metrics.questionCompletionRate < 1) {
    warnings.push("本轮有题目被跳过，相关预期证据按缺失处理。");
  }
  if (metrics.overallScore === null) {
    warnings.push("本轮可用数据不足，未计算综合分。");
  }
  return warnings;
}

export async function generateReport(
  request: GenerateReportRequest,
  provider: LlmProvider,
  options: GenerateReportOptions = {},
): Promise<GenerateReportResult> {
  const promptVersion = options.promptVersion ?? PROMPT_VERSION;

  const metrics = computeRoundMetrics(
    request.questionSet,
    request.answers,
    request.assessments,
    request.rubric,
    effectiveDurationSeconds(request),
  );
  if (!hasUsableMetrics(metrics)) {
    return { ok: false, code: REPORT_OUTPUT_ERRORS.insufficientData };
  }

  const gaps = collectReportGaps(request);
  const warnings = buildReportWarnings(metrics);
  const basePrompt = buildReportCopyPrompt({
    projectTitle: request.project.title,
    questions: request.questionSet.questions.map((question) => ({
      id: question.id,
      text: question.text,
      dimension: question.dimension,
    })),
    metrics,
    gaps,
  });
  let prompt: PromptPair = basePrompt;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const raw = await provider.complete(prompt);
    const parsedJson = extractJsonObject(raw);
    const parsed =
      parsedJson === null ? null : llmReportCopySchema.safeParse(parsedJson);

    let issues: string[];
    if (parsed === null) {
      issues = ["root: 输出不是合法的 JSON 对象"];
    } else if (!parsed.success) {
      issues = zodIssues(parsed.error);
    } else {
      const response = buildResponse(parsed.data, metrics, gaps, warnings);
      if (response) {
        return {
          ok: true,
          response,
          modelAlias: provider.modelAlias,
          promptVersion,
        };
      }
      return { ok: false, code: REPORT_OUTPUT_ERRORS.invalidOutput };
    }

    if (attempt === 0) {
      prompt = buildRepairPrompt(basePrompt, issues);
    }
  }

  return { ok: false, code: REPORT_OUTPUT_ERRORS.invalidOutput };
}

function buildResponse(
  copy: LlmReportCopy,
  metrics: RoundMetrics,
  gaps: GapRecord[],
  warnings: string[],
): GenerateReportResponse | null {
  const parsed = generateReportResponseSchema.safeParse({
    headline: copy.headline,
    strengths: copy.strengths,
    priorityActions: copy.priorityActions,
    gaps,
    metrics,
    warnings,
  });
  return parsed.success ? parsed.data : null;
}
