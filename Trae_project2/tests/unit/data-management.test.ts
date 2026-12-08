import { describe, expect, it } from "vitest";
import { SCORING_VERSION } from "../../shared/contracts/domain";
import type { SessionRecord } from "../../shared/contracts/domain";
import { createDraftSession } from "../../shared/session/state-machine";
import {
  SESSION_DRAFT_MIRROR_PREFIX,
  SESSION_REPOSITORY_ERRORS,
  SESSION_STORE_KEY,
} from "../../src/db/session-repository";
import { FEEDBACK_KEY, SELF_REPORT_KEY } from "../../src/lib/storage";
import {
  DATA_MANAGEMENT_ERRORS,
  buildDataExport,
  clearAllData,
  dataManagementErrorMessage,
  deleteLocalRecord,
  deleteSessionData,
  listLocalRecords,
  listSummaries,
  readFeedbackList,
  readSelfReportList,
} from "../../src/services/data-management";
import { TEST_DATE, TEST_PROMPT_VERSION, createSessionDraft } from "./fixtures";
import {
  IgnoringRemoveStorage,
  MemoryStorage,
  SelectiveThrowingStorage,
  ThrowingStorage,
} from "./storage-mock";

const FEEDBACK_ENTRY = {
  relevance: "4",
  weakPointsFound: "2",
  willing: "愿意",
  mostHelpful: "证据追问",
  changesCount: "1—2",
  changesTime: "10—30 分钟",
  note: "追问很有帮助",
  time: "2026/12/8 10:00:00",
};

const SELF_REPORT_ENTRY = {
  text: "补充了一组对比实验",
  time: "2026/12/8 11:00:00",
};

function draftSession(id = "session-1", updatedAt = TEST_DATE, isExample = false): SessionRecord {
  const session = createDraftSession({
    id,
    draft: createSessionDraft(),
    isExample,
    schemaVersion: 1,
    promptVersion: TEST_PROMPT_VERSION,
    scoringVersion: SCORING_VERSION,
    createdAt: TEST_DATE,
  });
  return { ...session, updatedAt };
}

function storeWith(
  sessions: SessionRecord[],
  extra: Record<string, string> = {},
): MemoryStorage {
  return new MemoryStorage({
    [SESSION_STORE_KEY]: JSON.stringify({ storeVersion: 1, sessions }),
    ...extra,
  });
}

function mirrorKey(sessionId: string): string {
  return `${SESSION_DRAFT_MIRROR_PREFIX}${sessionId}`;
}

class KeyThrowingStorage extends MemoryStorage {
  private keyCalls = 0;
  private readonly failAfter: number;

  constructor(failAfter: number, initial: Record<string, string> = {}) {
    super(initial);
    this.failAfter = failAfter;
  }

  override key(index: number): string | null {
    this.keyCalls += 1;
    if (this.keyCalls > this.failAfter) throw new Error("storage key failed");
    return super.key(index);
  }
}

class NullKeyStorage extends MemoryStorage {
  override key(_index: number): string | null {
    return null;
  }
}

class NullValueStorage extends MemoryStorage {
  override getItem(_key: string): string | null {
    return null;
  }
}

class UnremovedKeyThrowingStorage extends MemoryStorage {
  private keyCalls = 0;

  override removeItem(): void {
    // 模拟删除未生效，让回读阶段仍能枚举到该键。
  }

  override key(index: number): string | null {
    this.keyCalls += 1;
    if (this.keyCalls > 1) throw new Error("storage key failed after removal");
    return super.key(index);
  }
}

