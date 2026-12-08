import {
  PROMPT_VERSION,
  SCORING_VERSION,
  SESSION_TRANSITION_ERRORS,
  projectSnapshotSchema,
  sessionDraftSchema,
} from "../../shared/contracts/domain";
import type {
  PendingOperation,
  ProjectSnapshot,
  RubricSnapshot,
  SessionBaseline,
  SessionDraft,
  SessionRecord,
} from "../../shared/contracts/domain";
import { createDraftSession, transition } from "../../shared/session/state-machine";
import { saveSession } from "../db/session-repository";
import type { KeyValueStorage } from "../db/session-repository";
import { CLIENT_APP_VERSION, requestGenerateSession } from "./api-client";
import type { ApiClientDeps } from "./api-client";

export const DEFAULT_RUBRIC: RubricSnapshot = {
  templateId: "default-course",
  dimensions: [
    { id: "logic", label: "技术逻辑", weight: 0.3 },
    { id: "evidence", label: "证据充分度", weight: 0.3 },
    { id: "innovation", label: "创新表达", weight: 0.2 },
    { id: "risk", label: "风险应对", weight: 0.2 },
  ],
  criteria: [
    {
      id: "criterion-scenario",
      label: "问题是否来自真实课程协作场景",
      dimension: "logic",
      weight: 0.1,
    },
    {
      id: "criterion-target-user",
      label: "是否说明目标用户和当前替代方式",
      dimension: "evidence",
      weight: 0.15,
    },
    {
      id: "criterion-feasibility",
      label: "方案是否合理并可运行",
      dimension: "logic",
      weight: 0.2,
    },
    {
      id: "criterion-core-flow",
      label: "核心流程是否完整可用",
      dimension: "logic",
      weight: 0.15,
    },
    {
      id: "criterion-evidence",
      label: "测试、数据或用户反馈是否支持结果",
      dimension: "evidence",
      weight: 0.25,
    },
    {
      id: "criterion-diff",
      label: "是否说清与普通待办工具的差异",
      dimension: "innovation",
      weight: 0.1,
    },
    {
      id: "criterion-risk",
      label: "是否识别限制、风险和改进方向",
      dimension: "risk",
      weight: 0.05,
    },
  ],
};

export const GENERATION_FLOW_ERRORS = {
  localSaveFailed: "LOCAL_SAVE_FAILED",
  baselineHashMismatch: "BASELINE_HASH_MISMATCH",
  baselineInvalid: "BASELINE_INVALID",
  invalidState: "INVALID_SESSION_STATE",
} as const;

export interface ProjectFormInput {
  projectType: ProjectSnapshot["projectType"];
  title: string;
  summary: string;
  goal: string;
  implementation: string;
  personalContribution: string;
  knownWeaknesses: string;
  highlights?: string;
}

export function buildProjectSnapshot(input: ProjectFormInput): ProjectSnapshot {
  return projectSnapshotSchema.parse({
    projectType: input.projectType,
    title: input.title,
    summary: input.summary,
    goal: input.goal,
    highlights: input.highlights ?? "",
    implementation: input.implementation,
    personalContribution: input.personalContribution,
    knownWeaknesses: input.knownWeaknesses,
  });
}

export interface SessionDraftInput {
  project: ProjectSnapshot;
  questionCount: 8 | 9 | 10;
  difficulty: "standard" | "strict";
}

export function buildSessionDraft(input: SessionDraftInput): SessionDraft {
  return sessionDraftSchema.parse({
    project: input.project,
    rubric: DEFAULT_RUBRIC,
    settings: {
      questionCount: input.questionCount,
      difficulty: input.difficulty,
      maxFollowUpsPerSession: 3,
    },
  });
}

export type GenerationFailureStage = "local" | "transition" | "request" | "save";

export type RealGenerationResult =
  | { ok: true; session: SessionRecord; requestId: string }
  | {
      ok: false;
      stage: GenerationFailureStage;
      code: string;
      message: string;
      retryable: boolean;
      requestId: string;
      session?: SessionRecord;
    };

export interface RealGenerationInput {
  draft: SessionDraft;
  isExample: boolean;
  retrySession?: SessionRecord;
}

export interface RealGenerationDeps {
  storage?: KeyValueStorage | null;
  fetchImpl?: ApiClientDeps["fetchImpl"];
  now?: () => Date;
  createId?: () => string;
}

