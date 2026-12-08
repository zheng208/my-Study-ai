import { z } from "zod";

export const DIMENSIONS = ["logic", "evidence", "innovation", "risk"] as const;
export const SCORING_VERSION = "defense-loop-scoring-v1.0";
export const PROMPT_VERSION = "defense-loop-prompt-v1.0";
export const WEIGHT_TOLERANCE = 0.0001;

export const dimensionSchema = z.enum(DIMENSIONS);
export const evidenceStatusSchema = z.enum(["covered", "partial", "missing"]);
export const gapSeveritySchema = z.enum(["high", "medium", "low"]);
export const roundNoSchema = z.union([z.literal(1), z.literal(2)]);
export const difficultySchema = z.enum(["standard", "strict"]);
export const practiceStateSchema = z.enum([
  "draft",
  "generating",
  "round1_practice",
  "round1_assessing",
  "round1_report_ready",
  "round2_practice",
  "round2_assessing",
  "comparison_ready",
  "failed",
]);

const idSchema = z.string().trim().min(1);
const requiredTextSchema = z.string().trim().min(1);
const isoDateTimeSchema = z.iso.datetime();
const unitWeightSchema = z.number().finite().min(0).max(1);

export const projectSnapshotSchema = z.object({
  projectType: z.enum(["course", "competition", "graduation", "other"]),
  title: requiredTextSchema,
  summary: z.string(),
  goal: z.string(),
  highlights: z.string(),
  implementation: z.string(),
  personalContribution: z.string(),
  knownWeaknesses: z.string(),
});

export const rubricSnapshotSchema = z
  .object({
    templateId: idSchema,
    dimensions: z
      .array(
        z.object({
          id: dimensionSchema,
          label: requiredTextSchema,
          weight: unitWeightSchema,
        }),
      )
      .length(DIMENSIONS.length),
    criteria: z.array(
      z.object({
        id: idSchema,
        label: requiredTextSchema,
        dimension: dimensionSchema,
        weight: unitWeightSchema,
      }),
    ),
    customText: z.string().optional(),
  })
  .superRefine((rubric, ctx) => {
    const dimensionIds = rubric.dimensions.map(({ id }) => id);
    if (new Set(dimensionIds).size !== DIMENSIONS.length) {
      ctx.addIssue({
        code: "custom",
        path: ["dimensions"],
        message: "四个评分维度必须各出现一次",
      });
    }

    const weightSum = rubric.dimensions.reduce((sum, dimension) => sum + dimension.weight, 0);
    if (Math.abs(weightSum - 1) > WEIGHT_TOLERANCE) {
      ctx.addIssue({
        code: "custom",
        path: ["dimensions"],
        message: "四维权重之和必须为 1",
      });
    }

    const criterionIds = rubric.criteria.map(({ id }) => id);
    if (new Set(criterionIds).size !== criterionIds.length) {
      ctx.addIssue({
        code: "custom",
        path: ["criteria"],
        message: "评分项 ID 不得重复",
      });
    }
  });

export const practiceSettingsSchema = z.object({
  questionCount: z.union([z.literal(8), z.literal(9), z.literal(10)]),
  difficulty: difficultySchema,
  maxFollowUpsPerSession: z.literal(3),
});

export const groundingSchema = z.object({
  sourceType: z.enum(["material", "rubric"]),
  sourceId: idSchema.optional(),
  sourceQuote: requiredTextSchema,
  label: requiredTextSchema,
});

export const expectedEvidenceSchema = z
  .object({
    id: idSchema,
    description: requiredTextSchema,
    weight: z.union([z.literal(1), z.literal(2)]),
    critical: z.boolean(),
  })
  .refine((evidence) => evidence.critical === (evidence.weight === 2), {
    message: "关键证据权重必须为 2，普通证据权重必须为 1",
  });

