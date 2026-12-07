import {
  SESSION_TRANSITION_ERRORS,
  roundReportSchema,
  sessionBaselineSchema,
  sessionRecordSchema,
} from "../contracts/domain";
import type {
  PendingOperation,
  RoundNo,
  RoundRecord,
  RoundReport,
  SessionDraft,
  SessionEvent,
  SessionRecord,
  SessionTransitionErrorCode,
  TransitionResult,
} from "../contracts/domain";
import { verifyQuestionSetHash } from "../baseline/hash";
import { computeComparison } from "../scoring/compute-comparison";

interface CreateDraftSessionInput {
  id: string;
  draft: SessionDraft;
  isExample: boolean;
  schemaVersion: number;
  promptVersion: string;
  scoringVersion: string;
  createdAt: string;
}

export function createDraftSession(input: CreateDraftSessionInput): SessionRecord {
  return sessionRecordSchema.parse({
    id: input.id,
    name: input.draft.project.title,
    state: "draft",
    isExample: input.isExample,
    draft: input.draft,
    baseline: null,
    rounds: [],
    schemaVersion: input.schemaVersion,
    promptVersion: input.promptVersion,
    scoringVersion: input.scoringVersion,
    createdAt: input.createdAt,
    updatedAt: input.createdAt,
  });
}

function ok(session: SessionRecord): TransitionResult {
  return { ok: true, session };
}

function fail(
  session: SessionRecord,
  errorCode: SessionTransitionErrorCode,
): TransitionResult {
  return { ok: false, session, errorCode };
}

function updateSession(
  session: SessionRecord,
  occurredAt: string,
  changes: Partial<SessionRecord>,
): SessionRecord {
  return { ...session, ...changes, updatedAt: occurredAt };
}

function getRound(session: SessionRecord, roundNo: RoundNo): RoundRecord | undefined {
  return session.rounds.find((round) => round.roundNo === roundNo);
}

function replaceRound(session: SessionRecord, nextRound: RoundRecord): RoundRecord[] {
  return session.rounds.map((round) => (round.roundNo === nextRound.roundNo ? nextRound : round));
}

function practiceState(roundNo: RoundNo): "round1_practice" | "round2_practice" {
  return roundNo === 1 ? "round1_practice" : "round2_practice";
}

function assessingState(roundNo: RoundNo): "round1_assessing" | "round2_assessing" {
  return roundNo === 1 ? "round1_assessing" : "round2_assessing";
}

function isRoundComplete(session: SessionRecord, roundNo: RoundNo): boolean {
  if (!session.baseline) return false;
  const round = getRound(session, roundNo);
  if (!round) return false;
  const answeredQuestionIds = new Set(
    round.answers.filter((answer) => answer.kind === "main").map((answer) => answer.questionId),
  );
  return session.baseline.questionSet.questions.every((question) =>
    answeredQuestionIds.has(question.id),
  );
}

function hasUsableMetrics(report: RoundReport): boolean {
  return (
    report.metrics.overallScore !== null ||
    report.metrics.evidenceCoverage !== null ||
    Object.values(report.metrics.dimensionScores).some((score) => score !== null)
  );
}

function reportMatchesBaseline(session: SessionRecord, report: RoundReport): boolean {
  return (
    session.baseline !== null &&
    report.questionSetHash === session.baseline.questionSetHash &&
    report.scoringVersion === session.scoringVersion &&
    report.promptVersion === session.promptVersion
  );
}

function matchingPendingOperation(
  session: SessionRecord,
  type: PendingOperation["type"],
  requestId: string,
  roundNo?: RoundNo,
): boolean {
  const pending = session.pendingOperation;
  return (
    pending?.type === type &&
    pending.requestId === requestId &&
    (roundNo === undefined || pending.roundNo === roundNo)
  );
}

