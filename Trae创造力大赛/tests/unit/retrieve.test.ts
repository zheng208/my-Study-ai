import { describe, it, expect } from "vitest";
import {
  retrieveTopSources,
  buildRetrievedContext,
  type RetrievedSource,
} from "@/lib/retrieval/retrieve";

function makeSource(overrides: {
  id?: string;
  type?: "slide" | "note";
  pageNumber?: number | null;
  paragraphIndex?: number | null;
  title?: string | null;
  text: string;
}) {
  return {
    id: overrides.id ?? "s1",
    type: overrides.type ?? "slide",
    pageNumber: overrides.pageNumber ?? null,
    paragraphIndex: overrides.paragraphIndex ?? null,
    title: overrides.title ?? null,
    text: overrides.text,
  };
}

describe("retrieveTopSources", () => {
  it("returns empty for empty sources", () => {
    expect(retrieveTopSources("hello", [])).toEqual([]);
  });

  it("returns empty for empty query", () => {
    expect(
      retrieveTopSources("", [makeSource({ text: "hello" })]),
    ).toEqual([]);
  });

  it("ranks sources by keyword match density", () => {
    const sources = [
      makeSource({ id: "s1", text: "动态规划 核心思想 动态规划 最优子结构" }),
      makeSource({ id: "s2", text: "完全不相关的内容 about cats and dogs" }),
      makeSource({ id: "s3", text: "递归和分治的区别" }),
    ];

    const result = retrieveTopSources("动态规划", sources, 5);
    expect(result[0].sourceId).toBe("s1");
    expect(result.every((r) => r.score > 0)).toBe(true);
    const scores = result.map((r) => r.score);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
  });

  it("respects limit parameter", () => {
    const sources = Array.from({ length: 20 }, (_, i) =>
      makeSource({ id: `s${i}`, text: `动态规划相关内容 动态规划 动态规划 page ${i}` }),
    );
    const result = retrieveTopSources("动态规划", sources, 3);
    expect(result.length).toBeLessThanOrEqual(3);
  });

  it("includes title in scoring", () => {
    const sources = [
      makeSource({ id: "s1", title: "动态规划", text: "brief text with no match" }),
      makeSource({ id: "s2", title: null, text: "brief text with no match either" }),
    ];

    const result = retrieveTopSources("动态规划", sources, 2);
    expect(result.length).toBeGreaterThanOrEqual(1);
    expect(result[0].sourceId).toBe("s1");
    expect(result[0].score).toBeGreaterThan(0);
  });

  it("filters low-score results via cutoff", () => {
    const sources = [
      makeSource({ id: "s1", text: "动态规划 动态规划" }),
      makeSource({ id: "s2", text: "completely unrelated content with zero overlap" }),
    ];
    const result = retrieveTopSources("动态规划", sources, 2);
    expect(result.some((r) => r.sourceId === "s2")).toBe(false);
  });
});

describe("buildRetrievedContext", () => {
  it("returns empty string for empty input", () => {
    expect(buildRetrievedContext([])).toBe("");
  });

  it("formats slide sources with PPT label", () => {
    const sources: RetrievedSource[] = [
      {
        sourceId: "abc",
        type: "slide",
        pageNumber: 7,
        paragraphIndex: null,
        title: "动态规划",
        text: "核心思想",
        score: 0.9,
      },
    ];
    const ctx = buildRetrievedContext(sources);
    expect(ctx).toContain("PPT 7");
    expect(ctx).toContain("动态规划");
    expect(ctx).toContain("abc");
  });

  it("formats note sources with 笔记 label", () => {
    const sources: RetrievedSource[] = [
      {
        sourceId: "n1",
        type: "note",
        pageNumber: null,
        paragraphIndex: 3,
        title: null,
        text: "我的笔记",
        score: 0.8,
      },
    ];
    const ctx = buildRetrievedContext(sources);
    expect(ctx).toContain("笔记 4");
  });
});