describe("反馈与自报修改读取校验", () => {
  it("空存储返回空数组，不创建占位记录", () => {
    const storage = new MemoryStorage();
    expect(readFeedbackList(storage)).toEqual({ ok: true, value: [] });
    expect(readSelfReportList(storage)).toEqual({ ok: true, value: [] });
    expect(storage.snapshot()).toEqual({});
  });

  it("合法记录通过 Zod 校验后返回", () => {
    const storage = new MemoryStorage({
      [FEEDBACK_KEY]: JSON.stringify([FEEDBACK_ENTRY]),
      [SELF_REPORT_KEY]: JSON.stringify([SELF_REPORT_ENTRY]),
    });
    expect(readFeedbackList(storage)).toEqual({ ok: true, value: [FEEDBACK_ENTRY] });
    expect(readSelfReportList(storage)).toEqual({ ok: true, value: [SELF_REPORT_ENTRY] });
  });

  it("损坏 JSON 或非法结构返回 CORRUPT_LIST，且不覆盖原值", () => {
    const corrupt = new MemoryStorage({ [FEEDBACK_KEY]: "{" });
    expect(readFeedbackList(corrupt)).toMatchObject({
      ok: false,
      errorCode: DATA_MANAGEMENT_ERRORS.corruptList,
    });
    expect(corrupt.getItem(FEEDBACK_KEY)).toBe("{");

    const invalid = new MemoryStorage({
      [FEEDBACK_KEY]: JSON.stringify([{ relevance: "4" }]),
    });
    expect(readFeedbackList(invalid)).toMatchObject({
      ok: false,
      errorCode: DATA_MANAGEMENT_ERRORS.corruptList,
    });
    expect(invalid.getItem(FEEDBACK_KEY)).not.toBeNull();
  });

  it("自报修改的非法结构同样不会静默返回空列表", () => {
    const invalid = new MemoryStorage({
      [SELF_REPORT_KEY]: JSON.stringify([{ text: "", time: "" }]),
    });
    expect(readSelfReportList(invalid)).toMatchObject({
      ok: false,
      errorCode: DATA_MANAGEMENT_ERRORS.corruptList,
    });
  });

  it("存储读取失败返回 STORAGE_UNAVAILABLE", () => {
    const failure = new SelectiveThrowingStorage(FEEDBACK_KEY, { [FEEDBACK_KEY]: "[]" });
    expect(readFeedbackList(failure)).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.storageUnavailable,
    });
  });

  it("未显式传入存储时使用浏览器 localStorage", () => {
    const globalStore = new MemoryStorage({
      [FEEDBACK_KEY]: JSON.stringify([FEEDBACK_ENTRY]),
      [SELF_REPORT_KEY]: JSON.stringify([SELF_REPORT_ENTRY]),
    });
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: globalStore,
    });
    try {
      expect(readFeedbackList()).toMatchObject({ ok: true, value: [FEEDBACK_ENTRY] });
      expect(readSelfReportList()).toMatchObject({ ok: true, value: [SELF_REPORT_ENTRY] });
    } finally {
      Reflect.deleteProperty(globalThis, "localStorage");
    }
  });
});

describe("会话摘要与其他本地记录", () => {
  it("会话摘要按更新时间倒序返回", () => {
    const storage = storeWith([
      draftSession("session-1", "2026-12-01T00:00:00.000Z"),
      draftSession("session-2", "2026-12-09T00:00:00.000Z"),
    ]);
    const result = listSummaries(storage);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.map((summary) => summary.id)).toEqual(["session-2", "session-1"]);
  });

  it("会话存储损坏时向上传播错误", () => {
    const storage = new MemoryStorage({ [SESSION_STORE_KEY]: "{" });
    expect(listSummaries(storage)).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.storeCorrupt,
    });
  });

  it("列出其他本地记录，排除会话、反馈和自报键", () => {
    const storage = storeWith([draftSession()], {
      "defenseloop-project-name": "校园项目",
      [FEEDBACK_KEY]: "[]",
      [SELF_REPORT_KEY]: "[]",
      [mirrorKey("session-1")]: JSON.stringify({ sessionId: "session-1" }),
      "other-app-key": "keep",
    });
    const result = listLocalRecords(storage);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.map((record) => record.key)).toEqual([
      "defenseloop-project-name",
      mirrorKey("session-1"),
    ]);
  });

  it("枚举本地键时忽略空键", () => {
    const storage = new NullKeyStorage({ "defenseloop-project-name": "校园项目" });
    expect(listLocalRecords(storage)).toEqual({ ok: true, value: [] });
  });

  it("读取值为空时保留键并返回空字符串", () => {
    const storage = new NullValueStorage({ "defenseloop-project-name": "校园项目" });
    expect(listLocalRecords(storage)).toEqual({
      ok: true,
      value: [{ key: "defenseloop-project-name", value: "" }],
    });
  });

  it("存储不可用时返回明确错误", () => {
    expect(listLocalRecords()).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.storageUnavailable,
    });
  });

  it("枚举本地键失败时返回 STORAGE_UNAVAILABLE", () => {
    const storage = new KeyThrowingStorage(1, {
      "defenseloop-project-name": "校园项目",
      "defenseloop-weakness": "样本有限",
    });
    expect(listLocalRecords(storage)).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.storageUnavailable,
    });
  });
});

