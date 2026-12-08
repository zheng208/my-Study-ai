import { z } from "zod";
import {
  answerRecordSchema,
  assessmentRecordSchema,
  evidenceResultSchema,
  gapRecordSchema,
  practiceSettingsSchema,
  projectSnapshotSchema,
  questionSchema,
  questionSetSchema,
  roundMetricsSchema,
  roundNoSchema,
  rubricSnapshotSchema,
  llmProviderMetaSchema,
} from "./domain";
import { llmFollowUpSchema, projectAnalysisSchema } from "./llm";

const requestIdSchema = z.string().trim().min(1);

export const apiSuccessMetaSchema = z.object({
  requestId: requestIdSchema,
  promptVersion: z.string().trim().min(1),
  promptBuiltAt: z.iso.datetime().optional(),
  modelAlias: z.string().trim().min(1).optional(),
});

export const apiFailureSchema = z.object({
  ok: z.literal(false),
  error: z.object({
    code: z.string().trim().min(1),
    message: z.string().trim().min(1),
    retryable: z.boolean(),
    fieldErrors: z.record(z.string(), z.string()).optional(),
    retryAfterSeconds: z.number().int().nonnegative().optional(),
  }),
  meta: z.object({ requestId: requestIdSchema }),
});

export function apiSuccessSchema<T extends z.ZodType>(dataSchema: T) {
  return z.object({
    ok: z.literal(true),
    data: dataSchema,
    meta: apiSuccessMetaSchema,
  });
}

export const generateSessionRequestSchema = z.object({
  requestId: requestIdSchema,
  project: projectSnapshotSchema,
  rubric: rubricSnapshotSchema,
  settings: practiceSettingsSchema,
  client: z.object({
    appVersion: z.string().trim().min(1),
    locale: z.literal("zh-CN"),
  }),
});

export const generateSessionResponseSchema = z.object({
  analysis: projectAnalysisSchema,
  questions: z.array(questionSchema).min(8).max(10),
  questionSetId: z.string().trim().min(1),
  providerMeta: llmProviderMetaSchema,
  questionSetHash: z.string().regex(/^[a-f0-9]{64}$/),
  warnings: z.array(z.string()),
});

export const evaluateAnswerRequestSchema = z.object({
  requestId: requestIdSchema,
  sessionId: z.string().trim().min(1),
  roundNo: roundNoSchema,
  question: questionSchema,
  answer: answerRecordSchema,
  mode: z.enum(["main", "followup"]),
  followUpCountThisRound: z.number().int().min(0).max(3),
  existingFollowUp: z
    .object({
      id: z.string().trim().min(1),
      text: z.string().trim().min(1),
    })
    .optional(),
});

export const evaluateAnswerResponseSchema = z.object({
  questionId: z.string().trim().min(1),
  evidence: z.array(evidenceResultSchema),
  gaps: z.array(gapRecordSchema),
  followUp: llmFollowUpSchema,
  completeness: z.object({
    expectedEvidenceCount: z.number().int().min(2).max(4),
    assessedEvidenceCount: z.number().int().min(0).max(4),
  }),
});

export const generateReportRequestSchema = z.object({
  requestId: requestIdSchema,
  sessionId: z.string().trim().min(1),
  roundNo: roundNoSchema,
  project: projectSnapshotSchema,
  rubric: rubricSnapshotSchema,
  questionSet: questionSetSchema,
  answers: z.array(answerRecordSchema),
  assessments: z.array(assessmentRecordSchema),
  scoringVersion: z.string().trim().min(1),
});

export const generateReportResponseSchema = z.object({
  headline: z.string().trim().min(1).max(80),
  strengths: z.array(z.string().trim().min(1)).max(3),
  priorityActions: z.array(z.string().trim().min(1)).max(3),
  gaps: z.array(gapRecordSchema),
  metrics: roundMetricsSchema,
  warnings: z.array(z.string()),
});

export const healthResponseSchema = z.object({
  ok: z.literal(true),
  buildVersion: z.string().trim().min(1),
  promptVersion: z.string().trim().min(1),
  scoringVersion: z.string().trim().min(1),
  modelConfigured: z.boolean(),
  timestamp: z.iso.datetime(),
});

export type ApiFailure = z.infer<typeof apiFailureSchema>;
export type ApiSuccessMeta = z.infer<typeof apiSuccessMetaSchema>;
export type GenerateSessionRequest = z.infer<typeof generateSessionRequestSchema>;
export type GenerateSessionResponse = z.infer<typeof generateSessionResponseSchema>;
export type EvaluateAnswerRequest = z.infer<typeof evaluateAnswerRequestSchema>;
export type EvaluateAnswerResponse = z.infer<typeof evaluateAnswerResponseSchema>;
export type GenerateReportRequest = z.infer<typeof generateReportRequestSchema>;
export type GenerateReportResponse = z.infer<typeof generateReportResponseSchema>;
export type HealthResponse = z.infer<typeof healthResponseSchema>;