export const questionSchema = z
  .object({
    id: idSchema,
    order: z.number().int().positive(),
    category: requiredTextSchema,
    dimension: dimensionSchema,
    rubricItemIds: z.array(idSchema),
    text: requiredTextSchema,
    whyAsked: requiredTextSchema,
    grounding: z.array(groundingSchema).min(1),
    expectedEvidence: z.array(expectedEvidenceSchema).min(2).max(4),
    difficulty: difficultySchema,
    hint: z.string(),
  })
  .superRefine((question, ctx) => {
    const evidenceIds = question.expectedEvidence.map(({ id }) => id);
    if (new Set(evidenceIds).size !== evidenceIds.length) {
      ctx.addIssue({
        code: "custom",
        path: ["expectedEvidence"],
        message: "同一问题内的预期证据 ID 不得重复",
      });
    }
  });

export const llmProviderMetaSchema = z.object({
  provider: requiredTextSchema,
  modelAlias: requiredTextSchema,
  promptVersion: requiredTextSchema,
  generatedAt: isoDateTimeSchema,
});

export const questionSetSchema = z
  .object({
    id: idSchema,
    questions: z.array(questionSchema).min(8).max(10),
    providerMeta: llmProviderMetaSchema,
  })
  .superRefine((questionSet, ctx) => {
    const questionIds = questionSet.questions.map(({ id }) => id);
    if (new Set(questionIds).size !== questionIds.length) {
      ctx.addIssue({
        code: "custom",
        path: ["questions"],
        message: "主问题 ID 不得重复",
      });
    }

    const orders = questionSet.questions.map(({ order }) => order).sort((a, b) => a - b);
    if (orders.some((order, index) => order !== index + 1)) {
      ctx.addIssue({
        code: "custom",
        path: ["questions"],
        message: "主问题 order 必须连续覆盖 1 到 N",
      });
    }

    for (const dimension of DIMENSIONS) {
      if (!questionSet.questions.some((question) => question.dimension === dimension)) {
        ctx.addIssue({
          code: "custom",
          path: ["questions"],
          message: `评分维度 ${dimension} 至少需要一个主问题`,
        });
      }
    }
  });

export const sessionBaselineSchema = z
  .object({
    id: idSchema,
    project: projectSnapshotSchema,
    rubric: rubricSnapshotSchema,
    settings: practiceSettingsSchema,
    questionSet: questionSetSchema,
    questionSetHash: z.string().regex(/^[a-f0-9]{64}$/),
    createdAt: isoDateTimeSchema,
  })
  .superRefine((baseline, ctx) => {
    if (baseline.settings.questionCount !== baseline.questionSet.questions.length) {
      ctx.addIssue({
        code: "custom",
        path: ["questionSet", "questions"],
        message: "实际题量必须与练习设置一致",
      });
    }
    if (
      baseline.questionSet.questions.some(
        (question) => question.difficulty !== baseline.settings.difficulty,
      )
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["settings", "difficulty"],
        message: "题集难度必须与基线设置一致",
      });
    }
  });

export const answerRecordSchema = z
  .object({
    id: idSchema,
    questionId: idSchema,
    kind: z.enum(["main", "followup"]),
    followUpId: idSchema.optional(),
    text: z.string().max(1500),
    skipped: z.boolean(),
    submittedAt: isoDateTimeSchema,
    durationSeconds: z.number().finite().int().nonnegative(),
  })
  .refine((answer) => answer.skipped || answer.text.trim().length > 0, {
    path: ["text"],
    message: "未跳过的回答不能为空",
  });

export const evidenceResultSchema = z.object({
  evidenceId: idSchema,
  status: evidenceStatusSchema,
  answerQuote: z.string().optional(),
  reason: requiredTextSchema,
});

export const followUpSchema = z.object({
  id: idSchema,
  questionId: idSchema,
  text: requiredTextSchema,
  targetEvidenceIds: z.array(idSchema).min(1),
});

export const gapRecordSchema = z.object({
  id: idSchema,
  questionId: idSchema,
  evidenceId: idSchema.optional(),
  dimension: dimensionSchema,
  severity: gapSeveritySchema,
  answerQuote: z.string().optional(),
  missingEvidence: requiredTextSchema,
  impact: requiredTextSchema,
  suggestion: requiredTextSchema,
  sourceQuote: z.string().optional(),
});

