import { describe, expect, it } from "vitest";
import {
  SCORING_VERSION,
  SESSION_TRANSITION_ERRORS,
  sessionRecordSchema,
} from "../../shared/contracts/domain";
import type {
  RoundNo,
  SessionRecord,
  TransitionResult,
} from "../../shared/contracts/domain";
import { computeQuestionSetHash } from "../../shared/baseline/hash";
import {
  createDraftSession,
  transition,
} from "../../shared/session/state-machine";
import {
  TEST_DATE,
  TEST_PROMPT_VERSION,
  createAnswer,
  createBaseline,
  createMetrics,
  createReport,
  createSessionDraft,
} from "./fixtures";

function newDraft(id = "session-1"): SessionRecord {
  return createDraftSession({
    id,
    draft: createSessionDraft(),
    isExample: false,
    schemaVersion: 1,
    promptVersion: TEST_PROMPT_VERSION,
    scoringVersion: SCORING_VERSION,
    createdAt: TEST_DATE,
  });
}

function unwrap(result: TransitionResult): SessionRecord {
  if (!result.ok) throw new Error(`状态迁移失败：${result.errorCode}`);
  return result.session;
}

async function validBaseline() {
  const baseline = createBaseline();
  return {
    ...baseline,
    questionSetHash: await computeQuestionSetHash(baseline, SCORING_VERSION),
  };
}

async function submittedDraft() {
  return unwrap(
    await transition(newDraft(), {
      type: "SUBMIT",
      requestId: "generate-request-1",
      occurredAt: TEST_DATE,
    }),
  );
}

async function generatedSession() {
  return unwrap(
    await transition(await submittedDraft(), {
      type: "GENERATED",
      requestId: "generate-request-1",
      baseline: await validBaseline(),
      occurredAt: TEST_DATE,
    }),
  );
}

function withAllAnswers(
  session: SessionRecord,
  roundNo: RoundNo,
  skipped = false,
): SessionRecord {
  if (!session.baseline) throw new Error("测试会话缺少基线");
  const answers = session.baseline.questionSet.questions.map((question) =>
    createAnswer(question, skipped),
  );
  return {
    ...session,
    rounds: session.rounds.map((round) =>
      round.roundNo === roundNo ? { ...round, answers } : round,
    ),
  };
}

async function completedRound(session: SessionRecord, roundNo: RoundNo) {
  return unwrap(
    await transition(withAllAnswers(session, roundNo), {
      type: "COMPLETE_ROUND",
      roundNo,
      requestId: `report-request-${roundNo}`,
      occurredAt: TEST_DATE,
    }),
  );
}

function reportFor(
  session: SessionRecord,
  roundNo: RoundNo,
  metrics = createMetrics(),
) {
  if (!session.baseline) throw new Error("测试会话缺少基线");
  return createReport(roundNo, metrics, {
    questionSetHash: session.baseline.questionSetHash,
    scoringVersion: session.scoringVersion,
    promptVersion: session.promptVersion,
  });
}

async function round1ReportReady() {
  const assessing = await completedRound(await generatedSession(), 1);
  return unwrap(
    await transition(assessing, {
      type: "REPORT_READY",
      roundNo: 1,
      requestId: "report-request-1",
      report: reportFor(assessing, 1),
      occurredAt: TEST_DATE,
    }),
  );
}

async function comparisonReady() {
  const round2 = unwrap(
    await transition(await round1ReportReady(), {
      type: "START_ROUND_TWO",
      occurredAt: TEST_DATE,
    }),
  );
  const assessing = await completedRound(round2, 2);
  return unwrap(
    await transition(assessing, {
      type: "REPORT_READY",
      roundNo: 2,
      requestId: "report-request-2",
      report: reportFor(assessing, 2),
      occurredAt: TEST_DATE,
    }),
  );
}

