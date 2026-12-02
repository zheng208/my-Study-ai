import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { create } = vi.hoisted(() => ({ create: vi.fn() }));

vi.mock("openai", () => ({
  default: class {
    chat = {
      completions: {
        create,
      },
    };
  },
}));

import {
  generateConcepts,
  LlmOutputError,
  SourceInvalidError,
  type ConceptSourceInput,
} from "./concepts";

const sources: ConceptSourceInput[] = [
  {
    id: "course:slide-1",
    label: "PPT 1",
    title: "动态规划",
    text: "最优子结构、无后效性和状态转移方程。",
  },
];

function mockResponse(content: string) {
  create.mockResolvedValue({
    choices: [{ message: { content } }],
  });
}

describe("generateConcepts", () => {
  beforeEach(() => {
    vi.stubEnv("LLM_API_KEY", "test-key");
    vi.stubEnv("LLM_MODEL", "test-model");
    create.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("接受属于当前材料的来源引用", async () => {
    mockResponse(
      JSON.stringify({
        concepts: [
          {
            name: "最优子结构",
            summary: "大问题可以复用子问题的最优解。",
            sourceRefs: [{ sourceId: "course:slide-1" }],
            confidence: 0.9,
          },
        ],
      }),
    );

    const concepts = await generateConcepts(sources);

    expect(concepts).toHaveLength(1);
    expect(concepts[0].sourceIds).toEqual(["course:slide-1"]);
  });

  it("来源不属于当前材料时拒绝结果并重试一次", async () => {
    mockResponse(
      JSON.stringify({
        concepts: [
          {
            name: "不存在来源",
            summary: "引用了不存在的来源。",
            sourceRefs: [{ sourceId: "other:slide-9" }],
          },
        ],
      }),
    );

    await expect(generateConcepts(sources)).rejects.toBeInstanceOf(
      SourceInvalidError,
    );
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("模型返回非 JSON 时拒绝结果", async () => {
    mockResponse("这不是 JSON");

    await expect(generateConcepts(sources)).rejects.toBeInstanceOf(
      LlmOutputError,
    );
    expect(create).toHaveBeenCalledTimes(2);
  });
});
