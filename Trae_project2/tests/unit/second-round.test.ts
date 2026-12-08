import { describe, expect, it } from "vitest";
import type {
  AssessmentRecord,
  RoundRecord,
  SessionRecord,
} from "../../shared/contracts/domain";
import { computeQuestionSetHash } from "../../shared/baseline/hash";
import { computeComparison } from "../../shared/scoring/compute-comparison";
import type { KeyValueStorage } from "../../src/db/session-repository";
import { loadSession } from "../../src/db/session-repository";
import {
  completeRoundAndGenerateReport,
  secondRoundErrorMessage,
  startSecondRound,
} from "../../src/services/practice";
import {
  TEST_DATE,
  TEST_HASH,
  createAnswer,
  createAssessment,
  createMetrics,
  createReport,
} from "./fixtures";
import { createPracticeSession } from "./practice-fixtures";

function createMemoryStorage(options: { failFromWrite?: number } = {}): KeyValueStorage {
  const data = new Map<string, string>();
  let writes = 0;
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
      if (options.failFromWrite !== undefined && writes >= options.failFromWrite) {
        throw new Error("quota exceeded");
      }
      writes += 1;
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
    meta: { requestId: "req-server", promptVersion: "defense-loop-prompt-v1.0" },
  });
}

function completeReportResponse() {
  return {
    headline: "第二轮证据更完整",
    strengths: ["补充了关键数据"],
    priorityActions: ["继续补充限制说明"],
    gaps: [],
    metrics: {
      dimensionScores: { logic: 100, evidence: 100, innovation: 100, risk: 100 },
      overallScore: 100,
      evidenceCoverage: 100,
      assessmentCompleteness: 1,
      highRiskGapCount: 0,
      questionCompletionRate: 1,
      effectiveDurationSeconds: 600,
    },
    warnings: [],
  };
}

async function round1ReadySession(): Promise<SessionRecord> {
  const base = createPracticeSession();
  const baseline = base.baseline;
  const round1 = base.rounds[0];
  if (!baseline || !round1) throw new Error("缺少测试基线");
  const hash = await computeQuestionSetHash(baseline, base.scoringVersion);
  return {
    ...base,
    baseline: { ...baseline, questionSetHash: hash },
    state: "round1_report_ready",
    rounds: [
      {
        ...round1,
        report: createReport(1, createMetrics(), { questionSetHash: hash }),
      },
    ],
  };
}

function withRound2(
  session: SessionRecord,
  options: { assessments?: AssessmentRecord[] } = {},
): SessionRecord {
  const baseline = session.baseline;
  if (!baseline) throw new Error("缺少基线");
  const questions = baseline.questionSet.questions;
  const round2: RoundRecord = {
    roundNo: 2,
    questionSetId: baseline.questionSet.id,
    answers: questions.map((question) => createAnswer(question)),
    assessments:
      options.assessments ??
      questions.map((question) => createAssessment(question, ["covered", "covered"])),
    effectiveDurationSeconds: 600,
    startedAt: TEST_DATE,
  };
  return { ...session, state: "round2_practice", rounds: [session.rounds[0] as RoundRecord, round2] };
}