describe("生成与失败恢复", () => {
  it("draft 不包含伪造题集，SUBMIT 不修改原会话", async () => {
    const draft = newDraft();
    expect(draft.baseline).toBeNull();
    expect(sessionRecordSchema.safeParse(draft).success).toBe(true);

    const result = await transition(draft, {
      type: "SUBMIT",
      requestId: "generate-request-1",
      occurredAt: TEST_DATE,
    });
    expect(result.ok).toBe(true);
    expect(result.session.state).toBe("generating");
    expect(result.session.pendingOperation?.requestId).toBe("generate-request-1");
    expect(draft.state).toBe("draft");
    expect(draft.pendingOperation).toBeUndefined();
  });

  it("GENERATED 校验真实哈希并创建第一轮", async () => {
    const session = await generatedSession();
    expect(session.state).toBe("round1_practice");
    expect(session.baseline?.questionSet.questions).toHaveLength(8);
    expect(session.rounds[0]?.questionSetId).toBe(session.baseline?.questionSet.id);
    expect(session.pendingOperation).toBeUndefined();
  });

  it("伪造哈希、过期请求和非法题集均不能生成基线", async () => {
    const generating = await submittedDraft();
    const baseline = createBaseline();
    const badHash = await transition(generating, {
      type: "GENERATED",
      requestId: "generate-request-1",
      baseline,
      occurredAt: TEST_DATE,
    });
    expect(badHash).toMatchObject({
      ok: false,
      errorCode: SESSION_TRANSITION_ERRORS.baselineHashMismatch,
    });
    expect(badHash.session).toBe(generating);

    const stale = await transition(generating, {
      type: "GENERATED",
      requestId: "stale-request",
      baseline: await validBaseline(),
      occurredAt: TEST_DATE,
    });
    expect(stale).toMatchObject({
      ok: false,
      errorCode: SESSION_TRANSITION_ERRORS.pendingOperationMismatch,
    });

    const invalidBaseline = await validBaseline();
    invalidBaseline.questionSet.questions = invalidBaseline.questionSet.questions.slice(0, 7);
    const invalid = await transition(generating, {
      type: "GENERATED",
      requestId: "generate-request-1",
      baseline: invalidBaseline,
      occurredAt: TEST_DATE,
    });
    expect(invalid).toMatchObject({
      ok: false,
      errorCode: SESSION_TRANSITION_ERRORS.invalidBaseline,
    });
  });

  it("已有成功基线不能被重新提交覆盖", async () => {
    const generated = await generatedSession();
    const draftWithBaseline = { ...newDraft(), baseline: generated.baseline };
    const result = await transition(draftWithBaseline, {
      type: "SUBMIT",
      requestId: "another-request",
      occurredAt: TEST_DATE,
    });
    expect(result).toMatchObject({
      ok: false,
      errorCode: SESSION_TRANSITION_ERRORS.baselineExists,
    });
    expect(result.session.baseline).toBe(generated.baseline);
  });

  it("生成失败保留草稿并按原操作重试", async () => {
    const generating = await submittedDraft();
    const operation = generating.pendingOperation;
    if (!operation) throw new Error("测试会话缺少生成操作");
    const failed = unwrap(
      await transition(generating, { type: "FAILED", operation, occurredAt: TEST_DATE }),
    );
    expect(failed.state).toBe("failed");
    expect(failed.draft).toEqual(generating.draft);

    const retried = unwrap(
      await transition(failed, {
        type: "RETRY_GENERATION",
        requestId: "generate-request-2",
        occurredAt: TEST_DATE,
      }),
    );
    expect(retried.state).toBe("generating");
    expect(retried.pendingOperation?.requestId).toBe("generate-request-2");

    const wrongRetry = await transition(failed, {
      type: "RETRY_EVALUATION",
      requestId: "wrong-request",
      occurredAt: TEST_DATE,
    });
    expect(wrongRetry.ok).toBe(false);
    expect(wrongRetry.session).toBe(failed);
  });
});

