import { describe, expect, it, vi } from "vitest";
import { PROMPT_VERSION, SCORING_VERSION } from "../../shared/contracts/domain";
import type { SessionRecord } from "../../shared/contracts/domain";
import { createDraftSession, transition } from "../../shared/session/state-machine";
import { loadSession } from "../../src/db/session-repository";
import type { KeyValueStorage } from "../../src/db/session-repository";
import {
  GENERATION_FLOW_ERRORS,
  buildProjectSnapshot,
  buildSessionDraft,
  startRealGeneration,
} from "../../src/services/generation";
import { TEST_DATE, createSessionDraft } from "./fixtures";
import { buildGenerateResponse, createGenerateRequest } from "./generation-fixtures";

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
    meta: { requestId: "req-server", promptVersion: PROMPT_VERSION },
  });
}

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

function draftAndRequest() {
  const draft = createSessionDraft();
  const request = createGenerateRequest({
    requestId: "request-1",
    project: draft.project,
    rubric: draft.rubric,
    settings: draft.settings,
  });
  return { draft, request };
}

async function createFailedSession(): Promise<SessionRecord> {
  const draftSession = createDraftSession({
    id: "session-retry",
    draft: createSessionDraft(),
    isExample: false,
    schemaVersion: 1,
    promptVersion: PROMPT_VERSION,
    scoringVersion: SCORING_VERSION,
    createdAt: TEST_DATE,
  });
  const submitted = await transition(draftSession, {
    type: "SUBMIT",
    requestId: "req-old",
    occurredAt: TEST_DATE,
  });
  if (!submitted.ok) throw new Error("构造提交状态失败");
  const operation = submitted.session.pendingOperation;
  if (!operation) throw new Error("缺少待处理操作");
  const failed = await transition(submitted.session, {
    type: "FAILED",
    occurredAt: TEST_DATE,
    operation,
  });
  if (!failed.ok) throw new Error("构造失败状态失败");
  return failed.session;
}

