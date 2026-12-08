import { z } from "zod";
import type { SessionRecord } from "../../shared/contracts/domain";
import {
  SESSION_REPOSITORY_ERRORS,
  SESSION_STORE_KEY,
  clearSessionDraftMirror,
  deleteSession,
  listSessionSummaries,
  loadSessions,
  readRawValue,
  removeRawValue,
  resolveStorage,
} from "../db/session-repository";
import type {
  KeyValueStorage,
  SessionRepositoryErrorCode,
  SessionSummary,
} from "../db/session-repository";
import {
  FEEDBACK_KEY,
  SELF_REPORT_KEY,
  STORAGE_PREFIX,
  feedbackListSchema,
  selfReportListSchema,
  type FeedbackEntry,
  type SelfReportEntry,
} from "../lib/storage";

export const DATA_MANAGEMENT_ERRORS = {
  readFailed: "READ_FAILED",
  corruptList: "CORRUPT_LIST",
  invalidRecordKey: "INVALID_RECORD_KEY",
  deleteIncomplete: "DELETE_INCOMPLETE",
  clearFailed: "CLEAR_FAILED",
} as const;

export type DataManagementErrorCode =
  | SessionRepositoryErrorCode
  | (typeof DATA_MANAGEMENT_ERRORS)[keyof typeof DATA_MANAGEMENT_ERRORS];

export type DataManagementResult<T> =
  | { ok: true; value: T }
  | { ok: false; errorCode: DataManagementErrorCode };

export interface LocalRecord {
  key: string;
  value: string;
}

export interface DataExportPayload {
  product: string;
  note: string;
  exportedAt: string;
  realSessions: SessionRecord[];
  exampleSessions: SessionRecord[];
  otherLocalRecords: Record<string, string>;
  feedback: FeedbackEntry[];
  selfReport: SelfReportEntry[];
}

const NON_RECORD_KEYS = new Set([SESSION_STORE_KEY, FEEDBACK_KEY, SELF_REPORT_KEY]);

const ERROR_MESSAGES: Record<DataManagementErrorCode, string> = {
  STORAGE_UNAVAILABLE: "当前浏览器不允许访问本地存储；已有数据未被删除。",
  STORE_CORRUPT: "本地练习记录无法解析；已有数据未被删除，请先导出或清除。",
  UNSUPPORTED_STORE_VERSION: "本地练习记录来自更高版本；为避免破坏数据，已暂停操作。",
  STORE_CONTAINS_INVALID_SESSIONS: "本地练习记录中有无法识别的内容；已有数据未被删除。",
  INVALID_SESSION: "会话数据不完整，未保存。",
  INVALID_DRAFT: "草稿数据不完整，未保存。",
  DRAFT_CORRUPT: "未提交的回答草稿无法解析。",
  WRITE_FAILED: "写入本地存储失败；操作未生效。",
  VERIFY_FAILED: "回读校验失败；已恢复先前数据。",
  READ_FAILED: "读取本地数据失败；已有数据未被删除。",
  CORRUPT_LIST: "本地反馈或自报修改无法解析；为避免覆盖，已暂停写入。",
  INVALID_RECORD_KEY: "该记录不支持在这里单独删除。",
  DELETE_INCOMPLETE: "删除未完全完成；请刷新后重试。",
  CLEAR_FAILED: "清除未完全完成；仍有本地数据存在。",
};

export function dataManagementErrorMessage(code: DataManagementErrorCode): string {
  return ERROR_MESSAGES[code];
}

function readValidatedList<T>(
  storage: KeyValueStorage,
  key: string,
  schema: z.ZodType<T[]>,
): DataManagementResult<T[]> {
  const read = readRawValue(storage, key);
  if (!read.ok) return { ok: false, errorCode: SESSION_REPOSITORY_ERRORS.storageUnavailable };
  if (read.raw === null) return { ok: true, value: [] };

  let parsed: unknown;
  try {
    parsed = JSON.parse(read.raw);
  } catch {
    return { ok: false, errorCode: DATA_MANAGEMENT_ERRORS.corruptList };
  }

  const result = schema.safeParse(parsed);
  if (!result.success) return { ok: false, errorCode: DATA_MANAGEMENT_ERRORS.corruptList };
  return { ok: true, value: result.data };
}

export function readFeedbackList(
  storage?: KeyValueStorage | null,
): DataManagementResult<FeedbackEntry[]> {
  const target = resolveStorage(storage);
  if (!target) return { ok: false, errorCode: SESSION_REPOSITORY_ERRORS.storageUnavailable };
  return readValidatedList(target, FEEDBACK_KEY, feedbackListSchema);
}

export function readSelfReportList(
  storage?: KeyValueStorage | null,
): DataManagementResult<SelfReportEntry[]> {
  const target = resolveStorage(storage);
  if (!target) return { ok: false, errorCode: SESSION_REPOSITORY_ERRORS.storageUnavailable };
  return readValidatedList(target, SELF_REPORT_KEY, selfReportListSchema);
}

export function listSummaries(
  storage?: KeyValueStorage | null,
): DataManagementResult<SessionSummary[]> {
  const result = listSessionSummaries(storage);
  if (!result.ok) return { ok: false, errorCode: result.errorCode };
  return { ok: true, value: result.value };
}