describe("答题、报告与重试", () => {
  it("全部主问题有回答或跳过记录后才能完成本轮", async () => {
    const generated = await generatedSession();
    const incomplete = await transition(generated, {
      type: "COMPLETE_ROUND",
      roundNo: 1,
      requestId: "report-request-1",
      occurredAt: TEST_DATE,
    });
    expect(incomplete).toMatchObject({
      ok: false,
      errorCode: SESSION_TRANSITION_ERRORS.incompleteRound,
    });
    expect(incomplete.session).toBe(generated);

    const skipped = await completedRound(generated, 1);
    expect(skipped.state).toBe("round1_assessing");
    expect(skipped.pendingOperation?.type).toBe("generate-report");
  });

  it("评估失败回到对应轮次，报告失败回到对应评估阶段", async () => {
    const generated = await generatedSession();
    const evaluationOperation = {
      type: "evaluate-answer" as const,
      requestId: "evaluation-request-1",
      startedAt: TEST_DATE,
      roundNo: 1 as const,
      questionId: "question-1",
    };
    const evaluationFailed = unwrap(
      await transition(generated, {
        type: "FAILED",
        operation: evaluationOperation,
        occurredAt: TEST_DATE,
      }),
    );
    const evaluationRetry = unwrap(
      await transition(evaluationFailed, {
        type: "RETRY_EVALUATION",
        requestId: "evaluation-request-2",
        occurredAt: TEST_DATE,
      }),
    );
    expect(evaluationRetry.state).toBe("round1_practice");
    expect(evaluationRetry.pendingOperation?.requestId).toBe("evaluation-request-2");

    const assessing = await completedRound(generated, 1);
    const reportOperation = assessing.pendingOperation;
    if (!reportOperation) throw new Error("测试会话缺少报告操作");
    const reportFailed = unwrap(
      await transition(assessing, {
        type: "FAILED",
        operation: reportOperation,
        occurredAt: TEST_DATE,
      }),
    );
    const reportRetry = unwrap(
      await transition(reportFailed, {
        type: "RETRY_REPORT",
        requestId: "report-request-retry",
        occurredAt: TEST_DATE,
      }),
    );
    expect(reportRetry.state).toBe("round1_assessing");
    expect(reportRetry.pendingOperation?.requestId).toBe("report-request-retry");
  });

  it("评估失败事件必须带轮次和题目上下文", async () => {
    const generated = await generatedSession();
    const result = await transition(generated, {
      type: "FAILED",
      operation: {
        type: "evaluate-answer",
        requestId: "evaluation-request-1",
        startedAt: TEST_DATE,
      },
      occurredAt: TEST_DATE,
    });
    expect(result.ok).toBe(false);
    expect(result.session).toBe(generated);
  });

  it("第一轮报告保存后清除待处理操作", async () => {
    const session = await round1ReportReady();
    expect(session.state).toBe("round1_report_ready");
    expect(session.rounds[0]?.report?.metrics.overallScore).toBe(75);
    expect(session.pendingOperation).toBeUndefined();
  });

  it("伪造报告、过期报告请求和无可用指标均被拒绝", async () => {
    const assessing = await completedRound(await generatedSession(), 1);
    const wrongHash = await transition(assessing, {
      type: "REPORT_READY",
      roundNo: 1,
      requestId: "report-request-1",
      report: { ...reportFor(assessing, 1), questionSetHash: "b".repeat(64) },
      occurredAt: TEST_DATE,
    });
    expect(wrongHash).toMatchObject({
      ok: false,
      errorCode: SESSION_TRANSITION_ERRORS.invalidReport,
    });

    const stale = await transition(assessing, {
      type: "REPORT_READY",
      roundNo: 1,
      requestId: "stale-report-request",
      report: reportFor(assessing, 1),
      occurredAt: TEST_DATE,
    });
    expect(stale).toMatchObject({
      ok: false,
      errorCode: SESSION_TRANSITION_ERRORS.pendingOperationMismatch,
    });

    const noMetrics = createMetrics({
      dimensionScores: { logic: null, evidence: null, innovation: null, risk: null },
      overallScore: null,
      evidenceCoverage: null,
      assessmentCompleteness: 0,
    });
    const insufficient = await transition(assessing, {
      type: "REPORT_READY",
      roundNo: 1,
      requestId: "report-request-1",
      report: reportFor(assessing, 1, noMetrics),
      occurredAt: TEST_DATE,
    });
    expect(insufficient).toMatchObject({
      ok: false,
      errorCode: SESSION_TRANSITION_ERRORS.invalidReport,
    });
  });
});