describe("真实生成流程", () => {
  it("构建草稿时校验项目快照与四维设置", () => {
    const project = buildProjectSnapshot({
      projectType: "course",
      title: "校园二手交易平台",
      summary: "项目使用缓存降低重复计算",
      goal: "验证交易流程",
      implementation: "React 与 Node.js",
      personalContribution: "完成核心模块",
      knownWeaknesses: "样本量有限",
    });
    const draft = buildSessionDraft({ project, questionCount: 9, difficulty: "strict" });
    expect(draft.rubric.dimensions).toHaveLength(4);
    expect(draft.rubric.criteria).toHaveLength(7);
    expect(draft.settings).toMatchObject({ questionCount: 9, difficulty: "strict" });
    expect(project.highlights).toBe("");
  });

  it("成功生成后保存同一基线的会话并进入第一轮", async () => {
    const { draft, request } = draftAndRequest();
    const data = await buildGenerateResponse(request);
    const storage = createMemoryStorage();
    let calls = 0;

    const result = await startRealGeneration(
      { draft, isExample: false },
      {
        storage,
        fetchImpl: async () => {
          calls += 1;
          return successEnvelope(data);
        },
        now: () => new Date(TEST_DATE),
        createId: () => "fixed",
      },
    );

    expect(result.ok).toBe(true);
    expect(calls).toBe(1);
    if (!result.ok) return;
    expect(result.session.id).toBe("session-fixed");
    expect(result.session.state).toBe("round1_practice");
    expect(result.session.isExample).toBe(false);
    expect(result.session.baseline?.questionSet.questions).toHaveLength(8);
    expect(result.session.baseline?.questionSetHash).toBe(data.questionSetHash);
    expect(result.session.rounds[0]?.questionSetId).toBe(data.questionSetId);

    const stored = loadSession("session-fixed", storage);
    expect(stored.ok && stored.value?.state).toBe("round1_practice");
    expect(stored.ok && stored.value?.baseline?.questionSetHash).toBe(data.questionSetHash);
  });

  it("示例材料生成的会话标记为示例", async () => {
    const { draft, request } = draftAndRequest();
    const data = await buildGenerateResponse(request);

    const result = await startRealGeneration(
      { draft, isExample: true },
      {
        storage: createMemoryStorage(),
        fetchImpl: async () => successEnvelope(data),
        now: () => new Date(TEST_DATE),
        createId: () => "example",
      },
    );

    expect(result.ok && result.session.isExample).toBe(true);
  });

  it("请求失败时保存失败会话且不写入基线", async () => {
    const { draft } = draftAndRequest();
    const storage = createMemoryStorage();

    const result = await startRealGeneration(
      { draft, isExample: false },
      {
        storage,
        fetchImpl: async () =>
          jsonResponse(
            {
              ok: false,
              error: { code: "RATE_LIMITED", message: "稍后再试", retryable: true, retryAfterSeconds: 30 },
              meta: { requestId: "req-429" },
            },
            429,
          ),
        now: () => new Date(TEST_DATE),
        createId: () => "fixed",
      },
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.stage).toBe("request");
    expect(result.code).toBe("RATE_LIMITED");
    expect(result.retryable).toBe(true);
    expect(result.session?.state).toBe("failed");
    expect(result.session?.baseline).toBeNull();

    const stored = loadSession("session-fixed", storage);
    expect(stored.ok && stored.value?.state).toBe("failed");
    expect(stored.ok && stored.value?.baseline).toBeNull();
  });

  it("网络失败映射为 NETWORK_ERROR 并保留失败会话", async () => {
    const { draft } = draftAndRequest();
    const storage = createMemoryStorage();

    const result = await startRealGeneration(
      { draft, isExample: false },
      {
        storage,
        fetchImpl: async () => {
          throw new Error("offline");
        },
        now: () => new Date(TEST_DATE),
        createId: () => "fixed",
      },
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe("NETWORK_ERROR");
    expect(result.session?.state).toBe("failed");
  });

  it("基线哈希不一致时不保存题集", async () => {
    const { draft, request } = draftAndRequest();
    const data = await buildGenerateResponse(request, { questionSetHash: "b".repeat(64) });
    const storage = createMemoryStorage();

    const result = await startRealGeneration(
      { draft, isExample: false },
      {
        storage,
        fetchImpl: async () => successEnvelope(data),
        now: () => new Date(TEST_DATE),
        createId: () => "fixed",
      },
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe(GENERATION_FLOW_ERRORS.baselineHashMismatch);
    expect(result.stage).toBe("transition");

    const stored = loadSession("session-fixed", storage);
    expect(stored.ok && stored.value?.state).toBe("failed");
    expect(stored.ok && stored.value?.baseline).toBeNull();
  });

  it("本地草稿保存失败时不发起请求", async () => {
    const { draft } = draftAndRequest();
    let calls = 0;

    const result = await startRealGeneration(
      { draft, isExample: false },
      {
        storage: createMemoryStorage({ failFromWrite: 0 }),
        fetchImpl: async () => {
          calls += 1;
          return successEnvelope({});
        },
        now: () => new Date(TEST_DATE),
        createId: () => "fixed",
      },
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.stage).toBe("local");
    expect(result.code).toBe(GENERATION_FLOW_ERRORS.localSaveFailed);
    expect(calls).toBe(0);
  });

  it("生成成功但保存失败时返回可见错误，仓储仍保留草稿", async () => {
    const { draft, request } = draftAndRequest();
    const data = await buildGenerateResponse(request);
    const storage = createMemoryStorage({ failFromWrite: 1 });

    const result = await startRealGeneration(
      { draft, isExample: false },
      {
        storage,
        fetchImpl: async () => successEnvelope(data),
        now: () => new Date(TEST_DATE),
        createId: () => "fixed",
      },
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.stage).toBe("save");
    expect(result.code).toBe(GENERATION_FLOW_ERRORS.localSaveFailed);

    const stored = loadSession("session-fixed", storage);
    expect(stored.ok && stored.value?.state).toBe("draft");
  });

  it("请求失败且失败状态无法保存时提示保持页面", async () => {
    const { draft } = draftAndRequest();

    const result = await startRealGeneration(
      { draft, isExample: false },
      {
        storage: createMemoryStorage({ failFromWrite: 1 }),
        fetchImpl: async () =>
          jsonResponse(
            {
              ok: false,
              error: { code: "MODEL_ERROR", message: "模型服务暂不可用，请重试", retryable: true },
              meta: { requestId: "req-502" },
            },
            502,
          ),
        now: () => new Date(TEST_DATE),
        createId: () => "fixed",
      },
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe("MODEL_ERROR");
    expect(result.message).toContain("本地失败状态未能保存");
  });

  it("复用上次失败会话重试成功，不产生重复会话", async () => {
    const failedSession = await createFailedSession();
    const { request } = draftAndRequest();
    const data = await buildGenerateResponse(request);
    const storage = createMemoryStorage();

    const result = await startRealGeneration(
      { draft: createSessionDraft(), isExample: false, retrySession: failedSession },
      {
        storage,
        fetchImpl: async () => successEnvelope(data),
        now: () => new Date(TEST_DATE),
        createId: () => "retry",
      },
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.session.id).toBe("session-retry");
    expect(result.session.state).toBe("round1_practice");
    const stored = loadSession("session-retry", storage);
    expect(stored.ok && stored.value?.state).toBe("round1_practice");
  });

  it("失败会话的待处理操作类型不符时拒绝重试且不发起请求", async () => {
    const failedSession = await createFailedSession();
    const brokenSession: SessionRecord = {
      ...failedSession,
      pendingOperation: {
        type: "evaluate-answer",
        requestId: "req-old",
        startedAt: TEST_DATE,
        roundNo: 1,
        questionId: "question-1",
      },
    };
    let calls = 0;

    const result = await startRealGeneration(
      { draft: createSessionDraft(), isExample: false, retrySession: brokenSession },
      {
        storage: createMemoryStorage(),
        fetchImpl: async () => {
          calls += 1;
          return successEnvelope({});
        },
        now: () => new Date(TEST_DATE),
        createId: () => "retry",
      },
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.stage).toBe("transition");
    expect(calls).toBe(0);
  });

  it("未注入 createId 时使用 Web Crypto 生成请求 ID", async () => {
    const { draft } = draftAndRequest();

    const result = await startRealGeneration(
      { draft, isExample: false },
      {
        storage: createMemoryStorage(),
        fetchImpl: async () =>
          jsonResponse(
            {
              ok: false,
              error: { code: "RATE_LIMITED", message: "稍后再试", retryable: true },
              meta: { requestId: "req-429" },
            },
            429,
          ),
        now: () => new Date(TEST_DATE),
      },
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.requestId).toMatch(/^[0-9a-f-]{36}$/);
    expect(result.session?.id).toBe(`session-${result.requestId}`);
  });

  it("缺少 Web Crypto 时退回时间戳 ID", async () => {
    const { draft } = draftAndRequest();
    vi.stubGlobal("crypto", {});
    try {
      const result = await startRealGeneration(
        { draft, isExample: false },
        {
          storage: createMemoryStorage(),
          fetchImpl: async () =>
            jsonResponse(
              {
                ok: false,
                error: { code: "RATE_LIMITED", message: "稍后再试", retryable: true },
                meta: { requestId: "req-429" },
              },
              429,
            ),
          now: () => new Date(TEST_DATE),
        },
      );

      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.requestId).toMatch(/^id-/);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