export function listLocalRecords(
  storage?: KeyValueStorage | null,
): DataManagementResult<LocalRecord[]> {
  const target = resolveStorage(storage);
  if (!target) return { ok: false, errorCode: SESSION_REPOSITORY_ERRORS.storageUnavailable };

  try {
    const records: LocalRecord[] = [];
    for (let index = 0; index < target.length; index += 1) {
      const key = target.key(index);
      if (!key || !key.startsWith(STORAGE_PREFIX) || NON_RECORD_KEYS.has(key)) continue;
      records.push({ key, value: target.getItem(key) ?? "" });
    }
    return { ok: true, value: records };
  } catch {
    return { ok: false, errorCode: SESSION_REPOSITORY_ERRORS.storageUnavailable };
  }
}

export function deleteSessionData(
  sessionId: string,
  storage?: KeyValueStorage | null,
): DataManagementResult<{ removed: boolean }> {
  const target = resolveStorage(storage);
  if (!target) return { ok: false, errorCode: SESSION_REPOSITORY_ERRORS.storageUnavailable };

  const removed = deleteSession(sessionId, target);
  if (!removed.ok) return { ok: false, errorCode: removed.errorCode };

  const mirror = clearSessionDraftMirror(sessionId, target);
  if (!mirror.ok) return { ok: false, errorCode: DATA_MANAGEMENT_ERRORS.deleteIncomplete };

  return { ok: true, value: { removed: removed.value.removed } };
}

export function deleteLocalRecord(
  key: string,
  storage?: KeyValueStorage | null,
): DataManagementResult<{ removed: boolean }> {
  const target = resolveStorage(storage);
  if (!target) return { ok: false, errorCode: SESSION_REPOSITORY_ERRORS.storageUnavailable };
  if (!key.startsWith(STORAGE_PREFIX) || NON_RECORD_KEYS.has(key)) {
    return { ok: false, errorCode: DATA_MANAGEMENT_ERRORS.invalidRecordKey };
  }

  const read = readRawValue(target, key);
  if (!read.ok) return { ok: false, errorCode: SESSION_REPOSITORY_ERRORS.storageUnavailable };
  if (!removeRawValue(target, key)) {
    return { ok: false, errorCode: SESSION_REPOSITORY_ERRORS.writeFailed };
  }

  const check = readRawValue(target, key);
  if (!check.ok) return { ok: false, errorCode: SESSION_REPOSITORY_ERRORS.storageUnavailable };
  if (check.raw !== null) return { ok: false, errorCode: DATA_MANAGEMENT_ERRORS.deleteIncomplete };

  return { ok: true, value: { removed: read.raw !== null } };
}

export function buildDataExport(
  storage?: KeyValueStorage | null,
  now: () => Date = () => new Date(),
): DataManagementResult<DataExportPayload> {
  const target = resolveStorage(storage);
  if (!target) return { ok: false, errorCode: SESSION_REPOSITORY_ERRORS.storageUnavailable };

  const sessions = loadSessions(target);
  if (!sessions.ok) return { ok: false, errorCode: sessions.errorCode };

  const feedback = readFeedbackList(target);
  if (!feedback.ok) return { ok: false, errorCode: feedback.errorCode };

  const selfReport = readSelfReportList(target);
  if (!selfReport.ok) return { ok: false, errorCode: selfReport.errorCode };

  const records = listLocalRecords(target);
  if (!records.ok) return { ok: false, errorCode: records.errorCode };

  return {
    ok: true,
    value: {
      product: "答辩雷达（DefenseLoop）",
      note: "导出内容仅来自当前浏览器；示例会话单独列出，不计入真实指标。",
      exportedAt: now().toISOString(),
      realSessions: sessions.value.filter((session) => !session.isExample),
      exampleSessions: sessions.value.filter((session) => session.isExample),
      otherLocalRecords: Object.fromEntries(records.value.map((record) => [record.key, record.value])),
      feedback: feedback.value,
      selfReport: selfReport.value,
    },
  };
}

export function clearAllData(
  storage?: KeyValueStorage | null,
): DataManagementResult<{ cleared: number }> {
  const target = resolveStorage(storage);
  if (!target) return { ok: false, errorCode: SESSION_REPOSITORY_ERRORS.storageUnavailable };

  let keys: string[];
  try {
    keys = [];
    for (let index = 0; index < target.length; index += 1) {
      const key = target.key(index);
      if (key?.startsWith(STORAGE_PREFIX)) keys.push(key);
    }
    keys.forEach((key) => target.removeItem(key));
  } catch {
    return { ok: false, errorCode: SESSION_REPOSITORY_ERRORS.writeFailed };
  }

  let remaining = 0;
  try {
    for (let index = 0; index < target.length; index += 1) {
      const key = target.key(index);
      if (key?.startsWith(STORAGE_PREFIX)) remaining += 1;
    }
  } catch {
    return { ok: false, errorCode: SESSION_REPOSITORY_ERRORS.storageUnavailable };
  }

  if (remaining > 0) return { ok: false, errorCode: DATA_MANAGEMENT_ERRORS.clearFailed };
  return { ok: true, value: { cleared: keys.length } };
}