describe("开始第二轮同基准练习", () => {
  it("复用原题集和基线，创建空白的第二轮", async () => {
    const session = await round1ReadySession();
    const storage = createMemoryStorage();
    const result = await startSecondRound(session, {
      storage,
      now: () => new Date(TEST_DATE),
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.session.state).toBe("round2_practice");
    expect(result.session.rounds).toHaveLength(2);
    expect(result.session.rounds[1]?.questionSetId).toBe(session.baseline?.questionSet.id);
    expect(result.session.rounds[1]?.answers).toEqual([]);
    expect(result.session.rounds[0]?.report).toBeDefined();

    const stored = loadSession(session.id, storage);
    expect(stored.ok && stored.value?.state).toBe("round2_practice");
  });

  it("题集哈希被篡改时拒绝开始第二轮", async () => {
    const base = createPracticeSession();
    const round1 = base.rounds[0];
    if (!round1) throw new Error("缺少第一轮");
    const tampered: SessionRecord = {
      ...base,
      state: "round1_report_ready",
      rounds: [{ ...round1, report: createReport(1) }],
    };

    const result = await startSecondRound(tampered, { storage: createMemoryStorage() });
    expect(result).toMatchObject({
      ok: false,
      code: "BASELINE_HASH_MISMATCH",
    });
    expect(result.ok ? "" : result.message).toContain("哈希");
    expect(result.session.state).toBe("round1_report_ready");
  });

  it("缺少第一轮报告时返回可解释错误", async () => {
    const session = createPracticeSession();
    const result = await startSecondRound(
      { ...session, state: "round1_report_ready" },
      { storage: createMemoryStorage() },
    );
    expect(result).toMatchObject({ ok: false, code: "INVALID_TRANSITION" });
    expect(secondRoundErrorMessage("INVALID_TRANSITION")).toContain("第一轮报告");
    expect(secondRoundErrorMessage("BASELINE_HASH_MISMATCH")).toContain("哈希");
    expect(secondRoundErrorMessage("OTHER")).toContain("无法开始第二轮");
  });

  it("本地保存失败时返回可见错误", async () => {
    const session = await round1ReadySession();
    const result = await startSecondRound(session, {
      storage: createMemoryStorage({ failFromWrite: 0 }),
      now: () => new Date(TEST_DATE),
    });
    expect(result).toMatchObject({ ok: false, code: "WRITE_FAILED", retryable: true });
  });
});

describe("第二轮报告与同基准对比", () => {
  it("两轮完整时进入 comparison_ready 并可计算完整对比", async () => {
    const ready = await round1ReadySession();
    const session = withRound2(ready);
    const storage = createMemoryStorage();

    const result = await completeRoundAndGenerateReport(session, 2, {
      storage,
      fetchImpl: async () => successEnvelope(completeReportResponse()),
      now: () => new Date(TEST_DATE),
      createId: () => "report-2",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.session.state).toBe("comparison_ready");
    const round1 = result.session.rounds[0];
    const round2 = result.session.rounds[1];
    if (!round1?.report || !round2?.report || !result.session.baseline) {
      throw new Error("缺少报告");
    }
    const comparison = computeComparison(round1, round2, result.session.baseline);
    expect(comparison).toMatchObject({ comparable: true, reliability: "full" });
    expect(comparison.deltas.overallScore).toBe(25);
  });

  it("第一轮数据不完整时第二轮以 PARTIAL 进入对比，不伪装为完整结果", async () => {
    const ready = await round1ReadySession();
    const partialRound1 = {
      ...ready,
      rounds: [
        {
          ...(ready.rounds[0] as RoundRecord),
          report: createReport(
            1,
            createMetrics({
              assessmentCompleteness: 0.5,
              overallScore: null,
              evidenceCoverage: 50,
            }),
            { questionSetHash: ready.baseline?.questionSetHash ?? TEST_HASH },
          ),
        },
      ],
    } as SessionRecord;
    const session = withRound2(partialRound1);
    const storage = createMemoryStorage();

    const result = await completeRoundAndGenerateReport(session, 2, {
      storage,
      fetchImpl: async () => successEnvelope(completeReportResponse()),
      now: () => new Date(TEST_DATE),
      createId: () => "report-2",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.session.state).toBe("comparison_ready");
    const round1 = result.session.rounds[0];
    const round2 = result.session.rounds[1];
    if (!round1?.report || !round2?.report || !result.session.baseline) {
      throw new Error("缺少报告");
    }
    const comparison = computeComparison(round1, round2, result.session.baseline);
    expect(comparison).toMatchObject({ comparable: true, reliability: "partial" });
    expect(comparison.reasonCodes).toContain("ROUND_1_INCOMPLETE");
  });

  it("第二轮报告请求失败时保留第二轮回答并可重试", async () => {
    const ready = await round1ReadySession();
    const session = withRound2(ready);
    const storage = createMemoryStorage();

    const failed = await completeRoundAndGenerateReport(session, 2, {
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
      createId: () => "report-2",
    });

    expect(failed.ok).toBe(false);
    if (failed.ok) return;
    expect(failed.session.state).toBe("failed");
    expect(failed.session.pendingOperation).toMatchObject({
      type: "generate-report",
      roundNo: 2,
    });
    expect(failed.session.rounds[1]?.answers).toHaveLength(8);
  });
});
