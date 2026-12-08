import { z } from "zod";
import { roundNoSchema, sessionRecordSchema } from "../../shared/contracts/domain";
import type { SessionRecord } from "../../shared/contracts/domain";

export const SESSION_STORE_KEY = "defenseloop-session-store";
export const SESSION_STORE_VERSION = 1;
export const SESSION_DRAFT_MIRROR_PREFIX = "defenseloop-session-draft:";

export interface KeyValueStorage {
  readonly length: number;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  key(index: number): string | null;
}

export const SESSION_REPOSITORY_ERRORS = {
  storageUnavailable: "STORAGE_UNAVAILABLE",
  storeCorrupt: "STORE_CORRUPT",
  unsupportedStoreVersion: "UNSUPPORTED_STORE_VERSION",
  storeContainsInvalidSessions: "STORE_CONTAINS_INVALID_SESSIONS",
  invalidSession: "INVALID_SESSION",
  invalidDraft: "INVALID_DRAFT",
  draftCorrupt: "DRAFT_CORRUPT",
  writeFailed: "WRITE_FAILED",
  verifyFailed: "VERIFY_FAILED",
} as const;

export type SessionRepositoryErrorCode =
  (typeof SESSION_REPOSITORY_ERRORS)[keyof typeof SESSION_REPOSITORY_ERRORS];

export type RepositoryResult<T> =
  | { ok: true; value: T }
  | { ok: false; errorCode: SessionRepositoryErrorCode };

export const sessionDraftMirrorSchema = z.object({
  sessionId: z.string().trim().min(1),
  roundNo: roundNoSchema,
  questionId: z.string().trim().min(1),
  text: z.string().max(1500),
  updatedAt: z.iso.datetime(),
});

export type SessionDraftMirror = z.infer<typeof sessionDraftMirrorSchema>;

export interface SessionSummary {
  id: string;
  name: string;
  state: SessionRecord["state"];
  isExample: boolean;
  updatedAt: string;
  roundCount: number;
  hasReport: boolean;
}

const storeEnvelopeSchema = z.object({
  storeVersion: z.number().int().positive(),
  sessions: z.array(z.unknown()),
});

type RawValueResult = { ok: true; raw: string | null } | { ok: false };

interface LoadedStore {
  sessions: SessionRecord[];
  invalidCount: number;
}

function fail<T>(errorCode: SessionRepositoryErrorCode): RepositoryResult<T> {
  return { ok: false, errorCode };
}

