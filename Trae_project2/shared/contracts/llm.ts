import { z } from "zod";
import { evidenceResultSchema, questionSchema } from "./domain";

const requiredTextSchema = z.string().trim().min(1);

export const projectAnalysisSchema = z.object({
  summary: requiredTextSchema,
  claims: z.array(
    z.object({
      id: requiredTextSchema,
      text: requiredTextSchema,
      sourceType: z.enum(["material", "rubric"]),
      sourceId: requiredTextSchema.optional(),
      sourceQuote: requiredTextSchema,
    }),
  ),
  uncertainties: z.array(
    z.object({
      type: z.enum(["evidence", "logic", "scope", "risk"]),
      description: requiredTextSchema,
      sourceType: z.enum(["material", "rubric"]),
      sourceId: requiredTextSchema.optional(),
      sourceQuote: requiredTextSchema,
    }),
  ),
});

export const llmQuestionsSchema = z.object({
  questions: z.array(questionSchema).min(8).max(10),
});

export const llmGenerateSessionSchema = z
  .object({
    analysis: projectAnalysisSchema,
    questions: z.array(questionSchema).min(8).max(10),
  })
  .strict();

export const llmGapDraftSchema = z.object({
  evidenceId: requiredTextSchema.optional(),
  answerQuote: z.string().optional(),
  missingEvidence: requiredTextSchema,
  impact: requiredTextSchema,
  suggestion: requiredTextSchema,
  sourceQuote: z.string().optional(),
});

export const llmFollowUpSchema = z
  .object({
    needed: z.boolean(),
    text: requiredTextSchema.optional(),
    targetEvidenceIds: z.array(requiredTextSchema).optional(),
  })
  .refine(
    (followUp) =>
      !followUp.needed ||
      (followUp.text !== undefined && (followUp.targetEvidenceIds?.length ?? 0) > 0),
    {
      message: "需要追问时必须提供追问文本和目标证据 ID",
    },
  );

export const llmEvaluationSchema = z.object({
  evidence: z.array(evidenceResultSchema),
  gaps: z.array(llmGapDraftSchema),
  followUp: llmFollowUpSchema,
});

export const llmReportCopySchema = z
  .object({
    headline: requiredTextSchema.max(80),
    strengths: z.array(requiredTextSchema).max(3),
    priorityActions: z.array(requiredTextSchema).max(3),
  })
  .strict();

export type ProjectAnalysis = z.infer<typeof projectAnalysisSchema>;
export type LlmQuestions = z.infer<typeof llmQuestionsSchema>;
export type LlmGenerateSession = z.infer<typeof llmGenerateSessionSchema>;
export type LlmGapDraft = z.infer<typeof llmGapDraftSchema>;
export type LlmEvaluation = z.infer<typeof llmEvaluationSchema>;
export type LlmReportCopy = z.infer<typeof llmReportCopySchema>;
