import type { KnowledgeFocusPoint } from "@/lib/knowledge-types";

export type FocusSource = {
  id: string;
  type: "slide" | "note";
  pageNumber: number | null;
  paragraphIndex: number | null;
  title: string | null;
  text: string;
};

export type FocusConcept = {
  id: string;
  name: string;
  sourceIds: string[];
};

function countOccurrences(text: string, term: string): number {
  const normalizedText = text.toLowerCase();
  const normalizedTerm = term.toLowerCase();

  if (!normalizedTerm) {
    return 0;
  }

  let count = 0;
  let index = 0;

  while (true) {
    const found = normalizedText.indexOf(normalizedTerm, index);

    if (found === -1) {
      break;
    }

    count += 1;
    index = found + normalizedTerm.length;
  }

  return count;
}

function levelForScore(score: number): KnowledgeFocusPoint["level"] {
  if (score >= 70) {
    return "high";
  }

  if (score >= 45) {
    return "medium";
  }

  return "low";
}

export function buildFocusPoints(
  concepts: FocusConcept[],
  sources: FocusSource[],
): KnowledgeFocusPoint[] {
  const sourceById = new Map(sources.map((source) => [source.id, source]));

  return concepts
    .map((concept) => {
      const linked = concept.sourceIds
        .map((sourceId) => sourceById.get(sourceId))
        .filter((source): source is FocusSource => Boolean(source));
      const pages = new Set(
        linked
          .filter(
            (source) => source.type === "slide" && source.pageNumber !== null,
          )
          .map((source) => source.pageNumber as number),
      );
      const paragraphs = new Set(
        linked
          .filter(
            (source) =>
              source.type === "note" && source.paragraphIndex !== null,
          )
          .map((source) => source.paragraphIndex as number),
      );
      const titleSource = linked.find(
        (source) =>
          source.type === "slide" &&
          (source.title?.includes(concept.name) ||
            source.text.trim().startsWith(concept.name)),
      );
      const repeatCount = linked.reduce(
        (total, source) =>
          total + countOccurrences(source.text, concept.name),
        0,
      );
      const exampleCount = linked.filter((source) =>
        /(例题|例子|题目|示例)/.test(source.text),
      ).length;

      let score = 0;
      const reasons: string[] = [];

      if (titleSource) {
        score += 35;
        reasons.push(
          `PPT 第 ${titleSource.pageNumber ?? "?"} 页作为标题出现`,
        );
      }

      if (pages.size + paragraphs.size >= 2) {
        score += 25;

        if (pages.size > 0 && paragraphs.size > 0) {
          reasons.push(
            `同时出现在 ${pages.size} 页课件和 ${paragraphs.size} 段笔记`,
          );
        } else if (pages.size > 1) {
          reasons.push(`出现在 ${pages.size} 个不同页码`);
        } else {
          reasons.push(`出现在 ${paragraphs.size} 个不同笔记段落`);
        }
      } else if (linked.length > 0) {
        score += 12;
      }

      if (repeatCount >= 2) {
        score += 20;
        reasons.push(`课程材料中重复出现 ${repeatCount} 次`);
      } else if (repeatCount > 0) {
        score += 10;
      }

      if (exampleCount >= 2) {
        score += 20;
        reasons.push(`关联 ${exampleCount} 个例题或示例`);
      } else if (exampleCount > 0) {
        score += 10;
        reasons.push(`关联 ${exampleCount} 个例题或示例`);
      }

      if (titleSource) {
        score += 10;
      }

      if (reasons.length < 2) {
        reasons.push("概念在课程材料中被明确讲到");
      }

      if (reasons.length < 2) {
        reasons.push("与当前课程的核心问题直接相关");
      }

      const normalizedScore = Math.min(100, Math.max(0, score));

      return {
        conceptId: concept.id,
        score: normalizedScore,
        level: levelForScore(normalizedScore),
        reasons: Array.from(new Set(reasons)).slice(0, 3),
      };
    })
    .sort((left, right) => right.score - left.score)
    .slice(0, 3);
}