export function resolveStorage(storage?: KeyValueStorage | null): KeyValueStorage | null {
  if (storage) return storage;
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function readRawValue(storage: KeyValueStorage, key: string): RawValueResult {
  try {
    return { ok: true, raw: storage.getItem(key) };
  } catch {
    return { ok: false };
  }
}

export function writeRawValue(storage: KeyValueStorage, key: string, value: string): boolean {
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function removeRawValue(storage: KeyValueStorage, key: string): boolean {
  try {
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

function restoreRawValue(storage: KeyValueStorage, key: string, raw: string | null): void {
  if (raw === null) {
    removeRawValue(storage, key);
    return;
  }
  writeRawValue(storage, key, raw);
}

function loadStore(storage: KeyValueStorage): RepositoryResult<LoadedStore | null> {
  const read = readRawValue(storage, SESSION_STORE_KEY);
  if (!read.ok) return fail(SESSION_REPOSITORY_ERRORS.storageUnavailable);
  if (read.raw === null) return { ok: true, value: null };

  let parsed: unknown;
  try {
    parsed = JSON.parse(read.raw);
  } catch {
    return fail(SESSION_REPOSITORY_ERRORS.storeCorrupt);
  }

  const envelope = storeEnvelopeSchema.safeParse(parsed);
  if (!envelope.success) return fail(SESSION_REPOSITORY_ERRORS.storeCorrupt);
  if (envelope.data.storeVersion > SESSION_STORE_VERSION) {
    return fail(SESSION_REPOSITORY_ERRORS.unsupportedStoreVersion);
  }

  const sessions: SessionRecord[] = [];
  let invalidCount = 0;
  for (const entry of envelope.data.sessions) {
    const parsedSession = sessionRecordSchema.safeParse(entry);
    if (parsedSession.success) {
      sessions.push(parsedSession.data);
    } else {
      invalidCount += 1;
    }
  }
  return { ok: true, value: { sessions, invalidCount } };
}

function persistSessions(
  storage: KeyValueStorage,
  sessions: SessionRecord[],
): RepositoryResult<LoadedStore> {
  const previous = readRawValue(storage, SESSION_STORE_KEY);
  if (!previous.ok) return fail(SESSION_REPOSITORY_ERRORS.storageUnavailable);

  const payload = JSON.stringify({ storeVersion: SESSION_STORE_VERSION, sessions });
  if (!writeRawValue(storage, SESSION_STORE_KEY, payload)) {
    return fail(SESSION_REPOSITORY_ERRORS.writeFailed);
  }

  const verified = loadStore(storage);
  if (verified.ok && verified.value && verified.value.invalidCount === 0) {
    return { ok: true, value: verified.value };
  }

  restoreRawValue(storage, SESSION_STORE_KEY, previous.raw);
  return fail(SESSION_REPOSITORY_ERRORS.verifyFailed);
}

export function loadSessions(
  storage?: KeyValueStorage | null,
): RepositoryResult<SessionRecord[]> {
  const target = resolveStorage(storage);
  if (!target) return fail(SESSION_REPOSITORY_ERRORS.storageUnavailable);

  const store = loadStore(target);
  if (!store.ok) return store;
  if (!store.value) return { ok: true, value: [] };
  if (store.value.invalidCount > 0) {
    return fail(SESSION_REPOSITORY_ERRORS.storeContainsInvalidSessions);
  }
  return { ok: true, value: store.value.sessions };
}

export function loadSession(
  id: string,
  storage?: KeyValueStorage | null,
): RepositoryResult<SessionRecord | null> {
  const sessions = loadSessions(storage);
  if (!sessions.ok) return sessions;
  return { ok: true, value: sessions.value.find((session) => session.id === id) ?? null };
}

export function saveSession(
  session: SessionRecord,
  storage?: KeyValueStorage | null,
): RepositoryResult<SessionRecord> {
  const target = resolveStorage(storage);
  if (!target) return fail(SESSION_REPOSITORY_ERRORS.storageUnavailable);

  const parsedSession = sessionRecordSchema.safeParse(session);
  if (!parsedSession.success) return fail(SESSION_REPOSITORY_ERRORS.invalidSession);

  const store = loadStore(target);
  if (!store.ok) return store;
  if (store.value && store.value.invalidCount > 0) {
    return fail(SESSION_REPOSITORY_ERRORS.storeContainsInvalidSessions);
  }

  const existing = store.value?.sessions ?? [];
  const next = [
    ...existing.filter((existingSession) => existingSession.id !== parsedSession.data.id),
    parsedSession.data,
  ];
  const persisted = persistSessions(target, next);
  if (!persisted.ok) return persisted;

  return { ok: true, value: parsedSession.data };
}

export function deleteSession(
  id: string,
  storage?: KeyValueStorage | null,
): RepositoryResult<{ removed: boolean }> {
  const target = resolveStorage(storage);
  if (!target) return fail(SESSION_REPOSITORY_ERRORS.storageUnavailable);

  const store = loadStore(target);
  if (!store.ok) return store;
  if (store.value && store.value.invalidCount > 0) {
    return fail(SESSION_REPOSITORY_ERRORS.storeContainsInvalidSessions);
  }

  const existing = store.value?.sessions ?? [];
  const next = existing.filter((session) => session.id !== id);
  if (next.length === existing.length) return { ok: true, value: { removed: false } };

  const persisted = persistSessions(target, next);
  if (!persisted.ok) return persisted;
  return { ok: true, value: { removed: true } };
}

export function clearSessions(
  storage?: KeyValueStorage | null,
): RepositoryResult<{ cleared: number }> {
  const target = resolveStorage(storage);
  if (!target) return fail(SESSION_REPOSITORY_ERRORS.storageUnavailable);

  const store = loadStore(target);
  const cleared = store.ok && store.value ? store.value.sessions.length : 0;

  if (!removeRawValue(target, SESSION_STORE_KEY)) {
    return fail(SESSION_REPOSITORY_ERRORS.writeFailed);
  }

  const check = readRawValue(target, SESSION_STORE_KEY);
  if (!check.ok) return fail(SESSION_REPOSITORY_ERRORS.storageUnavailable);
  if (check.raw !== null) return fail(SESSION_REPOSITORY_ERRORS.verifyFailed);

  return { ok: true, value: { cleared } };
}

export function listSessionSummaries(
  storage?: KeyValueStorage | null,
): RepositoryResult<SessionSummary[]> {
  const sessions = loadSessions(storage);
  if (!sessions.ok) return sessions;

  const summaries = sessions.value.map((session) => ({
    id: session.id,
    name: session.name,
    state: session.state,
    isExample: session.isExample,
    updatedAt: session.updatedAt,
    roundCount: session.rounds.length,
    hasReport: session.rounds.some((round) => round.report !== undefined),
  }));
  summaries.sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  return { ok: true, value: summaries };
}

function mirrorKey(sessionId: string): string {
  return `${SESSION_DRAFT_MIRROR_PREFIX}${sessionId}`;
}

export function loadSessionDraftMirror(
  sessionId: string,
  storage?: KeyValueStorage | null,
): RepositoryResult<SessionDraftMirror | null> {
  const target = resolveStorage(storage);
  if (!target) return fail(SESSION_REPOSITORY_ERRORS.storageUnavailable);

  const read = readRawValue(target, mirrorKey(sessionId));
  if (!read.ok) return fail(SESSION_REPOSITORY_ERRORS.storageUnavailable);
  if (read.raw === null) return { ok: true, value: null };

  let parsed: unknown;
  try {
    parsed = JSON.parse(read.raw);
  } catch {
    return fail(SESSION_REPOSITORY_ERRORS.draftCorrupt);
  }
  const mirror = sessionDraftMirrorSchema.safeParse(parsed);
  if (!mirror.success) return fail(SESSION_REPOSITORY_ERRORS.draftCorrupt);
  return { ok: true, value: mirror.data };
}

export function saveSessionDraftMirror(
  mirror: SessionDraftMirror,
  storage?: KeyValueStorage | null,
): RepositoryResult<SessionDraftMirror> {
  const target = resolveStorage(storage);
  if (!target) return fail(SESSION_REPOSITORY_ERRORS.storageUnavailable);

  const parsedMirror = sessionDraftMirrorSchema.safeParse(mirror);
  if (!parsedMirror.success) return fail(SESSION_REPOSITORY_ERRORS.invalidDraft);

  const key = mirrorKey(parsedMirror.data.sessionId);
  const previous = readRawValue(target, key);
  if (!previous.ok) return fail(SESSION_REPOSITORY_ERRORS.storageUnavailable);

  if (!writeRawValue(target, key, JSON.stringify(parsedMirror.data))) {
    return fail(SESSION_REPOSITORY_ERRORS.writeFailed);
  }

  const verified = loadSessionDraftMirror(parsedMirror.data.sessionId, target);
  if (verified.ok && verified.value) return { ok: true, value: verified.value };

  restoreRawValue(target, key, previous.raw);
  return fail(SESSION_REPOSITORY_ERRORS.verifyFailed);
}

export function clearSessionDraftMirror(
  sessionId: string,
  storage?: KeyValueStorage | null,
): RepositoryResult<{ cleared: boolean }> {
  const target = resolveStorage(storage);
  if (!target) return fail(SESSION_REPOSITORY_ERRORS.storageUnavailable);

  const read = readRawValue(target, mirrorKey(sessionId));
  if (!read.ok) return fail(SESSION_REPOSITORY_ERRORS.storageUnavailable);
  if (!removeRawValue(target, mirrorKey(sessionId))) {
    return fail(SESSION_REPOSITORY_ERRORS.writeFailed);
  }
  return { ok: true, value: { cleared: read.raw !== null } };
}
