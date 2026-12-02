import type { MasteryState } from "@/lib/knowledge-types";

export const MASTERY_LABELS: Record<MasteryState, string> = {
  unlearned: "未学习",
  fuzzy: "模糊",
  confused: "易混淆",
  mastered: "已掌握",
};

export type ReportConceptStatus = {
  id: string;
  name: string;
  state: MasteryState;
  score: number;
};

export type ReportAction = {
  title: string;
  detail: string;
  sourceIds: string[];
  conceptId?: string;
};

export type ReportSource = {
  id: string;
  location: string;
  quote: string;
};

export type TutorReport = {
  status: {
    concepts: ReportConceptStatus[];
    weakestConceptId: string;
    summary: string;
  };
  actions: ReportAction[];
};

export function buildTutorReport(input: {
  concepts: ReportConceptStatus[];
  weakestConceptId: string;
  weakestConceptName: string;
  weakestConceptState: MasteryState;
  sources: ReportSource[];
}): TutorReport {
  const sourceRefs =
    input.sources.length > 0
      ? input.sources
      : [
          {
            id: "",
            location: "课程材料",
            quote: "回到本课程的课件和笔记，重新核对这个概念。",
          },
        ];
  const primary = sourceRefs[0];
  const allSourceIds = sourceRefs
    .map((source) => source.id)
    .filter((sourceId) => sourceId.length > 0);

  const actions: ReportAction[] = [
    {
      title: "回看原始材料",
      detail: `回到 ${primary.location}，重读“${primary.quote.slice(0, 56)}${primary.quote.length > 56 ? "…" : ""}”，标出你上次回答遗漏的部分。`,
      sourceIds: primary.id ? [primary.id] : [],
      conceptId: input.weakestConceptId,
    },
    {
      title: "用自己的话复述",
      detail: `不看材料，用三句话解释“${input.weakestConceptName}”，再对照证据检查是否覆盖了关键条件。`,
      sourceIds: allSourceIds,
      conceptId: input.weakestConceptId,
    },
    {
      title: "完成一个变式题",
      detail: `围绕“${input.weakestConceptName}”做一道变式题，重点检查状态定义、边界条件和计算顺序。`,
      sourceIds: primary.id ? [primary.id] : [],
      conceptId: input.weakestConceptId,
    },
  ];

  return {
    status: {
      concepts: input.concepts,
      weakestConceptId: input.weakestConceptId,
      summary: `本次复习围绕“${input.weakestConceptName}”，当前判定为${MASTERY_LABELS[input.weakestConceptState]}。下一步先补最关键的一个缺口。`,
    },
    actions,
  };
}

export function parseTutorReport(
  statusJson: string,
  actionsJson: string,
): TutorReport | null {
  try {
    const status = JSON.parse(statusJson) as TutorReport["status"];
    const actions = JSON.parse(actionsJson) as ReportAction[];

    if (
      !status ||
      !Array.isArray(status.concepts) ||
      typeof status.weakestConceptId !== "string" ||
      typeof status.summary !== "string" ||
      !Array.isArray(actions)
    ) {
      return null;
    }

    return { status, actions };
  } catch {
    return null;
  }
}