export const assessmentRecordSchema = z.object({
  questionId: idSchema,
  evidence: z.array(evidenceResultSchema),
  gaps: z.array(gapRecordSchema),
  followUp: followUpSchema.optional(),
  followUpAnswer: answerRecordSchema.optional(),
  status: z.enum(["complete", "partial", "failed"]),
});

const nullableScoreSchema = z.number().finite().min(0).max(100).nullable();

export const roundMetricsSchema = z.object({
  dimensionScores: z.object({
    logic: nullableScoreSchema,
    evidence: nullableScoreSchema,
    innovation: nullableScoreSchema,
    risk: nullableScoreSchema,
  }),
  overallScore: nullableScoreSchema,
  evidenceCoverage: nullableScoreSchema,
  assessmentCompleteness: unitWeightSchema,
  highRiskGapCount: z.number().int().nonnegative(),
  questionCompletionRate: unitWeightSchema,
  effectiveDurationSeconds: z.number().finite().int().nonnegative(),
});

export const roundReportSchema = z.object({
  roundNo: roundNoSchema,
  headline: requiredTextSchema.max(80),
  strengths: z.array(requiredTextSchema).max(3),
  priorityActions: z.array(requiredTextSchema).max(3),
  gaps: z.array(gapRecordSchema),
  metrics: roundMetricsSchema,
  warnings: z.array(requiredTextSchema).optional(),
  questionSetHash: z.string().regex(/^[a-f0-9]{64}$/),
  scoringVersion: requiredTextSchema,
  promptVersion: requiredTextSchema,
  generatedAt: isoDateTimeSchema,
});

export const roundRecordSchema = z
  .object({
    roundNo: roundNoSchema,
    questionSetId: idSchema,
    answers: z.array(answerRecordSchema),
    assessments: z.array(assessmentRecordSchema),
    report: roundReportSchema.optional(),
    effectiveDurationSeconds: z.number().finite().int().nonnegative(),
    startedAt: isoDateTimeSchema.optional(),
    completedAt: isoDateTimeSchema.optional(),
  })
  .refine((round) => !round.report || round.report.roundNo === round.roundNo, {
    path: ["report", "roundNo"],
    message: "报告轮次必须与所属轮次一致",
  });

export const pendingOperationSchema = z.object({
  type: z.enum(["generate-session", "evaluate-answer", "generate-report"]),
  requestId: idSchema,
  startedAt: isoDateTimeSchema,
  roundNo: roundNoSchema.optional(),
  questionId: idSchema.optional(),
});

export const sessionDraftSchema = z.object({
  project: projectSnapshotSchema,
  rubric: rubricSnapshotSchema,
  settings: practiceSettingsSchema,
});

export const sessionRecordSchema = z
  .object({
    id: idSchema,
    name: requiredTextSchema,
    state: practiceStateSchema,
    isExample: z.boolean(),
    draft: sessionDraftSchema,
    baseline: sessionBaselineSchema.nullable(),
    rounds: z.array(roundRecordSchema).max(2),
    pendingOperation: pendingOperationSchema.optional(),
    schemaVersion: z.number().int().positive(),
    promptVersion: requiredTextSchema,
    scoringVersion: requiredTextSchema,
    createdAt: isoDateTimeSchema,
    updatedAt: isoDateTimeSchema,
  })
  .superRefine((session, ctx) => {
    const roundNumbers = session.rounds.map(({ roundNo }) => roundNo);
    if (new Set(roundNumbers).size !== roundNumbers.length) {
      ctx.addIssue({
        code: "custom",
        path: ["rounds"],
        message: "同一练习不能包含重复轮次",
      });
    }
  });

export const comparisonResultSchema = z.object({
  comparable: z.boolean(),
  reliability: z.enum(["full", "partial", "invalid"]),
  reasonCodes: z.array(requiredTextSchema),
  deltas: z.object({
    overallScore: z.number().finite().optional(),
    evidenceCoverage: z.number().finite().optional(),
    highRiskGapCount: z.number().finite().optional(),
    completionRate: z.number().finite().optional(),
    durationSeconds: z.number().finite().optional(),
    dimensions: z.object({
      logic: z.number().finite().optional(),
      evidence: z.number().finite().optional(),
      innovation: z.number().finite().optional(),
      risk: z.number().finite().optional(),
    }),
  }),
});