async function applyReport(
  session: SessionRecord,
  event: Extract<SessionEvent, { type: "REPORT_READY" | "PARTIAL" }>,
): Promise<TransitionResult> {
  const { roundNo, report: rawReport, occurredAt } = event;
  if (session.state !== assessingState(roundNo)) {
    return fail(session, SESSION_TRANSITION_ERRORS.invalidTransition);
  }
  if (!matchingPendingOperation(session, "generate-report", event.requestId, roundNo)) {
    return fail(session, SESSION_TRANSITION_ERRORS.pendingOperationMismatch);
  }
  if (!session.baseline) return fail(session, SESSION_TRANSITION_ERRORS.invalidBaseline);

  const parsedReport = roundReportSchema.safeParse(rawReport);
  const round = getRound(session, roundNo);
  if (
    !parsedReport.success ||
    !round ||
    parsedReport.data.roundNo !== roundNo ||
    !reportMatchesBaseline(session, parsedReport.data) ||
    !hasUsableMetrics(parsedReport.data)
  ) {
    return fail(session, SESSION_TRANSITION_ERRORS.invalidReport);
  }
  const report = parsedReport.data;
  const nextRound: RoundRecord = { ...round, report, completedAt: occurredAt };
  const rounds = replaceRound(session, nextRound);
  if (roundNo === 2) {
    const round1 = getRound(session, 1);
    if (!round1) return fail(session, SESSION_TRANSITION_ERRORS.roundNotFound);
    const comparison = computeComparison(round1, nextRound, session.baseline);
    const expectedReliability = event.type === "PARTIAL" ? "partial" : "full";
    if (!comparison.comparable || comparison.reliability !== expectedReliability) {
      return fail(session, SESSION_TRANSITION_ERRORS.comparisonInvalid);
    }
  }

  return ok(
    updateSession(session, occurredAt, {
      state: roundNo === 1 ? "round1_report_ready" : "comparison_ready",
      rounds,
      pendingOperation: undefined,
    }),
  );
}