describe("同基线第二轮与新会话", () => {
  it("第二轮复用原题集且不清空第一轮", async () => {
    const round1 = await round1ReportReady();
    const result = unwrap(
      await transition(round1, { type: "START_ROUND_TWO", occurredAt: TEST_DATE }),
    );
    expect(result.state).toBe("round2_practice");
    expect(result.rounds).toHaveLength(2);
    expect(result.rounds[1]?.questionSetId).toBe(result.rounds[0]?.questionSetId);
    expect(round1.rounds).toHaveLength(1);
  });

  it("开始第二轮前发现基线被篡改时拒绝转换", async () => {
    const round1 = await round1ReportReady();
    if (!round1.baseline) throw new Error("测试会话缺少基线");
    const tampered = {
      ...round1,
      baseline: {
        ...round1.baseline,
        questionSet: {
          ...round1.baseline.questionSet,
          questions: round1.baseline.questionSet.questions.map((question, index) =>
            index === 0 ? { ...question, text: "被篡改的问题" } : question,
          ),
        },
      },
    };
    const result = await transition(tampered, {
      type: "START_ROUND_TWO",
      occurredAt: TEST_DATE,
    });
    expect(result).toMatchObject({
      ok: false,
      errorCode: SESSION_TRANSITION_ERRORS.baselineHashMismatch,
    });
    expect(result.session).toBe(tampered);
  });

  it("完整第二轮进入 comparison_ready", async () => {
    const session = await comparisonReady();
    expect(session.state).toBe("comparison_ready");
    expect(session.rounds[1]?.report?.roundNo).toBe(2);
    expect(session.pendingOperation).toBeUndefined();
  });

  it("部分第二轮只能以 PARTIAL 进入对比", async () => {
    const round2 = unwrap(
      await transition(await round1ReportReady(), {
        type: "START_ROUND_TWO",
        occurredAt: TEST_DATE,
      }),
    );
    const assessing = await completedRound(round2, 2);
    const partialMetrics = createMetrics({
      dimensionScores: { logic: null, evidence: 70, innovation: 80, risk: 90 },
      overallScore: null,
      assessmentCompleteness: 0.875,
    });
    const partial = await transition(assessing, {
      type: "PARTIAL",
      roundNo: 2,
      requestId: "report-request-2",
      report: reportFor(assessing, 2, partialMetrics),
      occurredAt: TEST_DATE,
    });
    expect(partial.ok).toBe(true);
    expect(partial.session.state).toBe("comparison_ready");

    const wrongEvent = await transition(assessing, {
      type: "REPORT_READY",
      roundNo: 2,
      requestId: "report-request-2",
      report: reportFor(assessing, 2, partialMetrics),
      occurredAt: TEST_DATE,
    });
    expect(wrongEvent).toMatchObject({
      ok: false,
      errorCode: SESSION_TRANSITION_ERRORS.comparisonInvalid,
    });
  });

  it("题集引用不一致时禁止正式对比", async () => {
    const round2 = unwrap(
      await transition(await round1ReportReady(), {
        type: "START_ROUND_TWO",
        occurredAt: TEST_DATE,
      }),
    );
    const assessing = await completedRound(round2, 2);
    const mismatched = {
      ...assessing,
      rounds: assessing.rounds.map((round) =>
        round.roundNo === 2 ? { ...round, questionSetId: "another-question-set" } : round,
      ),
    };
    const result = await transition(mismatched, {
      type: "REPORT_READY",
      roundNo: 2,
      requestId: "report-request-2",
      report: reportFor(assessing, 2),
      occurredAt: TEST_DATE,
    });
    expect(result).toMatchObject({
      ok: false,
      errorCode: SESSION_TRANSITION_ERRORS.comparisonInvalid,
    });
  });

  it("NEW_SESSION 返回独立草稿且保留旧会话", async () => {
    const completed = await comparisonReady();
    const draft = newDraft("session-2");
    const result = await transition(completed, {
      type: "NEW_SESSION",
      newSession: draft,
      occurredAt: TEST_DATE,
    });
    expect(result.ok).toBe(true);
    expect(result.session.id).toBe("session-2");
    expect(result.session.baseline).toBeNull();
    expect(completed.state).toBe("comparison_ready");
    expect(completed.baseline).not.toBeNull();

    const sameId = await transition(completed, {
      type: "NEW_SESSION",
      newSession: { ...draft, id: completed.id },
      occurredAt: TEST_DATE,
    });
    expect(sameId).toMatchObject({
      ok: false,
      errorCode: SESSION_TRANSITION_ERRORS.invalidNewSession,
    });
  });
});

