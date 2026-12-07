import type { SessionBaseline } from "../contracts/domain";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stableStringify(value: unknown): string {
  const serialized = JSON.stringify(value, (_key, currentValue: unknown) => {
    if (!isRecord(currentValue)) return currentValue;
    return Object.fromEntries(
      Object.entries(currentValue)
        .filter(([, entry]) => entry !== undefined)
        .sort(([left], [right]) => left.localeCompare(right)),
    );
  });
  if (serialized === undefined) throw new Error("基线无法序列化");
  return serialized;
}

function createHashPayload(baseline: SessionBaseline, scoringVersion: string) {
  return {
    project: baseline.project,
    rubric: baseline.rubric,
    settings: baseline.settings,
    questions: baseline.questionSet.questions,
    promptVersion: baseline.questionSet.providerMeta.promptVersion,
    scoringVersion,
  };
}

export async function computeQuestionSetHash(
  baseline: SessionBaseline,
  scoringVersion: string,
): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error("当前运行时不支持 Web Crypto SHA-256");
  const serialized = stableStringify(createHashPayload(baseline, scoringVersion));
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(serialized));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function verifyQuestionSetHash(
  baseline: SessionBaseline,
  scoringVersion: string,
): Promise<boolean> {
  return (await computeQuestionSetHash(baseline, scoringVersion)) === baseline.questionSetHash;
}
