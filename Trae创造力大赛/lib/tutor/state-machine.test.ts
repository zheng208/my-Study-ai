import { describe, expect, it } from "vitest";
import {
  calculateMasteryObservation,
  classifyMastery,
  resolveTurnState,
  updateMasteryScore,
} from "./state-machine";

describe("resolveTurnState", () => {
  it("第一次正确答案直接进入揭示", () => {
    expect(resolveTurnState("correct", 1)).toEqual({
      state: "reveal",
      reveal: true,
    });
  });

  it("第一次错误只进入重试，不揭示答案", () => {
    expect(resolveTurnState("incorrect", 1)).toEqual({
      state: "awaiting_retry",
      reveal: false,
    });
  });

  it("第二次回答后必须进入揭示", () => {
    expect(resolveTurnState("incorrect", 2)).toEqual({
      state: "reveal",
      reveal: true,
    });
  });
});

describe("calculateMasteryObservation", () => {
  it("第一次正确且没有提示时得到满分观察值", () => {
    expect(calculateMasteryObservation("correct", 0, 1)).toBe(1);
  });

  it("第二次部分正确并有一次提示时扣除提示与尝试惩罚", () => {
    expect(calculateMasteryObservation("partial", 1, 2)).toBeCloseTo(0.38);
  });

  it("观察值不会低于 0", () => {
    expect(calculateMasteryObservation("incorrect", 3, 3)).toBe(0);
  });
});

describe("updateMasteryScore", () => {
  it("按 0.65 旧分数加 0.35 新观察值更新", () => {
    expect(updateMasteryScore(0.5, 0.8)).toBeCloseTo(0.605);
  });

  it("兼容 0—100 的旧分数输入", () => {
    expect(updateMasteryScore(50, 0.8)).toBeCloseTo(0.605);
  });
});

describe("classifyMastery", () => {
  it("存在概念混淆时优先标记为易混淆", () => {
    expect(classifyMastery(0.9, true)).toBe("confused");
  });

  it("按分数阈值分类", () => {
    expect(classifyMastery(0.8, false)).toBe("mastered");
    expect(classifyMastery(0.5, false)).toBe("fuzzy");
    expect(classifyMastery(0.2, false)).toBe("unlearned");
  });
});