describe("删除单条会话", () => {
  it("删除目标会话及其未提交草稿，不影响其他会话和旧记录", () => {
    const storage = storeWith([draftSession("session-1"), draftSession("session-2")], {
      [mirrorKey("session-1")]: "draft",
      "defenseloop-project-name": "保留",
    });

    expect(deleteSessionData("session-1", storage)).toEqual({
      ok: true,
      value: { removed: true },
    });

    const store = storage.getItem(SESSION_STORE_KEY);
    expect(store).not.toBeNull();
    const parsed = JSON.parse(store ?? "{}") as { sessions: Array<{ id: string }> };
    expect(parsed.sessions.map((session) => session.id)).toEqual(["session-2"]);
    expect(storage.getItem(mirrorKey("session-1"))).toBeNull();
    expect(storage.getItem("defenseloop-project-name")).toBe("保留");
  });

  it("会话不存在时仍清理残留草稿并返回 removed=false", () => {
    const storage = new MemoryStorage({ [mirrorKey("session-404")]: "draft" });
    expect(deleteSessionData("session-404", storage)).toEqual({
      ok: true,
      value: { removed: false },
    });
    expect(storage.getItem(mirrorKey("session-404"))).toBeNull();
  });

  it("会话存储损坏时拒绝删除", () => {
    const storage = new MemoryStorage({ [SESSION_STORE_KEY]: "{" });
    expect(deleteSessionData("session-1", storage)).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.storeCorrupt,
    });
    expect(storage.getItem(SESSION_STORE_KEY)).toBe("{");
  });

  it("草稿清除失败时返回 DELETE_INCOMPLETE，不谎报完全删除", () => {
    const seeded = JSON.stringify({ storeVersion: 1, sessions: [draftSession("session-1")] });
    const storage = new ThrowingStorage("remove", {
      [SESSION_STORE_KEY]: seeded,
      [mirrorKey("session-1")]: "draft",
    });
    expect(deleteSessionData("session-1", storage)).toMatchObject({
      ok: false,
      errorCode: DATA_MANAGEMENT_ERRORS.deleteIncomplete,
    });
    expect(storage.getItem(mirrorKey("session-1"))).toBe("draft");
  });

  it("存储不可用时返回明确错误", () => {
    expect(deleteSessionData("session-1")).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.storageUnavailable,
    });
  });
});

describe("删除单条其他记录", () => {
  it("删除普通记录并回读确认", () => {
    const storage = new MemoryStorage({ "defenseloop-project-name": "校园项目" });
    expect(deleteLocalRecord("defenseloop-project-name", storage)).toEqual({
      ok: true,
      value: { removed: true },
    });
    expect(storage.getItem("defenseloop-project-name")).toBeNull();
  });

  it("记录不存在时返回 removed=false", () => {
    expect(deleteLocalRecord("defenseloop-missing", new MemoryStorage())).toEqual({
      ok: true,
      value: { removed: false },
    });
  });

  it("拒绝删除会话存储、反馈和自报修改键", () => {
    const storage = new MemoryStorage();
    for (const key of [SESSION_STORE_KEY, FEEDBACK_KEY, SELF_REPORT_KEY, "other-app-key"]) {
      expect(deleteLocalRecord(key, storage)).toMatchObject({
        ok: false,
        errorCode: DATA_MANAGEMENT_ERRORS.invalidRecordKey,
      });
    }
  });

  it("删除失败或未生效时不谎报成功", () => {
    const writeFailure = new ThrowingStorage("remove", {
      "defenseloop-project-name": "校园项目",
    });
    expect(deleteLocalRecord("defenseloop-project-name", writeFailure)).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.writeFailed,
    });
    expect(writeFailure.getItem("defenseloop-project-name")).toBe("校园项目");

    const ignoring = new IgnoringRemoveStorage({ "defenseloop-project-name": "校园项目" });
    expect(deleteLocalRecord("defenseloop-project-name", ignoring)).toMatchObject({
      ok: false,
      errorCode: DATA_MANAGEMENT_ERRORS.deleteIncomplete,
    });
    expect(ignoring.getItem("defenseloop-project-name")).toBe("校园项目");
  });

  it("读取失败时返回 STORAGE_UNAVAILABLE", () => {
    const failure = new SelectiveThrowingStorage("defenseloop-project-name", {
      "defenseloop-project-name": "校园项目",
    });
    expect(deleteLocalRecord("defenseloop-project-name", failure)).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.storageUnavailable,
    });
  });

  it("存储不可用时返回明确错误", () => {
    expect(deleteLocalRecord("defenseloop-project-name")).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.storageUnavailable,
    });
  });
});

