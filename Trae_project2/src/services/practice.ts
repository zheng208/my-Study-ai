import type {
  AnswerRecord,
  AssessmentRecord,
  EvidenceResult,
  EvidenceStatus,
  GapRecord,
  PendingOperation,
  Question,
  RoundNo,
  RoundRecord,
  RoundReport,
  SessionEvent,
  SessionRecord,
} from "../../shared/contracts/domain";
import { SESSION_TRANSITION_ERRORS } from "../../shared/contracts/domain";
import { computeComparison } from "../../shared/scoring/compute-comparison";
import { computeGapSeverity, evidenceValue } from "../../shared/scoring/severity";
import { transition } from "../../shared/session/state-machine";
import {
  SESSION_REPOSITORY_ERRORS,
  saveSession,
  saveSessionDraftMirror,
} from "../db/session-repository";
import type {
  KeyValueStorage,
  RepositoryResult,
  SessionDraftMirror,
} from "../db/session-repository";
import {
  requestEvaluateAnswer,
  requestGenerateReport,
} from "./api-client";
import type { ApiClientDeps } from "./api-client";

export type FollowUpRecord = NonNullable<AssessmentRecord["followUp"]>;

export const PRACTICE_FLOW_ERRORS = {
  roundNotFound: "ROUND_NOT_FOUND",
  assessmentFailed: "ASSESSMENT_FAILED",
  reportFailed: "REPORT_FAILED",
  localSaveFailed: SESSION_REPOSITORY_ERRORS.writeFailed,
} as const;

export interface AnswerInput {
  questionId: string;
  kind: "main" | "followup";
  followUpId?: string;
  text: string;
  skipped: boolean;
  durationSeconds: number;
}

