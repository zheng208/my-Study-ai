import { describe, expect, it } from "vitest";
import {
  LEGACY_MIGRATION_ERRORS,
  LEGACY_MIGRATION_KEY,
  LEGACY_MIGRATION_VERSION,
  legacyMigrationSnapshotSchema,
  migrateLegacyStorage,
} from "../../src/db/migrations";
import {
  CorruptingStorage,
  DroppingStorage,
  MemoryStorage,
  SelectiveThrowingStorage,
  ThrowingStorage,
} from "./storage-mock";

const legacyProject = {
  "defenseloop-project-name": "校园二手交易平台",
  "defenseloop-project-summary": "项目使用缓存降低重复计算",
  "defenseloop-project-goal": "验证交易流程",
  "defenseloop-project-work": "React 与 Node.js",
  "defenseloop-contribution": "完成核心模块",
  "defenseloop-weakness": "样本量有限",
};

const legacyAnswer = {
  "defenseloop-answer": "第 1 轮回答原文",
};

const fixedNow = () => new Date("2026-12-08T10:00:00.000Z");

describe("旧数据无损迁移", () => {
  it("没有旧数据时不写入迁移标记", () => {
    const storage = new MemoryStorage();
    expect(migrateLegacyStorage(storage, fixedNow)).toEqual({ status: "empty" });
    expect(storage.getItem(LEGACY_MIGRATION_KEY)).toBeNull();
  });

  it("把旧材料和回答快照写入新键，且不删除原值", () => {
    const storage = new MemoryStorage({ ...legacyProject, ...legacyAnswer });
    const result = migrateLegacyStorage(storage, fixedNow);

    expect(result).toEqual({
      status: "migrated",
      fieldCount: 7,
      capturedAt: "2026-12-08T10:00:00.000Z",
    });

    const raw = storage.getItem(LEGACY_MIGRATION_KEY);
    expect(raw).not.toBeNull();
    const parsed = legacyMigrationSnapshotSchema.safeParse(JSON.parse(raw ?? "{}"));
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.migrationVersion).toBe(LEGACY_MIGRATION_VERSION);
      expect(parsed.data.fields["defenseloop-project-name"]).toBe("校园二手交易平台");
      expect(parsed.data.fields["defenseloop-answer"]).toBe("第 1 轮回答原文");
      expect(parsed.data.unboundKeys).toEqual(["defenseloop-answer"]);
    }

    // 原值必须保留，迁移不是剪切。
    expect(storage.getItem("defenseloop-project-name")).toBe("校园二手交易平台");
    expect(storage.getItem("defenseloop-answer")).toBe("第 1 轮回答原文");
  });

  it("重复调用幂等，不覆盖首次快照", () => {
    const storage = new MemoryStorage({ ...legacyProject });
    const first = migrateLegacyStorage(storage, fixedNow);
    const rawAfterFirst = storage.getItem(LEGACY_MIGRATION_KEY);

    storage.setItem("defenseloop-project-name", "后来修改的名称");
    const second = migrateLegacyStorage(storage, () => new Date("2026-12-09T00:00:00.000Z"));

    expect(first).toMatchObject({ status: "migrated", fieldCount: 6 });
    expect(second).toEqual({ status: "already-migrated", fieldCount: 6 });
    expect(storage.getItem(LEGACY_MIGRATION_KEY)).toBe(rawAfterFirst);
  });
});

