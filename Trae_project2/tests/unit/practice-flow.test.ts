import { describe, expect, it } from "vitest";
import type {
  AnswerRecord,
  AssessmentRecord,
  SessionRecord,
} from "../../shared/contracts/domain";
import type { KeyValueStorage } from "../../src/db/session-repository";
import {
  clearSessionDraftMirror,
  loadSession,
  loadSessionDraftMirror,
  saveSession,
} from "../../src/db/session-repository";
import {
  completeRoundAndGenerateReport,
  evaluateQuestion,
  retryGenerateReport,
  saveAnswer,
  saveAnswerDraft,
  skipQuestion,
} from "../../src/services/practice";
import { createAssessment } from "./fixtures";
import {
  ANSWER_TEXT,
  TEST_DATE,
  TEST_PROMPT_VERSION,
  createAnswerRecord,
  createPracticeSession,
} from "./practice-fixtures";

function createMemoryStorage(): KeyValueStorage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    key(index: number) {
      return Array.from(data.keys())[index] ?? null;
    },
    getItem(key: string) {
      return data.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      data.set(key, value);
    },
    removeItem(key: string) {
      data.delete(key);
    },
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function successEnvelope(data: unknown): Response {
  return jsonResponse({
    ok: true,
    data,
    meta: { requestId: "req-server", promptVersion: TEST_PROMPT_VERSION },
  });
}

function evaluationResponse(overrides: Record<string, unknown> = {}) {
  return {
    questionId: "question-1",
    evidence: [
      {
        evidenceId: "question-1-critical",
        status: "covered",
        answerQuote: "同一任务的对比测试",
        reason: "给出了对比",
      },
      {
        evidenceId: "question-1-normal",
        status: "missing",
        reason: "没有说明限制",
      },
    ],
    gaps: [
      {
        id: "gap-question-1-question-1-normal",
        questionId: "question-1",
        evidenceId: "question-1-normal",
        dimension: "logic",
        severity: "medium",
        missingEvidence: "缺少限制说明",
        impact: "结论边界不清",
        suggestion: "补充限制",
      },
    ],
    followUp: {
      needed: true,
      text: "你们如何说明限制？",
      targetEvidenceIds: ["question-1-normal"],
    },
    completeness: { expectedEvidenceCount: 2, assessedEvidenceCount: 2 },
    ...overrides,
  };
}

function reportResponse(overrides: Record<string, unknown> = {}) {
  return {
    headline: "证据仍需补强",
    strengths: ["能说明实现过程"],
    priorityActions: ["补充限制说明"],
    gaps: [],
    metrics: {
      dimensionScores: { logic: 100, evidence: 100, innovation: 100, risk: 100 },
      overallScore: 100,
      evidenceCoverage: 100,
      assessmentCompleteness: 1,
      highRiskGapCount: 0,
      questionCompletionRate: 1,
      effectiveDurationSeconds: 240,
    },
    warnings: [],
    ...overrides,
  };
}

function answerFor(questionId: string, overrides: Partial<AnswerRecord> = {}): AnswerRecord {
  return createAnswerRecord({
    id: `answer-${questionId}`,
    questionId,
    text: ANSWER_TEXT,
    ...overrides,
  });
}

function assessmentsFor(session: SessionRecord): AssessmentRecord[] {
  return (
    session.baseline?.questionSet.questions.map((question) =>
      createAssessment(question, ["covered", "covered"]),
    ) ?? []
  );
}

function withAllAnswers(session: SessionRecord): SessionRecord {
  const questions = session.baseline?.questionSet.questions ?? [];
  const rounds = session.rounds.map((round) =>
    round.roundNo === 1
      ? {
          ...round,
          answers: questions.map((question) => answerFor(question.id)),
          assessments: assessmentsFor(session),
        }
      : round,
  );
  return { ...session, rounds };
}