function defaultCreateId(): string {
  const cryptoObject = globalThis.crypto;
  if (cryptoObject?.randomUUID) return cryptoObject.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export interface FlowDeps {
  storage?: KeyValueStorage | null;
  fetchImpl?: ApiClientDeps["fetchImpl"];
  now?: () => Date;
  createId?: () => string;
}

function getRound(session: SessionRecord, roundNo: RoundNo): RoundRecord | undefined {
  return session.rounds.find((round) => round.roundNo === roundNo);
}

function withRound(session: SessionRecord, nextRound: RoundRecord, updatedAt: string): SessionRecord {
  return {
    ...session,
    rounds: session.rounds.map((round) =>
      round.roundNo === nextRound.roundNo ? nextRound : round,
    ),
    updatedAt,
  };
}

export function countFollowUpsThisRound(round: RoundRecord): number {
  return round.assessments.filter((assessment) => assessment.followUp !== undefined).length;
}

export function findAssessment(
  round: RoundRecord,
  questionId: string,
): AssessmentRecord | undefined {
  return round.assessments.find((assessment) => assessment.questionId === questionId);
}

export function buildAnswerRecord(
  input: AnswerInput,
  submittedAt: string,
  id: string,
): AnswerRecord {
  return {
    id,
    questionId: input.questionId,
    kind: input.kind,
    ...(input.followUpId ? { followUpId: input.followUpId } : {}),
    text: input.text,
    skipped: input.skipped,
    submittedAt,
    durationSeconds: input.durationSeconds,
  };
}

export function upsertAnswer(
  session: SessionRecord,
  roundNo: RoundNo,
  answer: AnswerRecord,
  updatedAt: string,
): SessionRecord {
  const round = getRound(session, roundNo);
  if (!round) throw new Error(PRACTICE_FLOW_ERRORS.roundNotFound);
  const answers = round.answers.filter(
    (existing) =>
      !(
        existing.questionId === answer.questionId &&
        existing.kind === answer.kind &&
        existing.followUpId === answer.followUpId
      ),
  );
  return withRound(session, { ...round, answers: [...answers, answer] }, updatedAt);
}

export function upsertAssessment(
  session: SessionRecord,
  roundNo: RoundNo,
  assessment: AssessmentRecord,
  updatedAt: string,
): SessionRecord {
  const round = getRound(session, roundNo);
  if (!round) throw new Error(PRACTICE_FLOW_ERRORS.roundNotFound);
  const assessments = round.assessments.filter(
    (existing) => existing.questionId !== assessment.questionId,
  );
  return withRound(
    session,
    { ...round, assessments: [...assessments, assessment] },
    updatedAt,
  );
}

function persist(session: SessionRecord, storage?: KeyValueStorage | null): RepositoryResult<SessionRecord> {
  return saveSession(session, storage);
}

export function saveAnswer(
  session: SessionRecord,
  roundNo: RoundNo,
  input: AnswerInput,
  deps: FlowDeps = {},
): RepositoryResult<SessionRecord> {
  const now = deps.now ?? (() => new Date());
  const createId = deps.createId ?? defaultCreateId;
  const occurredAt = now().toISOString();
  const answer = buildAnswerRecord(input, occurredAt, `answer-${createId()}`);
  const updated = upsertAnswer(session, roundNo, answer, occurredAt);
  return persist(updated, deps.storage);
}

export function saveAnswerDraft(
  session: SessionRecord,
  roundNo: RoundNo,
  questionId: string,
  text: string,
  deps: FlowDeps = {},
): RepositoryResult<SessionDraftMirror> {
  const now = deps.now ?? (() => new Date());
  return saveSessionDraftMirror(
    {
      sessionId: session.id,
      roundNo,
      questionId,
      text,
      updatedAt: now().toISOString(),
    },
    deps.storage,
  );
}

export function skipQuestion(
  session: SessionRecord,
  roundNo: RoundNo,
  question: Question,
  deps: FlowDeps = {},
): RepositoryResult<SessionRecord> {
  const now = deps.now ?? (() => new Date());
  const createId = deps.createId ?? defaultCreateId;
  const occurredAt = now().toISOString();
  const answer = buildAnswerRecord(
    {
      questionId: question.id,
      kind: "main",
      text: "",
      skipped: true,
      durationSeconds: 0,
    },
    occurredAt,
    `answer-${createId()}`,
  );
  const withAnswer = upsertAnswer(session, roundNo, answer, occurredAt);
  const withAssessment = upsertAssessment(
    withAnswer,
    roundNo,
    buildSkippedAssessment(question),
    occurredAt,
  );
  return persist(withAssessment, deps.storage);
}

function buildGapsForSkipped(question: Question): GapRecord[] {
  return question.expectedEvidence.map((evidence) => ({
    id: `gap-${question.id}-${evidence.id}`,
    questionId: question.id,
    evidenceId: evidence.id,
    dimension: question.dimension,
    severity: evidence.critical ? "high" : "medium",
    missingEvidence: evidence.description,
    impact: evidence.critical
      ? "关键证据缺失，本题的论证链条无法成立。"
      : "证据不足，回答结论缺少可核验的支撑。",
    suggestion: `补充能定位的数据、对比、过程或限制说明，用来支撑“${evidence.description}”。`,
  }));
}

export function buildSkippedAssessment(question: Question): AssessmentRecord {
  return {
    questionId: question.id,
    evidence: question.expectedEvidence.map((evidence) => ({
      evidenceId: evidence.id,
      status: "missing",
      reason: "本题已跳过，未提供回答",
    })),
    gaps: buildGapsForSkipped(question),
    status: "complete",
  };
}

function buildAssessment(
  question: Question,
  response: {
    evidence: EvidenceResult[];
    gaps: GapRecord[];
    followUp: { needed: boolean; text?: string; targetEvidenceIds?: string[] };
    completeness: { expectedEvidenceCount: number; assessedEvidenceCount: number };
  },
  createId: () => string,
): AssessmentRecord {
  const followUp: FollowUpRecord | undefined =
    response.followUp.needed && response.followUp.text && response.followUp.targetEvidenceIds
      ? {
          id: `followup-${createId()}`,
          questionId: question.id,
          text: response.followUp.text,
          targetEvidenceIds: response.followUp.targetEvidenceIds,
        }
      : undefined;

  return {
    questionId: question.id,
    evidence: response.evidence,
    gaps: response.gaps,
    ...(followUp ? { followUp } : {}),
    status:
      response.completeness.assessedEvidenceCount >= response.completeness.expectedEvidenceCount
        ? "complete"
        : "partial",
  };
}

interface MergeContext {
  question: Question;
}

export function mergeAssessment(
  previous: AssessmentRecord,
  incoming: AssessmentRecord,
  followUpAnswer: AnswerRecord,
  context: MergeContext,
): AssessmentRecord {
  const previousById = new Map(previous.evidence.map((item) => [item.evidenceId, item]));
  const incomingById = new Map(incoming.evidence.map((item) => [item.evidenceId, item]));

  const evidence: EvidenceResult[] = context.question.expectedEvidence.map((expected) => {
    const before = previousById.get(expected.id);
    const after = incomingById.get(expected.id);
    if (!before) {
      return after ?? { evidenceId: expected.id, status: "missing", reason: "未评估" };
    }
    if (!after) return before;
    return evidenceValue(after.status) >= evidenceValue(before.status) ? after : before;
  });

  const statusById = new Map(evidence.map((item) => [item.evidenceId, item.status]));
  const previousGaps = new Map(
    previous.gaps
      .filter((gap) => gap.evidenceId)
      .map((gap) => [gap.evidenceId as string, gap]),
  );
  const incomingGaps = new Map(
    incoming.gaps
      .filter((gap) => gap.evidenceId)
      .map((gap) => [gap.evidenceId as string, gap]),
  );
  const gaps: GapRecord[] = [];
  for (const [evidenceId, gap] of new Map([...previousGaps, ...incomingGaps])) {
    const expected = context.question.expectedEvidence.find((item) => item.id === evidenceId);
    const status = statusById.get(evidenceId) as EvidenceStatus | undefined;
    if (!expected || !status) continue;
    const severity = computeGapSeverity(status, expected.critical);
    if (!severity) continue;
    gaps.push({ ...gap, severity });
  }

  return {
    questionId: context.question.id,
    evidence,
    gaps,
    ...(previous.followUp ? { followUp: previous.followUp } : {}),
    followUpAnswer,
    status: incoming.status,
  };
}

export type EvaluateQuestionResult =
  | {
      ok: true;
      session: SessionRecord;
      assessment: AssessmentRecord;
    }
  | {
      ok: false;
      code: string;
      message: string;
      retryable: boolean;
      session: SessionRecord;
    };

export interface EvaluateQuestionInput {
  session: SessionRecord;
  roundNo: RoundNo;
  question: Question;
  answer: AnswerRecord;
  mode: "main" | "followup";
  existingFollowUp?: FollowUpRecord;
}

export async function evaluateQuestion(
  input: EvaluateQuestionInput,
  deps: FlowDeps = {},
): Promise<EvaluateQuestionResult> {
  const now = deps.now ?? (() => new Date());
  const createId = deps.createId ?? defaultCreateId;
  const occurredAt = now().toISOString();
  const round = getRound(input.session, input.roundNo);
  if (!round) {
    return {
      ok: false,
      code: PRACTICE_FLOW_ERRORS.roundNotFound,
      message: "找不到本轮答题记录，请返回首页重新进入。",
      retryable: false,
      session: input.session,
    };
  }

  const result = await requestEvaluateAnswer(
    {
      requestId: createId(),
      sessionId: input.session.id,
      roundNo: input.roundNo,
      question: input.question,
      answer: input.answer,
      mode: input.mode,
      followUpCountThisRound: countFollowUpsThisRound(round),
      ...(input.existingFollowUp ? { existingFollowUp: input.existingFollowUp } : {}),
    },
    { fetchImpl: deps.fetchImpl },
  );

  if (!result.ok) {
    // 主回答评估失败时记录失败评估，保留答案，报告会标记“部分数据”；追问失败不覆盖已有评估。
    if (input.mode === "main") {
      const failedAssessment: AssessmentRecord = {
        questionId: input.question.id,
        evidence: [],
        gaps: [],
        status: "failed",
      };
      const updated = upsertAssessment(input.session, input.roundNo, failedAssessment, occurredAt);
      const saved = persist(updated, deps.storage);
      return {
        ok: false,
        code: result.code,
        message: `${result.message} 你的回答已保存，可以重试本题评估。`,
        retryable: result.retryable,
        session: saved.ok ? saved.value : updated,
      };
    }
    return {
      ok: false,
      code: result.code,
      message: `${result.message} 你的补充回答文本仍保留在当前页面，可以重试。`,
      retryable: result.retryable,
      session: input.session,
    };
  }

  const incoming = buildAssessment(input.question, result.response, createId);
  const previous = findAssessment(round, input.question.id);
  const assessment =
    input.mode === "followup" && previous
      ? mergeAssessment(previous, incoming, input.answer, { question: input.question })
      : incoming;

  const updated = upsertAssessment(input.session, input.roundNo, assessment, occurredAt);
  const saved = persist(updated, deps.storage);
  if (!saved.ok) {
    return {
      ok: false,
      code: PRACTICE_FLOW_ERRORS.localSaveFailed,
      message: "评估结果已返回，但无法保存到本地。请检查浏览器存储后重试。",
      retryable: true,
      session: updated,
    };
  }

  return { ok: true, session: saved.value, assessment };
}

export type CompleteRoundResult =
  | { ok: true; session: SessionRecord }
  | {
      ok: false;
      stage: "transition" | "request" | "report" | "save";
      code: string;
      message: string;
      retryable: boolean;
      session: SessionRecord;
    };

function requirePendingReportOperation(
  session: SessionRecord,
  roundNo: RoundNo,
): PendingOperation {
  const pending = session.pendingOperation;
  /* v8 ignore start */
  if (pending?.type !== "generate-report" || pending.roundNo !== roundNo) {
    throw new Error("缺少报告生成请求状态");
  }
  /* v8 ignore stop */
  return pending;
}

export async function completeRoundAndGenerateReport(
  session: SessionRecord,
  roundNo: RoundNo,
  deps: FlowDeps = {},
): Promise<CompleteRoundResult> {
  const now = deps.now ?? (() => new Date());
  const createId = deps.createId ?? defaultCreateId;
  const requestId = createId();

  const started = await transition(session, {
    type: "COMPLETE_ROUND",
    roundNo,
    requestId,
    occurredAt: now().toISOString(),
  });
  if (!started.ok) {
    return {
      ok: false,
      stage: "transition",
      code: started.errorCode,
      message: "本轮还有题目没有作答，无法生成报告。",
      retryable: false,
      session: started.session,
    };
  }

  return requestReportAndFinish(started.session, roundNo, requestId, deps);
}

export async function retryGenerateReport(
  session: SessionRecord,
  deps: FlowDeps = {},
): Promise<CompleteRoundResult> {
  const pending = session.pendingOperation;
  if (
    session.state !== "failed" ||
    pending?.type !== "generate-report" ||
    pending.roundNo === undefined
  ) {
    return {
      ok: false,
      stage: "transition",
      code: PRACTICE_FLOW_ERRORS.reportFailed,
      message: "当前没有可重试的报告请求。",
      retryable: false,
      session,
    };
  }

  const now = deps.now ?? (() => new Date());
  const createId = deps.createId ?? defaultCreateId;
  const requestId = createId();
  const retried = await transition(session, {
    type: "RETRY_REPORT",
    requestId,
    occurredAt: now().toISOString(),
  });
  /* v8 ignore start */
  if (!retried.ok) {
    return {
      ok: false,
      stage: "transition",
      code: retried.errorCode,
      message: "无法恢复报告生成状态，请返回首页后重新进入。",
      retryable: false,
      session: retried.session,
    };
  }
  /* v8 ignore stop */

  return requestReportAndFinish(retried.session, pending.roundNo, requestId, deps);
}

export type StartSecondRoundResult =
  | { ok: true; session: SessionRecord }
  | {
      ok: false;
      code: string;
      message: string;
      retryable: boolean;
      session: SessionRecord;
    };

export function secondRoundErrorMessage(code: string): string {
  if (code === SESSION_TRANSITION_ERRORS.invalidTransition) {
    return "第一轮报告还没有完成，或第二轮已经开始，不能重复进入。";
  }
  if (code === SESSION_TRANSITION_ERRORS.invalidBaseline) {
    return "缺少不可变基线，无法复用同一题集。";
  }
  if (code === SESSION_TRANSITION_ERRORS.baselineHashMismatch) {
    return "题集哈希与当前基线不一致，不能开始同基准第二轮。";
  }
  return "无法开始第二轮，请返回第一轮报告后重试。";
}

export async function startSecondRound(
  session: SessionRecord,
  deps: FlowDeps = {},
): Promise<StartSecondRoundResult> {
  const now = deps.now ?? (() => new Date());
  const started = await transition(session, {
    type: "START_ROUND_TWO",
    occurredAt: now().toISOString(),
  });
  if (!started.ok) {
    return {
      ok: false,
      code: started.errorCode,
      message: secondRoundErrorMessage(started.errorCode),
      retryable: false,
      session: started.session,
    };
  }

  const saved = persist(started.session, deps.storage);
  if (!saved.ok) {
    return {
      ok: false,
      code: PRACTICE_FLOW_ERRORS.localSaveFailed,
      message: "第二轮已创建，但无法保存到本地。请检查浏览器存储后重试。",
      retryable: true,
      session: started.session,
    };
  }
  return { ok: true, session: saved.value };
}

async function requestReportAndFinish(
  assessing: SessionRecord,
  roundNo: RoundNo,
  requestId: string,
  deps: FlowDeps,
): Promise<CompleteRoundResult> {
  const now = deps.now ?? (() => new Date());
  const baseline = assessing.baseline;
  const round = getRound(assessing, roundNo);
  if (!baseline || !round) {
    return {
      ok: false,
      stage: "report",
      code: PRACTICE_FLOW_ERRORS.reportFailed,
      message: "本轮缺少题集或答题记录，无法生成报告。",
      retryable: false,
      session: assessing,
    };
  }

  const apiResult = await requestGenerateReport(
    {
      requestId,
      sessionId: assessing.id,
      roundNo,
      project: baseline.project,
      rubric: baseline.rubric,
      questionSet: baseline.questionSet,
      answers: round.answers,
      assessments: round.assessments,
      scoringVersion: assessing.scoringVersion,
    },
    { fetchImpl: deps.fetchImpl },
  );

  if (!apiResult.ok) {
    const operation = requirePendingReportOperation(assessing, roundNo);
    const failed = await transition(assessing, {
      type: "FAILED",
      operation,
      occurredAt: now().toISOString(),
    });
    const retained = failed.session;
    const saved = persist(retained, deps.storage);
    return {
      ok: false,
      stage: "request",
      code: apiResult.code,
      message: `${apiResult.message} 你的回答仍已保存；报告没有生成，可以重试。`,
      retryable: apiResult.retryable,
      session: saved.ok ? saved.value : retained,
    };
  }

  const report: RoundReport = {
    roundNo,
    headline: apiResult.response.headline,
    strengths: apiResult.response.strengths,
    priorityActions: apiResult.response.priorityActions,
    gaps: apiResult.response.gaps,
    metrics: apiResult.response.metrics,
    warnings: apiResult.response.warnings,
    questionSetHash: baseline.questionSetHash,
    scoringVersion: assessing.scoringVersion,
    promptVersion: assessing.promptVersion,
    generatedAt: now().toISOString(),
  };

  const occurredAt = now().toISOString();
  let event: SessionEvent;
  if (roundNo === 2) {
    const round1 = getRound(assessing, 1);
    const round2 = getRound(assessing, 2);
    const comparison =
      round1 && round2 ? computeComparison(round1, { ...round2, report }, baseline) : null;
    event =
      comparison?.comparable && comparison.reliability === "partial"
        ? { type: "PARTIAL", roundNo: 2, requestId, report, occurredAt }
        : { type: "REPORT_READY", roundNo: 2, requestId, report, occurredAt };
  } else {
    event = { type: "REPORT_READY", roundNo: 1, requestId, report, occurredAt };
  }

  const finished = await transition(assessing, event);
  if (!finished.ok) {
    const operation = requirePendingReportOperation(assessing, roundNo);
    const failed = await transition(assessing, {
      type: "FAILED",
      operation,
      occurredAt: now().toISOString(),
    });
    const retained = failed.session;
    return {
      ok: false,
      stage: "report",
      code: finished.errorCode,
      message: "报告未通过本地基线或版本校验，没有保存。你的回答仍已保留。",
      retryable: true,
      session: retained,
    };
  }

  const saved = persist(finished.session, deps.storage);
  if (!saved.ok) {
    return {
      ok: false,
      stage: "save",
      code: PRACTICE_FLOW_ERRORS.localSaveFailed,
      message: "报告已生成，但无法保存到本地。请检查浏览器存储后重试。",
      retryable: true,
      session: finished.session,
    };
  }
  return { ok: true, session: saved.value };
}
