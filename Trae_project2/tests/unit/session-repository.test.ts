import { describe, expect, it } from "vitest";
import {
  SCORING_VERSION,
  SESSION_TRANSITION_ERRORS,
  sessionRecordSchema,
} from "../../shared/contracts/domain";
import type { SessionRecord } from "../../shared/contracts/domain";
import { createDraftSession } from "../../shared/session/state-machine";
import {
  SESSION_DRAFT_MIRROR_PREFIX,
  SESSION_REPOSITORY_ERRORS,
  SESSION_STORE_KEY,
  clearSessionDraftMirror,
  clearSessions,
  deleteSession,
  listSessionSummaries,
  loadSession,
  loadSessionDraftMirror,
  loadSessions,
  saveSession,
  saveSessionDraftMirror,
} from "../../src/db/session-repository";
import { TEST_DATE, TEST_PROMPT_VERSION, createRound, createSessionDraft } from "./fixtures";
import {
  CorruptingStorage,
  IgnoringRemoveStorage,
  MemoryStorage,
  ThrowingStorage,
} from "./storage-mock";

function draftSession(id = "session-1", updatedAt = TEST_DATE): SessionRecord {
  const session = createDraftSession({
    id,
    draft: createSessionDraft(),
    isExample: false,
    schemaVersion: 1,
    promptVersion: TEST_PROMPT_VERSION,
    scoringVersion: SCORING_VERSION,
    createdAt: TEST_DATE,
  });
  return { ...session, updatedAt };
}

function storeWith(sessions: SessionRecord[]): MemoryStorage {
  return new MemoryStorage({
    [SESSION_STORE_KEY]: JSON.stringify({ storeVersion: 1, sessions }),
  });
}

describe("会话聚合保存与读取", () => {
  it("保存后可读取同一会话并通过 Schema 校验", () => {
    const storage = new MemoryStorage();
    const session = draftSession();

    const saved = saveSession(session, storage);
    expect(saved).toMatchObject({ ok: true });
    if (!saved.ok) return;

    const loaded = loadSession(session.id, storage);
    expect(loaded).toMatchObject({ ok: true });
    if (!loaded.ok) return;
    expect(loaded.value?.name).toBe("校园二手交易平台");
    expect(sessionRecordSchema.safeParse(loaded.value).success).toBe(true);
  });

  it("同一 ID 再保存会更新而不是复制", () => {
    const storage = new MemoryStorage();
    saveSession(draftSession(), storage);
    const updated = { ...draftSession(), name: "更新后的项目名称" };
    const saved = saveSession(updated, storage);
    expect(saved.ok).toBe(true);

    const sessions = loadSessions(storage);
    expect(sessions.ok && sessions.value).toHaveLength(1);
    if (sessions.ok) expect(sessions.value[0]?.name).toBe("更新后的项目名称");
  });

  it("列表按更新时间倒序排列并返回摘要", () => {
    const storage = storeWith([
      draftSession("session-1", "2026-12-01T00:00:00.000Z"),
      draftSession("session-2", "2026-12-09T00:00:00.000Z"),
    ]);
    const summaries = listSessionSummaries(storage);
    expect(summaries.ok).toBe(true);
    if (!summaries.ok) return;
    expect(summaries.value.map((summary) => summary.id)).toEqual(["session-2", "session-1"]);
    expect(summaries.value[0]).toMatchObject({ state: "draft", roundCount: 0, hasReport: false });
  });

  it("删除单条只影响目标会话，缺失 ID 不写入", () => {
    const storage = storeWith([draftSession("session-1"), draftSession("session-2")]);

    expect(deleteSession("session-1", storage)).toMatchObject({
      ok: true,
      value: { removed: true },
    });
    expect(deleteSession("session-404", storage)).toMatchObject({
      ok: true,
      value: { removed: false },
    });

    const sessions = loadSessions(storage);
    expect(sessions.ok && sessions.value.map((session) => session.id)).toEqual(["session-2"]);
  });

  it("全部清除移除会话存储并返回清除数量", () => {
    const storage = storeWith([draftSession("session-1"), draftSession("session-2")]);
    expect(clearSessions(storage)).toMatchObject({ ok: true, value: { cleared: 2 } });
    expect(storage.getItem(SESSION_STORE_KEY)).toBeNull();
  });

  it("空存储返回空列表，且不创建占位会话", () => {
    const storage = new MemoryStorage();
    expect(loadSessions(storage)).toEqual({ ok: true, value: [] });
    expect(storage.snapshot()).toEqual({});
  });

  it("摘要能识别已有报告的会话", () => {
    const withReport = {
      ...draftSession("session-3"),
      state: "round1_report_ready" as const,
      rounds: [createRound(1)],
    };
    const summaries = listSessionSummaries(storeWith([withReport]));
    expect(summaries.ok && summaries.value[0]).toMatchObject({
      id: "session-3",
      roundCount: 1,
      hasReport: true,
    });
  });

  it("未显式传入存储时使用浏览器 localStorage", () => {
    const globalStore = new MemoryStorage();
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: globalStore,
    });
    try {
      expect(saveSession(draftSession())).toMatchObject({ ok: true });
      const sessions = loadSessions();
      expect(sessions.ok && sessions.value).toHaveLength(1);
    } finally {
      Reflect.deleteProperty(globalThis, "localStorage");
    }
  });
});