describe("导出真实与示例数据", () => {
  it("分开列出真实会话和示例会话，并附带其他本地数据", () => {
    const storage = storeWith(
      [draftSession("real", TEST_DATE, false), draftSession("example", TEST_DATE, true)],
      {
        "defenseloop-project-name": "校园项目",
        [FEEDBACK_KEY]: JSON.stringify([FEEDBACK_ENTRY]),
        [SELF_REPORT_KEY]: JSON.stringify([SELF_REPORT_ENTRY]),
      },
    );

    const result = buildDataExport(storage, () => new Date("2026-12-08T12:00:00.000Z"));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.exportedAt).toBe("2026-12-08T12:00:00.000Z");
    expect(result.value.realSessions.map((session) => session.id)).toEqual(["real"]);
    expect(result.value.exampleSessions.map((session) => session.id)).toEqual(["example"]);
    expect(result.value.otherLocalRecords).toEqual({
      "defenseloop-project-name": "校园项目",
    });
    expect(result.value.feedback).toEqual([FEEDBACK_ENTRY]);
    expect(result.value.selfReport).toEqual([SELF_REPORT_ENTRY]);
    expect(result.value.note).toContain("示例会话");
  });

  it("未传入时间函数时使用当前时间生成导出时间", () => {
    const result = buildDataExport(storeWith([draftSession()]));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(Number.isNaN(new Date(result.value.exportedAt).getTime())).toBe(false);
  });

  it("反馈损坏时停止导出，不生成缺项文件", () => {
    const storage = storeWith([draftSession()], { [FEEDBACK_KEY]: "{" });
    expect(buildDataExport(storage)).toMatchObject({
      ok: false,
      errorCode: DATA_MANAGEMENT_ERRORS.corruptList,
    });
  });

  it("自报修改损坏时停止导出", () => {
    const storage = storeWith([draftSession()], {
      [SELF_REPORT_KEY]: JSON.stringify([{ text: "", time: "" }]),
    });
    expect(buildDataExport(storage)).toMatchObject({
      ok: false,
      errorCode: DATA_MANAGEMENT_ERRORS.corruptList,
    });
  });

  it("会话存储损坏时停止导出", () => {
    const storage = new MemoryStorage({ [SESSION_STORE_KEY]: "{" });
    expect(buildDataExport(storage)).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.storeCorrupt,
    });
  });

  it("本地键枚举失败时停止导出", () => {
    const storage = new KeyThrowingStorage(1, {
      [SESSION_STORE_KEY]: JSON.stringify({ storeVersion: 1, sessions: [] }),
      "defenseloop-project-name": "校园项目",
    });
    expect(buildDataExport(storage)).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.storageUnavailable,
    });
  });

  it("存储不可用时返回明确错误", () => {
    expect(buildDataExport()).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.storageUnavailable,
    });
  });
});

describe("全部清除本地数据", () => {
  it("清除所有 defenseloop- 前缀记录并保留其他键", () => {
    const storage = new MemoryStorage({
      [SESSION_STORE_KEY]: JSON.stringify({ storeVersion: 1, sessions: [draftSession()] }),
      "defenseloop-project-name": "校园项目",
      [FEEDBACK_KEY]: "[]",
      [SELF_REPORT_KEY]: "[]",
      "other-app-key": "keep",
    });

    expect(clearAllData(storage)).toEqual({ ok: true, value: { cleared: 4 } });
    expect(storage.snapshot()).toEqual({ "other-app-key": "keep" });
  });

  it("删除失败时返回 WRITE_FAILED，数据保持原样", () => {
    const storage = new ThrowingStorage("remove", { "defenseloop-project-name": "校园项目" });
    expect(clearAllData(storage)).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.writeFailed,
    });
    expect(storage.getItem("defenseloop-project-name")).toBe("校园项目");
  });

  it("删除未生效时返回 CLEAR_FAILED", () => {
    const storage = new IgnoringRemoveStorage({
      "defenseloop-project-name": "校园项目",
    });
    expect(clearAllData(storage)).toMatchObject({
      ok: false,
      errorCode: DATA_MANAGEMENT_ERRORS.clearFailed,
    });
    expect(storage.getItem("defenseloop-project-name")).toBe("校园项目");
  });

  it("回读阶段枚举失败时返回 STORAGE_UNAVAILABLE", () => {
    const storage = new UnremovedKeyThrowingStorage({
      "defenseloop-project-name": "校园项目",
    });
    expect(clearAllData(storage)).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.storageUnavailable,
    });
  });

  it("存储不可用时返回明确错误", () => {
    expect(clearAllData()).toMatchObject({
      ok: false,
      errorCode: SESSION_REPOSITORY_ERRORS.storageUnavailable,
    });
  });
});

describe("错误文案集中映射", () => {
  it("所有数据管理错误码都有可读文案", () => {
    const codes = [
      ...Object.values(SESSION_REPOSITORY_ERRORS),
      ...Object.values(DATA_MANAGEMENT_ERRORS),
    ];
    for (const code of codes) {
      expect(dataManagementErrorMessage(code)).not.toBe("");
    }
  });
});
