import { z } from "zod";
import {
  readRawValue,
  removeRawValue,
  resolveStorage,
  writeRawValue,
} from "./session-repository";
import type { KeyValueStorage } from "./session-repository";

export const LEGACY_MIGRATION_KEY = "defenseloop-legacy-migration";
export const LEGACY_MIGRATION_VERSION = 1;

const LEGACY_PROJECT_KEYS = [
  "defenseloop-project-name",
  "defenseloop-project-summary",
  "defenseloop-project-goal",
  "defenseloop-project-work",
  "defenseloop-contribution",
  "defenseloop-weakness",
] as const;

const LEGACY_ANSWER_KEYS = [
  "defenseloop-answer",
  "defenseloop-answer-round-2",
  "defenseloop-followup",
  "defenseloop-mobile-followup",
] as const;

const LEGACY_KEYS = [...LEGACY_PROJECT_KEYS, ...LEGACY_ANSWER_KEYS] as const;

export const LEGACY_MIGRATION_ERRORS = {
  storageUnavailable: "STORAGE_UNAVAILABLE",
  writeFailed: "WRITE_FAILED",
  verifyFailed: "VERIFY_FAILED",
  corruptSnapshot: "CORRUPT_SNAPSHOT",
  unsupportedVersion: "UNSUPPORTED_VERSION",
} as const;

export type LegacyMigrationErrorCode =
  (typeof LEGACY_MIGRATION_ERRORS)[keyof typeof LEGACY_MIGRATION_ERRORS];

export type LegacyMigrationResult =
  | { status: "migrated"; fieldCount: number; capturedAt: string }
  | { status: "already-migrated"; fieldCount: number }
  | { status: "empty" }
  | { status: "failed"; errorCode: LegacyMigrationErrorCode };

const envelopeSchema = z.object({
  migrationVersion: z.number().int().positive(),
});

export const legacyMigrationSnapshotSchema = z.object({
  migrationVersion: z.literal(LEGACY_MIGRATION_VERSION),
  capturedAt: z.iso.datetime(),
  fields: z.record(z.string(), z.string()),
  unboundKeys: z.array(z.string()),
});

export type LegacyMigrationSnapshot = z.infer<typeof legacyMigrationSnapshotSchema>;

function failed(errorCode: LegacyMigrationErrorCode): LegacyMigrationResult {
  return { status: "failed", errorCode };
}

function readExistingSnapshot(
  storage: KeyValueStorage,
): LegacyMigrationResult | null {
  const existing = readRawValue(storage, LEGACY_MIGRATION_KEY);
  if (!existing.ok) return failed(LEGACY_MIGRATION_ERRORS.storageUnavailable);
  if (existing.raw === null) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(existing.raw);
  } catch {
    return failed(LEGACY_MIGRATION_ERRORS.corruptSnapshot);
  }

  const envelope = envelopeSchema.safeParse(parsed);
  if (!envelope.success) return failed(LEGACY_MIGRATION_ERRORS.corruptSnapshot);
  if (envelope.data.migrationVersion > LEGACY_MIGRATION_VERSION) {
    return failed(LEGACY_MIGRATION_ERRORS.unsupportedVersion);
  }

  const snapshot = legacyMigrationSnapshotSchema.safeParse(parsed);
  if (!snapshot.success) return failed(LEGACY_MIGRATION_ERRORS.corruptSnapshot);

  return { status: "already-migrated", fieldCount: Object.keys(snapshot.data.fields).length };
}

type LegacyFieldsResult =
  | { ok: true; fields: Record<string, string> }
  | { ok: false; result: LegacyMigrationResult };

function readLegacyFields(storage: KeyValueStorage): LegacyFieldsResult {
  const fields: Record<string, string> = {};
  for (const key of LEGACY_KEYS) {
    const item = readRawValue(storage, key);
    if (!item.ok) {
      return { ok: false, result: failed(LEGACY_MIGRATION_ERRORS.storageUnavailable) };
    }
    if (item.raw !== null && item.raw !== "") fields[key] = item.raw;
  }
  return { ok: true, fields };
}

export function migrateLegacyStorage(
  storage?: KeyValueStorage | null,
  now: () => Date = () => new Date(),
): LegacyMigrationResult {
  const target = resolveStorage(storage);
  if (!target) return failed(LEGACY_MIGRATION_ERRORS.storageUnavailable);

  const existing = readExistingSnapshot(target);
  if (existing !== null) return existing;

  const collected = readLegacyFields(target);
  if (!collected.ok) return collected.result;
  const fields = collected.fields;
  if (Object.keys(fields).length === 0) return { status: "empty" };

  const capturedAt = now().toISOString();
  const snapshot: LegacyMigrationSnapshot = {
    migrationVersion: LEGACY_MIGRATION_VERSION,
    capturedAt,
    fields,
    unboundKeys: LEGACY_ANSWER_KEYS.filter((key) => key in fields),
  };

  if (!writeRawValue(target, LEGACY_MIGRATION_KEY, JSON.stringify(snapshot))) {
    return failed(LEGACY_MIGRATION_ERRORS.writeFailed);
  }

  const readback = readRawValue(target, LEGACY_MIGRATION_KEY);
  let verified = false;
  if (readback.ok && readback.raw !== null) {
    try {
      verified = legacyMigrationSnapshotSchema.safeParse(JSON.parse(readback.raw)).success;
    } catch {
      verified = false;
    }
  }

  if (!verified) {
    removeRawValue(target, LEGACY_MIGRATION_KEY);
    return failed(LEGACY_MIGRATION_ERRORS.verifyFailed);
  }

  return { status: "migrated", fieldCount: Object.keys(fields).length, capturedAt };
}