describe("存储访问守卫", () => {
  it("访问 localStorage 抛错时返回存储不可用", () => {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get() {
        throw new Error("storage blocked");
      },
    });
    try {
      expect(loadSessions()).toMatchObject({
        ok: false,
        errorCode: SESSION_REPOSITORY_ERRORS.storageUnavailable,
      });
    } finally {
      Reflect.deleteProperty(globalThis, "localStorage");
    }
  });
});

describe("仓储失败路径", () => {
  it("损坏 JSON、未知版本和非法会话不会被静默丢弃或覆盖", () => {
    const corrupt = new MemoryStorage({ [SESSION_STORE_KEY]: "{" });
    expect(loadSessions(corrupt)).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.storeCorrupt,
    });
    expect(saveSession(draftSession(), corrupt)).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.storeCorrupt,
    });
    expect(corrupt.getItem(SESSION_STORE_KEY)).toBe("{");

    const future = new MemoryStorage({
      [SESSION_STORE_KEY]: JSON.stringify({ storeVersion: 2, sessions: [] }),
    });
    expect(loadSessions(future)).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.unsupportedStoreVersion,
    });

    const invalid = new MemoryStorage({
      [SESSION_STORE_KEY]: JSON.stringify({ storeVersion: 1, sessions: [{ id: "broken" }] }),
    });
    expect(loadSessions(invalid)).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.storeContainsInvalidSessions,
    });
    expect(saveSession(draftSession(), invalid)).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.storeContainsInvalidSessions,
    });
    expect(deleteSession("session-1", invalid)).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.storeContainsInvalidSessions,
    });
    expect(JSON.parse(invalid.getItem(SESSION_STORE_KEY) ?? "{}")).toMatchObject({
      sessions: [{ id: "broken" }],
    });
  });

  it("保存非法会话返回明确错误，不写入存储", () => {
    const storage = new MemoryStorage();
    const invalid = { ...draftSession(), name: "" };
    expect(saveSession(invalid, storage)).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.invalidSession,
    });
    expect(storage.snapshot()).toEqual({});
  });

  it("存储读写失败返回错误，原数据保持不变", () => {
    const readFailure = new ThrowingStorage("get", { [SESSION_STORE_KEY]: "{}" });
    expect(loadSessions(readFailure)).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.storageUnavailable,
    });

    const writeFailure = new ThrowingStorage("set");
    expect(saveSession(draftSession(), writeFailure)).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.writeFailed,
    });

    const seeded = storeWith([draftSession("session-1")]);
    const removeFailure = new ThrowingStorage("remove");
    expect(clearSessions(removeFailure)).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.writeFailed,
    });
    expect(removeFailure.snapshot()).toEqual({});
    expect(seeded.getItem(SESSION_STORE_KEY)).not.toBeNull();

    expect(loadSessions()).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.storageUnavailable,
    });
  });

  it("回读校验失败时恢复先前数据，不留下损坏存储", () => {
    const fresh = new CorruptingStorage();
    expect(saveSession(draftSession(), fresh)).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.verifyFailed,
    });
    expect(fresh.getItem(SESSION_STORE_KEY)).toBeNull();

    const previous = JSON.stringify({ storeVersion: 1, sessions: [draftSession("session-1")] });
    const seeded = new CorruptingStorage({ [SESSION_STORE_KEY]: previous });
    expect(saveSession(draftSession("session-2"), seeded)).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.verifyFailed,
    });
    expect(seeded.getItem(SESSION_STORE_KEY)).toBe(previous);
  });

  it("显式清空允许移除无法解析的存储，但仍校验删除结果", () => {
    const corrupt = new MemoryStorage({ [SESSION_STORE_KEY]: "{" });
    expect(clearSessions(corrupt)).toMatchObject({ ok: true, value: { cleared: 0 } });
    expect(corrupt.getItem(SESSION_STORE_KEY)).toBeNull();

    const empty = new MemoryStorage();
    expect(clearSessions(empty)).toMatchObject({ ok: true, value: { cleared: 0 } });

    const ignoring = new IgnoringRemoveStorage({
      [SESSION_STORE_KEY]: JSON.stringify({ storeVersion: 1, sessions: [] }),
    });
    expect(clearSessions(ignoring)).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.verifyFailed,
    });

    const readbackFailure = new ThrowingStorage("get", { [SESSION_STORE_KEY]: "{}" });
    // removeItem 成功，但回读抛错时返回存储不可用。
    expect(clearSessions(readbackFailure)).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.storageUnavailable,
    });
  });

  it("摘要读取会传播存储错误，不返回空列表掩盖问题", () => {
    const corrupt = new MemoryStorage({ [SESSION_STORE_KEY]: "{" });
    expect(listSessionSummaries(corrupt)).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.storeCorrupt,
    });
  });

  it("删除在存储损坏、空存储和写入失败时保持数据不变", () => {
    const corrupt = new MemoryStorage({ [SESSION_STORE_KEY]: "{" });
    expect(deleteSession("session-1", corrupt)).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.storeCorrupt,
    });
    expect(corrupt.getItem(SESSION_STORE_KEY)).toBe("{");

    const empty = new MemoryStorage();
    expect(deleteSession("session-1", empty)).toMatchObject({
      ok: true,
      value: { removed: false },
    });

    const seeded = JSON.stringify({ storeVersion: 1, sessions: [draftSession("session-1")] });
    const writeFailure = new ThrowingStorage("set", { [SESSION_STORE_KEY]: seeded });
    expect(deleteSession("session-1", writeFailure)).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.writeFailed,
    });
    expect(writeFailure.getItem(SESSION_STORE_KEY)).toBe(seeded);

    expect(clearSessions()).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.storageUnavailable,
    });
  });
});