describe("异常状态守卫", () => {
  it("不符合当前状态的事件全部保持原会话", async () => {
    const draft = newDraft();
    const generated = await generatedSession();
    const cases = [
      await transition(generated, {
        type: "SUBMIT",
        requestId: "unexpected-submit",
        occurredAt: TEST_DATE,
      }),
      await transition(draft, {
        type: "GENERATED",
        requestId: "generate-request-1",
        baseline: await validBaseline(),
        occurredAt: TEST_DATE,
      }),
      await transition(draft, {
        type: "COMPLETE_ROUND",
        roundNo: 1,
        requestId: "report-request-1",
        occurredAt: TEST_DATE,
      }),
      await transition(draft, { type: "START_ROUND_TWO", occurredAt: TEST_DATE }),
      await transition(draft, {
        type: "NEW_SESSION",
        newSession: newDraft("session-2"),
        occurredAt: TEST_DATE,
      }),
      await transition(generated, {
        type: "REPORT_READY",
        roundNo: 1,
        requestId: "report-request-1",
        report: createReport(1),
        occurredAt: TEST_DATE,
      }),
    ];
    for (const result of cases) {
      expect(result).toMatchObject({
        ok: false,
        errorCode: SESSION_TRANSITION_ERRORS.invalidTransition,
      });
    }
  });

  it("生成阶段拒绝覆盖基线和不匹配的提示词版本", async () => {
    const generating = await submittedDraft();
    const baseline = await validBaseline();
    const withBaseline = { ...generating, baseline };
    const overwrite = await transition(withBaseline, {
      type: "GENERATED",
      requestId: "generate-request-1",
      baseline,
      occurredAt: TEST_DATE,
    });
    expect(overwrite).toMatchObject({
      ok: false,
      errorCode: SESSION_TRANSITION_ERRORS.baselineExists,
    });

    const wrongPrompt = {
      ...baseline,
      questionSet: {
        ...baseline.questionSet,
        providerMeta: {
          ...baseline.questionSet.providerMeta,
          promptVersion: "defense-loop-prompt-v2.0",
        },
      },
    };
    const version = await transition(generating, {
      type: "GENERATED",
      requestId: "generate-request-1",
      baseline: wrongPrompt,
      occurredAt: TEST_DATE,
    });
    expect(version).toMatchObject({
      ok: false,
      errorCode: SESSION_TRANSITION_ERRORS.invalidBaseline,
    });

    const failed = {
      ...generating,
      state: "failed" as const,
      baseline,
    };
    const retry = await transition(failed, {
      type: "RETRY_GENERATION",
      requestId: "generate-request-2",
      occurredAt: TEST_DATE,
    });
    expect(retry).toMatchObject({
      ok: false,
      errorCode: SESSION_TRANSITION_ERRORS.baselineExists,
    });
  });

  it("报告结构、轮次和基线缺失均有明确失败结果", async () => {
    const assessing = await completedRound(await generatedSession(), 1);
    const baseEvent = {
      type: "REPORT_READY" as const,
      roundNo: 1 as const,
      requestId: "report-request-1",
      occurredAt: TEST_DATE,
    };
    const wrongRound = await transition(assessing, {
      ...baseEvent,
      report: reportFor(assessing, 2),
    });
    expect(wrongRound).toMatchObject({ ok: false, errorCode: SESSION_TRANSITION_ERRORS.invalidReport });

    const malformed = await transition(assessing, {
      ...baseEvent,
      report: { ...reportFor(assessing, 1), headline: "" },
    });
    expect(malformed.ok).toBe(false);

    const withoutRound = await transition({ ...assessing, rounds: [] }, {
      ...baseEvent,
      report: reportFor(assessing, 1),
    });
    expect(withoutRound.ok).toBe(false);

    const withoutBaseline = await transition({ ...assessing, baseline: null }, {
      ...baseEvent,
      report: reportFor(assessing, 1),
    });
    expect(withoutBaseline).toMatchObject({
      ok: false,
      errorCode: SESSION_TRANSITION_ERRORS.invalidBaseline,
    });

    const wrongPendingRound = await transition({
      ...assessing,
      pendingOperation: assessing.pendingOperation
        ? { ...assessing.pendingOperation, roundNo: 2 }
        : undefined,
    }, {
      ...baseEvent,
      report: reportFor(assessing, 1),
    });
    expect(wrongPendingRound).toMatchObject({
      ok: false,
      errorCode: SESSION_TRANSITION_ERRORS.pendingOperationMismatch,
    });
  });

  it("第二轮报告缺少第一轮时不会进入对比", async () => {
    const round2 = unwrap(
      await transition(await round1ReportReady(), {
        type: "START_ROUND_TWO",
        occurredAt: TEST_DATE,
      }),
    );
    const assessing = await completedRound(round2, 2);
    const withoutRound1 = {
      ...assessing,
      rounds: assessing.rounds.filter((round) => round.roundNo === 2),
    };
    const result = await transition(withoutRound1, {
      type: "REPORT_READY",
      roundNo: 2,
      requestId: "report-request-2",
      report: reportFor(assessing, 2),
      occurredAt: TEST_DATE,
    });
    expect(result).toMatchObject({
      ok: false,
      errorCode: SESSION_TRANSITION_ERRORS.roundNotFound,
    });
  });

  it("第二轮开始守卫拒绝缺基线、缺报告和重复轮次", async () => {
    const ready = await round1ReportReady();
    const withoutBaseline = await transition({ ...ready, baseline: null }, {
      type: "START_ROUND_TWO",
      occurredAt: TEST_DATE,
    });
    expect(withoutBaseline).toMatchObject({
      ok: false,
      errorCode: SESSION_TRANSITION_ERRORS.invalidBaseline,
    });

    const withoutReport = await transition({
      ...ready,
      rounds: ready.rounds.map((round) => ({ ...round, report: undefined })),
    }, { type: "START_ROUND_TWO", occurredAt: TEST_DATE });
    expect(withoutReport.ok).toBe(false);

    const round2 = unwrap(
      await transition(ready, { type: "START_ROUND_TWO", occurredAt: TEST_DATE }),
    );
    const duplicate = await transition({ ...round2, state: "round1_report_ready" }, {
      type: "START_ROUND_TWO",
      occurredAt: TEST_DATE,
    });
    expect(duplicate.ok).toBe(false);
  });

  it("新会话必须是不同 ID 的完整空草稿", async () => {
    const completed = await comparisonReady();
    const validDraft = newDraft("session-2");
    const invalidStates = [
      { ...validDraft, state: "generating" as const },
      { ...validDraft, baseline: completed.baseline },
      { ...validDraft, rounds: completed.rounds },
    ];
    for (const newSession of invalidStates) {
      const result = await transition(completed, {
        type: "NEW_SESSION",
        newSession,
        occurredAt: TEST_DATE,
      });
      expect(result).toMatchObject({
        ok: false,
        errorCode: SESSION_TRANSITION_ERRORS.invalidNewSession,
      });
    }
  });
});