describe("答题保存与跳过", () => {
  it("保存主回答并可从本地恢复", () => {
    const storage = createMemoryStorage();
    const session = createPracticeSession();
    const question = session.baseline?.questionSet.questions[0];
    if (!question) throw new Error("缺少题目");

    const result = saveAnswer(
      session,
      1,
      {
        questionId: question.id,
        kind: "main",
        text: ANSWER_TEXT,
        skipped: false,
        durationSeconds: 45,
      },
      { storage, now: () => new Date(TEST_DATE), createId: () => "fixed" },
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const answer = result.value.rounds[0]?.answers[0];
    expect(answer).toMatchObject({
      questionId: question.id,
      text: ANSWER_TEXT,
      skipped: false,
      durationSeconds: 45,
    });

    const stored = loadSession(session.id, storage);
    expect(stored.ok && stored.value?.rounds[0]?.answers).toHaveLength(1);
  });

  it("保存未提交草稿并可清除", () => {
    const storage = createMemoryStorage();
    const session = createPracticeSession();
    const question = session.baseline?.questionSet.questions[0];
    if (!question) throw new Error("缺少题目");

    const saved = saveAnswerDraft(session, 1, question.id, "尚未提交的草稿", {
      storage,
      now: () => new Date(TEST_DATE),
    });
    expect(saved.ok).toBe(true);
    const mirror = loadSessionDraftMirror(session.id, storage);
    expect(mirror.ok && mirror.value?.text).toBe("尚未提交的草稿");

    clearSessionDraftMirror(session.id, storage);
    const cleared = loadSessionDraftMirror(session.id, storage);
    expect(cleared.ok && cleared.value).toBeNull();
  });

  it("跳过题目时记录缺失评估且不发起模型请求", () => {
    const storage = createMemoryStorage();
    const session = createPracticeSession();
    const question = session.baseline?.questionSet.questions[0];
    if (!question) throw new Error("缺少题目");

    const result = skipQuestion(session, 1, question, {
      storage,
      now: () => new Date(TEST_DATE),
      createId: () => "skip",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const round = result.value.rounds[0];
    expect(round?.answers[0]).toMatchObject({ skipped: true, text: "" });
    expect(round?.assessments[0]?.evidence.every((item) => item.status === "missing")).toBe(
      true,
    );
    expect(round?.assessments[0]?.gaps.length).toBeGreaterThan(0);
  });
});

describe("单题评估流程", () => {
  it("评估成功后保存评估与追问", async () => {
    const storage = createMemoryStorage();
    const session = createPracticeSession();
    const question = session.baseline?.questionSet.questions[0];
    if (!question) throw new Error("缺少题目");
    const answered = saveAnswer(
      session,
      1,
      {
        questionId: question.id,
        kind: "main",
        text: ANSWER_TEXT,
        skipped: false,
        durationSeconds: 30,
      },
      { storage, now: () => new Date(TEST_DATE), createId: () => "fixed" },
    );
    if (!answered.ok) throw new Error("保存回答失败");
    const answer = answered.value.rounds[0]?.answers[0];
    if (!answer) throw new Error("缺少回答");

    let captured: Record<string, unknown> = {};
    const result = await evaluateQuestion(
      {
        session: answered.value,
        roundNo: 1,
        question,
        answer,
        mode: "main",
      },
      {
        storage,
        fetchImpl: async (_input, init) => {
          captured = JSON.parse(String(init.body)) as Record<string, unknown>;
          return successEnvelope(evaluationResponse());
        },
        now: () => new Date(TEST_DATE),
        createId: () => "follow",
      },
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const assessment = result.assessment;
    expect(assessment.evidence).toHaveLength(2);
    expect(assessment.followUp).toMatchObject({
      id: "followup-follow",
      text: "你们如何说明限制？",
    });
    expect(captured).toMatchObject({
      mode: "main",
      followUpCountThisRound: 0,
    });
    const stored = loadSession(session.id, storage);
    expect(stored.ok && stored.value?.rounds[0]?.assessments[0]?.status).toBe("complete");
  });

  it("评估失败时保留回答并记录失败评估，可重试", async () => {
    const storage = createMemoryStorage();
    const session = createPracticeSession();
    const question = session.baseline?.questionSet.questions[0];
    if (!question) throw new Error("缺少题目");
    const answered = saveAnswer(
      session,
      1,
      {
        questionId: question.id,
        kind: "main",
        text: ANSWER_TEXT,
        skipped: false,
        durationSeconds: 30,
      },
      { storage, now: () => new Date(TEST_DATE), createId: () => "fixed" },
    );
    if (!answered.ok) throw new Error("保存回答失败");
    const answer = answered.value.rounds[0]?.answers[0];
    if (!answer) throw new Error("缺少回答");

    const result = await evaluateQuestion(
      { session: answered.value, roundNo: 1, question, answer, mode: "main" },
      {
        storage,
        fetchImpl: async () =>
          jsonResponse(
            {
              ok: false,
              error: { code: "MODEL_TIMEOUT", message: "超时", retryable: true },
              meta: { requestId: "req-504" },
            },
            504,
          ),
        now: () => new Date(TEST_DATE),
      },
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.retryable).toBe(true);
    expect(result.message).toContain("回答已保存");
    const stored = loadSession(session.id, storage);
    expect(stored.ok && stored.value?.rounds[0]?.answers).toHaveLength(1);
    expect(stored.ok && stored.value?.rounds[0]?.assessments[0]?.status).toBe("failed");
  });

  it("追问评估合并证据、保留追问记录且不再生成新追问", async () => {
    const storage = createMemoryStorage();
    const session = createPracticeSession();
    const question = session.baseline?.questionSet.questions[0];
    if (!question) throw new Error("缺少题目");
    const answered = saveAnswer(
      session,
      1,
      {
        questionId: question.id,
        kind: "main",
        text: ANSWER_TEXT,
        skipped: false,
        durationSeconds: 30,
      },
      { storage, now: () => new Date(TEST_DATE), createId: () => "fixed" },
    );
    if (!answered.ok) throw new Error("保存回答失败");
    const answer = answered.value.rounds[0]?.answers[0];
    if (!answer) throw new Error("缺少回答");

    const metadata = { storage, now: () => new Date(TEST_DATE) };
    const first = await evaluateQuestion(
      { session: answered.value, roundNo: 1, question, answer, mode: "main" },
      {
        ...metadata,
        fetchImpl: async () =>
          successEnvelope(
            evaluationResponse({
              evidence: [
                { evidenceId: "question-1-critical", status: "missing", reason: "缺失" },
                { evidenceId: "question-1-normal", status: "covered", reason: "已覆盖" },
              ],
              gaps: [
                {
                  id: "gap-critical",
                  questionId: "question-1",
                  evidenceId: "question-1-critical",
                  dimension: "logic",
                  severity: "high",
                  missingEvidence: "缺少关键数据",
                  impact: "论证不成立",
                  suggestion: "补充数据",
                },
              ],
              followUp: {
                needed: true,
                text: "关键数据是什么？",
                targetEvidenceIds: ["question-1-critical"],
              },
            }),
          ),
        createId: () => "follow-1",
      },
    );
    if (!first.ok) throw new Error("首次评估失败");
    const followUp = first.assessment.followUp;
    if (!followUp) throw new Error("缺少追问");

    const followUpAnswer = saveAnswer(
      first.session,
      1,
      {
        questionId: question.id,
        kind: "followup",
        followUpId: followUp.id,
        text: "我们有两次对比记录。",
        skipped: false,
        durationSeconds: 20,
      },
      { ...metadata, createId: () => "followup-answer" },
    );
    if (!followUpAnswer.ok) throw new Error("保存补充回答失败");
    const savedFollowUpAnswer = followUpAnswer.value.rounds[0]?.answers.find(
      (item) => item.kind === "followup",
    );
    if (!savedFollowUpAnswer) throw new Error("缺少补充回答");

    const second = await evaluateQuestion(
      {
        session: followUpAnswer.value,
        roundNo: 1,
        question,
        answer: savedFollowUpAnswer,
        mode: "followup",
        existingFollowUp: followUp,
      },
      {
        ...metadata,
        fetchImpl: async () =>
          successEnvelope(
            evaluationResponse({
              evidence: [
                { evidenceId: "question-1-critical", status: "covered", reason: "已补充" },
                { evidenceId: "question-1-normal", status: "covered", reason: "已覆盖" },
              ],
              gaps: [],
              followUp: { needed: false },
            }),
          ),
        createId: () => "follow-2",
      },
    );

    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.assessment.evidence.map((item) => item.status)).toEqual([
      "covered",
      "covered",
    ]);
    expect(second.assessment.gaps).toEqual([]);
    expect(second.assessment.followUp).toEqual(followUp);
    expect(second.assessment.followUpAnswer?.text).toBe("我们有两次对比记录。");
  });
});

describe("完成本轮与真实报告", () => {
  it("全部题目作答后生成报告并进入第一轮报告完成状态", async () => {
    const storage = createMemoryStorage();
    const session = withAllAnswers(createPracticeSession());
    saveSession(session, storage);

    let captured: Record<string, unknown> = {};
    const result = await completeRoundAndGenerateReport(session, 1, {
      storage,
      fetchImpl: async (_input, init) => {
        captured = JSON.parse(String(init.body)) as Record<string, unknown>;
        return successEnvelope(reportResponse());
      },
      now: () => new Date(TEST_DATE),
      createId: () => "report-request",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.session.state).toBe("round1_report_ready");
    const report = result.session.rounds[0]?.report;
    expect(report).toMatchObject({
      headline: "证据仍需补强",
      questionSetHash: session.baseline?.questionSetHash,
      scoringVersion: session.scoringVersion,
      promptVersion: session.promptVersion,
    });
    expect(captured).toMatchObject({ roundNo: 1 });
    expect((captured["answers"] as unknown[]).length).toBe(8);
    expect((captured["assessments"] as unknown[]).length).toBe(8);

    const stored = loadSession(session.id, storage);
    expect(stored.ok && stored.value?.state).toBe("round1_report_ready");
  });

  it("题目未完成时拒绝生成报告且不发起请求", async () => {
    let calls = 0;
    const result = await completeRoundAndGenerateReport(createPracticeSession(), 1, {
      storage: createMemoryStorage(),
      fetchImpl: async () => {
        calls += 1;
        return successEnvelope(reportResponse());
      },
      now: () => new Date(TEST_DATE),
      createId: () => "report-request",
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.stage).toBe("transition");
    expect(calls).toBe(0);
  });

  it("报告请求失败时保留回答并标记失败，重试后恢复报告", async () => {
    const storage = createMemoryStorage();
    const session = withAllAnswers(createPracticeSession());
    saveSession(session, storage);

    const failed = await completeRoundAndGenerateReport(session, 1, {
      storage,
      fetchImpl: async () =>
        jsonResponse(
          {
            ok: false,
            error: { code: "MODEL_TIMEOUT", message: "超时", retryable: true },
            meta: { requestId: "req-504" },
          },
          504,
        ),
      now: () => new Date(TEST_DATE),
      createId: () => "report-request",
    });

    expect(failed.ok).toBe(false);
    if (failed.ok) return;
    expect(failed.session.state).toBe("failed");
    expect(failed.session.pendingOperation).toMatchObject({
      type: "generate-report",
      roundNo: 1,
    });
    expect(failed.session.rounds[0]?.answers).toHaveLength(8);

    const retried = await retryGenerateReport(failed.session, {
      storage,
      fetchImpl: async () => successEnvelope(reportResponse()),
      now: () => new Date(TEST_DATE),
      createId: () => "report-retry",
    });

    expect(retried.ok).toBe(true);
    if (!retried.ok) return;
    expect(retried.session.state).toBe("round1_report_ready");
    expect(retried.session.pendingOperation).toBeUndefined();
  });

  it("报告内容与基线不一致时不保存假报告", async () => {
    const storage = createMemoryStorage();
    const session = withAllAnswers(createPracticeSession());
    saveSession(session, storage);

    const result = await completeRoundAndGenerateReport(session, 1, {
      storage,
      fetchImpl: async () =>
        successEnvelope(
          reportResponse({
            metrics: {
              dimensionScores: { logic: null, evidence: null, innovation: null, risk: null },
              overallScore: null,
              evidenceCoverage: null,
              assessmentCompleteness: 0,
              highRiskGapCount: 0,
              questionCompletionRate: 1,
              effectiveDurationSeconds: 0,
            },
          }),
        ),
      now: () => new Date(TEST_DATE),
      createId: () => "report-request",
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.stage).toBe("report");
    expect(result.session.rounds[0]?.report).toBeUndefined();
  });
});