describe("迁移失败保护", () => {
  it("损坏快照、未知结构和更高版本都保留原值并报错", () => {
    const corrupt = new MemoryStorage({ [LEGACY_MIGRATION_KEY]: "{" });
    expect(migrateLegacyStorage(corrupt, fixedNow)).toEqual({
      status: "failed",
      errorCode: LEGACY_MIGRATION_ERRORS.corruptSnapshot,
    });
    expect(corrupt.getItem(LEGACY_MIGRATION_KEY)).toBe("{");

    const wrongShape = new MemoryStorage({
      [LEGACY_MIGRATION_KEY]: JSON.stringify({ migrationVersion: 1 }),
    });
    expect(migrateLegacyStorage(wrongShape, fixedNow)).toEqual({
      status: "failed",
      errorCode: LEGACY_MIGRATION_ERRORS.corruptSnapshot,
    });

    const future = new MemoryStorage({
      [LEGACY_MIGRATION_KEY]: JSON.stringify({ migrationVersion: 2 }),
    });
    expect(migrateLegacyStorage(future, fixedNow)).toEqual({
      status: "failed",
      errorCode: LEGACY_MIGRATION_ERRORS.unsupportedVersion,
    });
    expect(future.getItem(LEGACY_MIGRATION_KEY)).toBe(
      JSON.stringify({ migrationVersion: 2 }),
    );

    const invalidVersion = new MemoryStorage({
      [LEGACY_MIGRATION_KEY]: JSON.stringify({ migrationVersion: 0 }),
    });
    expect(migrateLegacyStorage(invalidVersion, fixedNow)).toEqual({
      status: "failed",
      errorCode: LEGACY_MIGRATION_ERRORS.corruptSnapshot,
    });
  });

  it("存储不可用、读取失败或写入失败时不删除旧数据", () => {
    expect(migrateLegacyStorage(undefined, fixedNow)).toEqual({
      status: "failed",
      errorCode: LEGACY_MIGRATION_ERRORS.storageUnavailable,
    });

    const readFailure = new ThrowingStorage("get", { ...legacyProject });
    expect(migrateLegacyStorage(readFailure, fixedNow)).toEqual({
      status: "failed",
      errorCode: LEGACY_MIGRATION_ERRORS.storageUnavailable,
    });

    const writeFailure = new ThrowingStorage("set", { ...legacyProject });
    expect(migrateLegacyStorage(writeFailure, fixedNow)).toEqual({
      status: "failed",
      errorCode: LEGACY_MIGRATION_ERRORS.writeFailed,
    });
    expect(writeFailure.getItem("defenseloop-project-name")).toBe("校园二手交易平台");
  });

  it("回读校验失败时移除新键，旧数据保持原样", () => {
    const corrupting = new CorruptingStorage({ ...legacyProject });
    expect(migrateLegacyStorage(corrupting, fixedNow)).toEqual({
      status: "failed",
      errorCode: LEGACY_MIGRATION_ERRORS.verifyFailed,
    });
    expect(corrupting.getItem(LEGACY_MIGRATION_KEY)).toBeNull();
    expect(corrupting.getItem("defenseloop-project-name")).toBe("校园二手交易平台");
  });

  it("写入被静默丢弃时报告校验失败且不触碰旧数据", () => {
    const dropping = new DroppingStorage({ ...legacyProject });
    expect(migrateLegacyStorage(dropping, fixedNow)).toEqual({
      status: "failed",
      errorCode: LEGACY_MIGRATION_ERRORS.verifyFailed,
    });
    expect(dropping.getItem(LEGACY_MIGRATION_KEY)).toBeNull();
    expect(dropping.getItem("defenseloop-project-name")).toBe("校园二手交易平台");
  });

  it("空字符串旧字段不进入快照", () => {
    const storage = new MemoryStorage({
      "defenseloop-project-name": "",
      "defenseloop-project-summary": "真实简介",
    });
    expect(migrateLegacyStorage(storage, fixedNow)).toEqual({
      status: "migrated",
      fieldCount: 1,
      capturedAt: "2026-12-08T10:00:00.000Z",
    });
  });

  it("未注入时钟时使用当前时间，读取单个旧字段失败时安全退出", () => {
    const storage = new MemoryStorage({ ...legacyProject });
    const result = migrateLegacyStorage(storage);
    expect(result.status).toBe("migrated");

    const selective = new SelectiveThrowingStorage("defenseloop-project-goal", {
      ...legacyProject,
    });
    expect(migrateLegacyStorage(selective, fixedNow)).toEqual({
      status: "failed",
      errorCode: LEGACY_MIGRATION_ERRORS.storageUnavailable,
    });
    expect(selective.getItem(LEGACY_MIGRATION_KEY)).toBeNull();
  });
});