export async function transition(
  session: SessionRecord,
  event: SessionEvent,
): Promise<TransitionResult> {
  switch (event.type) {
    case "SUBMIT": {
      if (session.state !== "draft") {
        return fail(session, SESSION_TRANSITION_ERRORS.invalidTransition);
      }
      if (session.baseline !== null) {
        return fail(session, SESSION_TRANSITION_ERRORS.baselineExists);
      }
      return ok(
        updateSession(session, event.occurredAt, {
          state: "generating",
          pendingOperation: {
            type: "generate-session",
            requestId: event.requestId,
            startedAt: event.occurredAt,
          },
        }),
      );
    }

    case "GENERATED": {
      if (session.state !== "generating") {
        return fail(session, SESSION_TRANSITION_ERRORS.invalidTransition);
      }
      if (session.baseline !== null) {
        return fail(session, SESSION_TRANSITION_ERRORS.baselineExists);
      }
      if (!matchingPendingOperation(session, "generate-session", event.requestId)) {
        return fail(session, SESSION_TRANSITION_ERRORS.pendingOperationMismatch);
      }
      const parsedBaseline = sessionBaselineSchema.safeParse(event.baseline);
      if (
        !parsedBaseline.success ||
        parsedBaseline.data.questionSet.providerMeta.promptVersion !== session.promptVersion
      ) {
        return fail(session, SESSION_TRANSITION_ERRORS.invalidBaseline);
      }
      const baseline = parsedBaseline.data;
      if (!(await verifyQuestionSetHash(baseline, session.scoringVersion))) {
        return fail(session, SESSION_TRANSITION_ERRORS.baselineHashMismatch);
      }
      const round1: RoundRecord = {
        roundNo: 1,
        questionSetId: baseline.questionSet.id,
        answers: [],
        assessments: [],
        effectiveDurationSeconds: 0,
        startedAt: event.occurredAt,
      };
      return ok(
        updateSession(session, event.occurredAt, {
          state: "round1_practice",
          baseline,
          rounds: [round1],
          pendingOperation: undefined,
        }),
      );
    }

    case "FAILED": {
      const { operation } = event;
      const validSource =
        (operation.type === "generate-session" && session.state === "generating") ||
        (operation.type === "evaluate-answer" &&
          operation.roundNo !== undefined &&
          operation.questionId !== undefined &&
          session.state === practiceState(operation.roundNo)) ||
        (operation.type === "generate-report" &&
          operation.roundNo !== undefined &&
          session.state === assessingState(operation.roundNo));
      if (!validSource) return fail(session, SESSION_TRANSITION_ERRORS.invalidTransition);
      return ok(
        updateSession(session, event.occurredAt, {
          state: "failed",
          pendingOperation: operation,
        }),
      );
    }

    case "RETRY_GENERATION": {
      const pending = session.pendingOperation;
      if (session.state !== "failed" || pending?.type !== "generate-session") {
        return fail(session, SESSION_TRANSITION_ERRORS.invalidTransition);
      }
      if (session.baseline !== null) {
        return fail(session, SESSION_TRANSITION_ERRORS.baselineExists);
      }
      return ok(
        updateSession(session, event.occurredAt, {
          state: "generating",
          pendingOperation: { ...pending, requestId: event.requestId, startedAt: event.occurredAt },
        }),
      );
    }

    case "RETRY_EVALUATION": {
      const pending = session.pendingOperation;
      if (
        session.state !== "failed" ||
        pending?.type !== "evaluate-answer" ||
        pending.roundNo === undefined
      ) {
        return fail(session, SESSION_TRANSITION_ERRORS.invalidTransition);
      }
      return ok(
        updateSession(session, event.occurredAt, {
          state: practiceState(pending.roundNo),
          pendingOperation: { ...pending, requestId: event.requestId, startedAt: event.occurredAt },
        }),
      );
    }

    case "RETRY_REPORT": {
      const pending = session.pendingOperation;
      if (
        session.state !== "failed" ||
        pending?.type !== "generate-report" ||
        pending.roundNo === undefined
      ) {
        return fail(session, SESSION_TRANSITION_ERRORS.invalidTransition);
      }
      return ok(
        updateSession(session, event.occurredAt, {
          state: assessingState(pending.roundNo),
          pendingOperation: { ...pending, requestId: event.requestId, startedAt: event.occurredAt },
        }),
      );
    }

    case "COMPLETE_ROUND": {
      if (session.state !== practiceState(event.roundNo)) {
        return fail(session, SESSION_TRANSITION_ERRORS.invalidTransition);
      }
      if (!isRoundComplete(session, event.roundNo)) {
        return fail(session, SESSION_TRANSITION_ERRORS.incompleteRound);
      }
      return ok(
        updateSession(session, event.occurredAt, {
          state: assessingState(event.roundNo),
          pendingOperation: {
            type: "generate-report",
            requestId: event.requestId,
            startedAt: event.occurredAt,
            roundNo: event.roundNo,
          },
        }),
      );
    }

    case "REPORT_READY":
    case "PARTIAL":
      return applyReport(session, event);

    case "START_ROUND_TWO": {
      if (session.state !== "round1_report_ready") {
        return fail(session, SESSION_TRANSITION_ERRORS.invalidTransition);
      }
      if (!session.baseline) return fail(session, SESSION_TRANSITION_ERRORS.invalidBaseline);
      const round1 = getRound(session, 1);
      if (
        !round1?.report ||
        getRound(session, 2) !== undefined ||
        !reportMatchesBaseline(session, round1.report)
      ) {
        return fail(session, SESSION_TRANSITION_ERRORS.invalidTransition);
      }
      if (!(await verifyQuestionSetHash(session.baseline, session.scoringVersion))) {
        return fail(session, SESSION_TRANSITION_ERRORS.baselineHashMismatch);
      }
      const round2: RoundRecord = {
        roundNo: 2,
        questionSetId: session.baseline.questionSet.id,
        answers: [],
        assessments: [],
        effectiveDurationSeconds: 0,
        startedAt: event.occurredAt,
      };
      return ok(
        updateSession(session, event.occurredAt, {
          state: "round2_practice",
          rounds: [...session.rounds, round2],
        }),
      );
    }

    case "NEW_SESSION": {
      if (session.state !== "comparison_ready") {
        return fail(session, SESSION_TRANSITION_ERRORS.invalidTransition);
      }
      const parsedSession = sessionRecordSchema.safeParse(event.newSession);
      if (
        !parsedSession.success ||
        parsedSession.data.id === session.id ||
        parsedSession.data.state !== "draft" ||
        parsedSession.data.baseline !== null ||
        parsedSession.data.rounds.length !== 0
      ) {
        return fail(session, SESSION_TRANSITION_ERRORS.invalidNewSession);
      }
      return ok(parsedSession.data);
    }
  }
}