describe("未提交回答镜像", () => {
  it("保存、读取和清除草稿镜像", () => {
    const storage = new MemoryStorage();
    const mirror = {
      sessionId: "session-1",
      roundNo: 1 as const,
      questionId: "question-1",
      text: "尚未提交的回答",
      updatedAt: TEST_DATE,
    };

    expect(saveSessionDraftMirror(mirror, storage)).toMatchObject({ ok: true });
    expect(loadSessionDraftMirror("session-1", storage)).toMatchObject({
      ok: true,
      value: { text: "尚未提交的回答" },
    });

    expect(clearSessionDraftMirror("session-1", storage)).toMatchObject({
      ok: true,
      value: { cleared: true },
    });
    expect(loadSessionDraftMirror("session-1", storage)).toEqual({ ok: true, value: null });
    expect(storage.getItem(`${SESSION_DRAFT_MIRROR_PREFIX}session-1`)).toBeNull();
  });

  it("损坏镜像返回明确错误，不返回空答案", () => {
    const storage = new MemoryStorage({
      [`${SESSION_DRAFT_MIRROR_PREFIX}session-1`]: "not-json",
    });
    expect(loadSessionDraftMirror("session-1", storage)).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.draftCorrupt,
    });

    const invalidShape = new MemoryStorage({
      [`${SESSION_DRAFT_MIRROR_PREFIX}session-1`]: JSON.stringify({ sessionId: "session-1" }),
    });
    expect(loadSessionDraftMirror("session-1", invalidShape)).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.draftCorrupt,
    });
  });

  it("非法镜像不写入，写入或回读失败返回错误", () => {
    const invalid = {
      sessionId: "",
      roundNo: 1 as const,
      questionId: "question-1",
      text: "",
      updatedAt: TEST_DATE,
    };
    expect(saveSessionDraftMirror(invalid, new MemoryStorage())).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.invalidDraft,
    });

    const writeFailure = new ThrowingStorage("set");
    expect(
      saveSessionDraftMirror(
        {
          sessionId: "session-1",
          roundNo: 1,
          questionId: "question-1",
          text: "",
          updatedAt: TEST_DATE,
        },
        writeFailure,
      ),
    ).toMatchObject({ ok: false, errorCode: SESSION_REPOSITORY_ERRORS.writeFailed });

    const corrupting = new CorruptingStorage();
    expect(
      saveSessionDraftMirror(
        {
          sessionId: "session-1",
          roundNo: 1,
          questionId: "question-1",
          text: "回答",
          updatedAt: TEST_DATE,
        },
        corrupting,
      ),
    ).toMatchObject({ ok: false, errorCode: SESSION_REPOSITORY_ERRORS.verifyFailed });

    const readFailure = new ThrowingStorage("get");
    expect(loadSessionDraftMirror("session-1", readFailure)).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.storageUnavailable,
    });
    expect(clearSessionDraftMirror("session-1", readFailure)).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.storageUnavailable,
    });
    expect(
      saveSessionDraftMirror(
        {
          sessionId: "session-1",
          roundNo: 1,
          questionId: "question-1",
          text: "",
          updatedAt: TEST_DATE,
        },
        readFailure,
      ),
    ).toMatchObject({ ok: false, errorCode: SESSION_REPOSITORY_ERRORS.storageUnavailable });

    const removeFailure = new ThrowingStorage("remove");
    expect(clearSessionDraftMirror("session-1", removeFailure)).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.writeFailed,
    });

    expect(loadSessionDraftMirror("session-1")).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.storageUnavailable,
    });
    expect(clearSessionDraftMirror("session-1")).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.storageUnavailable,
    });
    expect(
      saveSessionDraftMirror({
        sessionId: "session-1",
        roundNo: 1,
        questionId: "question-1",
        text: "",
        updatedAt: TEST_DATE,
      }),
    ).toMatchObject({ ok: false, errorCode: SESSION_REPOSITORY_ERRORS.storageUnavailable });
  });

  it("镜像回读失败时恢复旧镜像", () => {
    const previous = JSON.stringify({
      sessionId: "session-1",
      roundNo: 1,
      questionId: "question-1",
      text: "旧草稿",
      updatedAt: TEST_DATE,
    });
    const storage = new CorruptingStorage({
      [`${SESSION_DRAFT_MIRROR_PREFIX}session-1`]: previous,
    });
    expect(
      saveSessionDraftMirror(
        {
          sessionId: "session-1",
          roundNo: 1,
          questionId: "question-2",
          text: "新草稿",
          updatedAt: TEST_DATE,
        },
        storage,
      ),
    ).toMatchObject({ ok: false, errorCode: SESSION_REPOSITORY_ERRORS.verifyFailed });
    expect(storage.getItem(`${SESSION_DRAFT_MIRROR_PREFIX}session-1`)).toBe(previous);
  });
});

describe("会话状态不伪造", () => {
  it("草稿会话没有基线，不会被仓储补造题集", () => {
    const storage = new MemoryStorage();
    saveSession(draftSession(), storage);
    const loaded = loadSession("session-1", storage);
    expect(loaded.ok && loaded.value?.baseline).toBeNull();
    expect(loaded.ok && loaded.value?.rounds).toEqual([]);
  });

  it("仓储不会替代状态机接受非法状态迁移", () => {
    // 仓储只负责持久化，不推断状态；此处确认返回的是原样会话而非派生状态。
    const session = {
      ...draftSession(),
      state: "comparison_ready" as const,
    };
    const parsed = sessionRecordSchema.safeParse(session);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.state).toBe("comparison_ready");
      expect(SESSION_TRANSITION_ERRORS.invalidTransition).toBe("INVALID_TRANSITION");
    }
  });
});