function defaultCreateId(): string {
  const cryptoObject = globalThis.crypto;
  if (cryptoObject?.randomUUID) return cryptoObject.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function failure(
  stage: GenerationFailureStage,
  code: string,
  message: string,
  retryable: boolean,
  requestId: string,
  session?: SessionRecord,
): RealGenerationResult {
  return {
    ok: false,
    stage,
    code,
    message,
    retryable,
    requestId,
    ...(session ? { session } : {}),
  };
}

interface PersistedFailure {
  session: SessionRecord;
  saved: boolean;
}

async function persistFailure(
  session: SessionRecord,
  operation: PendingOperation | undefined,
  now: () => Date,
  storage?: KeyValueStorage | null,
): Promise<PersistedFailure> {
  // 进入生成后必然存在待处理操作；兜底避免在状态异常时伪造失败状态。
  /* v8 ignore next */
  if (!operation) return { session, saved: false };
  const failed = await transition(session, {
    type: "FAILED",
    occurredAt: now().toISOString(),
    operation,
  });
  if (!failed.ok) return { session: failed.session, saved: false };
  const saved = saveSession(failed.session, storage);
  return { session: failed.session, saved: saved.ok };
}

export async function startRealGeneration(
  input: RealGenerationInput,
  deps: RealGenerationDeps = {},
): Promise<RealGenerationResult> {
  const now = deps.now ?? (() => new Date());
  const createId = deps.createId ?? defaultCreateId;
  const requestId = createId();
  const occurredAt = now().toISOString();

  let session: SessionRecord;
  if (input.retrySession) {
    session = input.retrySession;
  } else {
    session = createDraftSession({
      id: `session-${requestId}`,
      draft: input.draft,
      isExample: input.isExample,
      schemaVersion: 1,
      promptVersion: PROMPT_VERSION,
      scoringVersion: SCORING_VERSION,
      createdAt: occurredAt,
    });
    const savedDraft = saveSession(session, deps.storage);
    if (!savedDraft.ok) {
      return failure(
        "local",
        GENERATION_FLOW_ERRORS.localSaveFailed,
        "无法在本地保存练习草稿，请检查浏览器存储权限后重试。",
        false,
        requestId,
      );
    }
  }

  const started =
    session.state === "failed"
      ? await transition(session, { type: "RETRY_GENERATION", requestId, occurredAt })
      : await transition(session, { type: "SUBMIT", requestId, occurredAt });
  if (!started.ok) {
    return failure(
      "transition",
      started.errorCode,
      "练习状态无法进入生成阶段，请刷新页面后重新提交。",
      true,
      requestId,
      started.session,
    );
  }
  const generating = started.session;
  const pending = generating.pendingOperation;

  const apiResult = await requestGenerateSession(
    {
      requestId,
      project: generating.draft.project,
      rubric: generating.draft.rubric,
      settings: generating.draft.settings,
      client: { appVersion: CLIENT_APP_VERSION, locale: "zh-CN" },
    },
    { fetchImpl: deps.fetchImpl },
  );

  if (!apiResult.ok) {
    const persisted = await persistFailure(generating, pending, now, deps.storage);
    const saveNote = persisted.saved ? "" : " 本地失败状态未能保存，请保持此页面并重试。";
    return failure(
      "request",
      apiResult.code,
      `${apiResult.message}${saveNote}`,
      apiResult.retryable,
      requestId,
      persisted.session,
    );
  }

  const baseline: SessionBaseline = {
    id: `baseline-${requestId}`,
    project: generating.draft.project,
    rubric: generating.draft.rubric,
    settings: generating.draft.settings,
    questionSet: {
      id: apiResult.response.questionSetId,
      questions: apiResult.response.questions,
      providerMeta: apiResult.response.providerMeta,
    },
    questionSetHash: apiResult.response.questionSetHash,
    createdAt: now().toISOString(),
  };

  const generated = await transition(generating, {
    type: "GENERATED",
    requestId,
    baseline,
    occurredAt: now().toISOString(),
  });
  if (!generated.ok) {
    const persisted = await persistFailure(generating, pending, now, deps.storage);
    const hashMismatch =
      generated.errorCode === SESSION_TRANSITION_ERRORS.baselineHashMismatch;
    return failure(
      "transition",
      hashMismatch
        ? GENERATION_FLOW_ERRORS.baselineHashMismatch
        : GENERATION_FLOW_ERRORS.baselineInvalid,
      hashMismatch
        ? "生成结果与本地基线哈希不一致，没有保存任何题目，请重试。"
        : "生成结果未通过基线校验，没有保存任何题目，请重试。",
      true,
      requestId,
      persisted.session,
    );
  }

  const saved = saveSession(generated.session, deps.storage);
  if (!saved.ok) {
    return failure(
      "save",
      GENERATION_FLOW_ERRORS.localSaveFailed,
      "问题已生成，但无法保存到本地。请检查浏览器存储后重试。",
      true,
      requestId,
      generated.session,
    );
  }

  return { ok: true, session: saved.value, requestId };
}