export type Dimension = z.infer<typeof dimensionSchema>;
export type EvidenceStatus = z.infer<typeof evidenceStatusSchema>;
export type GapSeverity = z.infer<typeof gapSeveritySchema>;
export type RoundNo = z.infer<typeof roundNoSchema>;
export type PracticeState = z.infer<typeof practiceStateSchema>;
export type ProjectSnapshot = z.infer<typeof projectSnapshotSchema>;
export type RubricSnapshot = z.infer<typeof rubricSnapshotSchema>;
export type PracticeSettings = z.infer<typeof practiceSettingsSchema>;
export type Grounding = z.infer<typeof groundingSchema>;
export type ExpectedEvidence = z.infer<typeof expectedEvidenceSchema>;
export type Question = z.infer<typeof questionSchema>;
export type QuestionSet = z.infer<typeof questionSetSchema>;
export type SessionBaseline = z.infer<typeof sessionBaselineSchema>;
export type AnswerRecord = z.infer<typeof answerRecordSchema>;
export type EvidenceResult = z.infer<typeof evidenceResultSchema>;
export type GapRecord = z.infer<typeof gapRecordSchema>;
export type EvidenceGap = GapRecord;
export type AssessmentRecord = z.infer<typeof assessmentRecordSchema>;
export type RoundMetrics = z.infer<typeof roundMetricsSchema>;
export type RoundReport = z.infer<typeof roundReportSchema>;
export type RoundRecord = z.infer<typeof roundRecordSchema>;
export type PendingOperation = z.infer<typeof pendingOperationSchema>;
export type SessionDraft = z.infer<typeof sessionDraftSchema>;
export type SessionRecord = z.infer<typeof sessionRecordSchema>;
export type ComparisonResult = z.infer<typeof comparisonResultSchema>;

export const SESSION_TRANSITION_ERRORS = {
  invalidTransition: "INVALID_TRANSITION",
  invalidBaseline: "INVALID_BASELINE",
  baselineExists: "BASELINE_ALREADY_EXISTS",
  baselineHashMismatch: "BASELINE_HASH_MISMATCH",
  incompleteRound: "INCOMPLETE_ROUND",
  roundNotFound: "ROUND_NOT_FOUND",
  invalidReport: "INVALID_REPORT",
  comparisonInvalid: "COMPARISON_INVALID",
  pendingOperationMismatch: "PENDING_OPERATION_MISMATCH",
  invalidNewSession: "INVALID_NEW_SESSION",
} as const;

export type SessionTransitionErrorCode =
  (typeof SESSION_TRANSITION_ERRORS)[keyof typeof SESSION_TRANSITION_ERRORS];

interface TimedSessionEvent {
  occurredAt: string;
}

export type SessionEvent =
  | (TimedSessionEvent & { type: "SUBMIT"; requestId: string })
  | (TimedSessionEvent & {
      type: "GENERATED";
      requestId: string;
      baseline: SessionBaseline;
    })
  | (TimedSessionEvent & { type: "FAILED"; operation: PendingOperation })
  | (TimedSessionEvent & { type: "RETRY_GENERATION"; requestId: string })
  | (TimedSessionEvent & { type: "RETRY_EVALUATION"; requestId: string })
  | (TimedSessionEvent & { type: "RETRY_REPORT"; requestId: string })
  | (TimedSessionEvent & { type: "COMPLETE_ROUND"; roundNo: RoundNo; requestId: string })
  | (TimedSessionEvent & {
      type: "REPORT_READY";
      roundNo: RoundNo;
      requestId: string;
      report: RoundReport;
    })
  | (TimedSessionEvent & {
      type: "PARTIAL";
      roundNo: 2;
      requestId: string;
      report: RoundReport;
    })
  | (TimedSessionEvent & { type: "START_ROUND_TWO" })
  | (TimedSessionEvent & { type: "NEW_SESSION"; newSession: SessionRecord });

export type TransitionResult =
  | { ok: true; session: SessionRecord }
  | { ok: false; session: SessionRecord; errorCode: SessionTransitionErrorCode };
