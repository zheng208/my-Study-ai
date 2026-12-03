import { describe, it, expect } from "vitest";
import {
  computeFocusPoints,
  type FocusPointInputConcept,
  type FocusPointInputSource,
} from "@/lib/focus-points";

function makeSource(overrides: Partial<FocusPointInputSource>): FocusPointInputSource {
  return {
    id: "s-default",
    type: "slide",
    pageNumber: 1,
    paragraphIndex: null,
    title: null,
    text: "",
    ...overrides,
  };
}

describe("computeFocusPoints", () => {
  it("returns empty array when no concepts", () => {
    expect(computeFocusPoints([], [])).toEqual([]);
  });

  it("returns at most 3 focus points", () => {
    const sources: FocusPointInputSource[] = Array.from({ length: 10 }, (_, i) =>
      makeSource({ id: `s${i}`, type: "slide", pageNumber: i + 1 }),
    );
    const concepts: FocusPointInputConcept[] = Array.from({ length: 10 }, (_, i) => ({
      conceptId: `c${i}`,
      name: `概念${i}`,
      sourceIds: [`s${i}`],
    }));

    const result = computeFocusPoints(concepts, sources);
    expect(result.length).toBeLessThanOrEqual(3);
    expect(result.length).toBeGreaterThan(0);
  });

  it("gives high score to concept with title match", () => {
    const sources: FocusPointInputSource[] = [
      makeSource({ id: "s1", type: "slide", pageNumber: 3, title: "动态规划", text: "介绍动态规划的基本思想" }),
      makeSource({ id: "s2", type: "slide", pageNumber: 4, text: "递归与动态规划" }),
      makeSource({ id: "s3", type: "note", paragraphIndex: 0, text: "动态规划的核心是最优子结构。动态规划。动态规划。" }),
    ];
    const concepts: FocusPointInputConcept[] = [
      { conceptId: "c1", name: "动态规划", sourceIds: ["s1", "s2", "s3"] },
      { conceptId: "c2", name: "贪心算法", sourceIds: ["s2"] },
    ];

    const result = computeFocusPoints(concepts, sources);
    expect(result[0].conceptId).toBe("c1");
    expect(result[0].score).toBeGreaterThanOrEqual(50);
    expect(result[0].reasons.length).toBeGreaterThanOrEqual(2);
  });

  it("produces deterministic scores", () => {
    const sources: FocusPointInputSource[] = [
      makeSource({ id: "s1", type: "slide", pageNumber: 1, title: "回溯法" }),
      makeSource({ id: "s2", type: "note", paragraphIndex: 0, text: "回溯法用于求解排列问题。" }),
    ];
    const concepts: FocusPointInputConcept[] = [
      { conceptId: "c1", name: "回溯法", sourceIds: ["s1", "s2"] },
    ];

    const r1 = computeFocusPoints(concepts, sources);
    const r2 = computeFocusPoints(concepts, sources);
    expect(r1).toEqual(r2);
  });

  it("limits reasons to 3 per candidate", () => {
    const sources: FocusPointInputSource[] = [
      makeSource({ id: "s1", type: "slide", pageNumber: 1, title: "分治策略", text: "例题：归并排序" }),
      makeSource({ id: "s2", type: "slide", pageNumber: 2, text: "例：快速排序" }),
      makeSource({ id: "s3", type: "slide", pageNumber: 3, title: "分治策略" }),
      makeSource({ id: "s4", type: "note", paragraphIndex: 0, text: "分治。分治。分治。" }),
    ];
    const concepts: FocusPointInputConcept[] = [
      { conceptId: "c1", name: "分治策略", sourceIds: ["s1", "s2", "s3", "s4"] },
    ];

    const result = computeFocusPoints(concepts, sources);
    expect(result[0].reasons.length).toBeLessThanOrEqual(3);
  });

  it("always provides at least one reason", () => {
    const sources: FocusPointInputSource[] = [
      makeSource({ id: "s1", type: "slide", pageNumber: 5, text: "some text" }),
    ];
    const concepts: FocusPointInputConcept[] = [
      { conceptId: "c1", name: "X", sourceIds: ["s1"] },
    ];

    const result = computeFocusPoints(concepts, sources);
    expect(result[0].reasons.length).toBeGreaterThanOrEqual(1);
  });
});
