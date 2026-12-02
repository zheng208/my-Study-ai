import type { KnowledgeCourse } from "@/lib/knowledge-types";

export const DEMO_COURSE: KnowledgeCourse = {
  id: "demo",
  name: "数据结构与算法",
  meta: "6 个概念 · 3 个重点候选",
  concepts: [
    {
      id: "demo-optimal-substructure",
      name: "最优子结构",
      summary: "大问题的最优解可以由子问题的最优解组合得到。",
      masteryState: "fuzzy",
      masteryScore: 86,
      sources: [
        {
          id: "ppt12",
          type: "slide",
          location: "PPT 12",
          quote:
            "如果一个问题的最优解包含其子问题的最优解，就称该问题具有最优子结构。",
          note: "课件原文 · 第 12 页",
        },
        {
          id: "note4",
          type: "note",
          location: "笔记 4",
          quote:
            "动态规划先从最小的子问题开始，再逐步组合成原问题的解。",
          note: "笔记原文 · 第 4 段",
        },
      ],
    },
    {
      id: "demo-no-aftereffect",
      name: "无后效性",
      summary: "状态一旦确定，后续决策不再依赖之前的状态。",
      masteryState: "confused",
      masteryScore: 74,
      sources: [
        {
          id: "ppt12",
          type: "slide",
          location: "PPT 12",
          quote:
            "无后效性是指某阶段状态一旦确定，就不受这个状态以后决策的影响。",
          note: "课件原文 · 第 12 页",
        },
        {
          id: "note4",
          type: "note",
          location: "笔记 4",
          quote:
            "写状态转移时，我只关注当前状态怎么来，不关心未来怎么走。",
          note: "笔记原文 · 第 4 段",
        },
      ],
    },
    {
      id: "demo-transition",
      name: "状态转移方程",
      summary: "用递推关系描述状态之间如何转移。",
      masteryState: "mastered",
      masteryScore: 62,
      sources: [
        {
          id: "ppt18",
          type: "slide",
          location: "PPT 18",
          quote:
            "状态转移方程把当前状态与更小的子问题状态连接起来。",
          note: "课件原文 · 第 18 页",
        },
      ],
    },
    {
      id: "demo-boundary",
      name: "边界条件",
      summary: "确定递推的起点，避免无限递归。",
      masteryState: "fuzzy",
      masteryScore: 52,
      sources: [
        {
          id: "ppt18",
          type: "slide",
          location: "PPT 18",
          quote:
            "边界条件是状态转移的终止位置，必须在递推前明确。",
          note: "课件原文 · 第 18 页",
        },
        {
          id: "note7",
          type: "note",
          location: "笔记 7",
          quote:
            "如果边界条件写错，后面的状态都会跟着错。",
          note: "笔记原文 · 第 7 段",
        },
      ],
    },
    {
      id: "demo-memo",
      name: "记忆化搜索",
      summary: "缓存已经计算过的子问题结果。",
      masteryState: "unlearned",
      masteryScore: 0,
      sources: [
        {
          id: "ppt14",
          type: "slide",
          location: "PPT 14",
          quote:
            "记忆化搜索用缓存避免重复计算相同的子问题。",
          note: "课件原文 · 第 14 页",
        },
      ],
    },
    {
      id: "demo-overlap",
      name: "重叠子问题",
      summary: "不同路径会反复求解相同的子问题。",
      masteryState: "unlearned",
      masteryScore: 0,
      sources: [
        {
          id: "note2",
          type: "note",
          location: "笔记 2",
          quote:
            "递归树里出现重复节点，说明子问题被重复计算了。",
          note: "笔记原文 · 第 2 段",
        },
      ],
    },
  ],
  focusPoints: [
    {
      conceptId: "demo-optimal-substructure",
      score: 86,
      level: "high",
      reasons: [
        "PPT 第 12 页作为独立标题出现",
        "笔记中重复出现 3 次",
        "关联 2 个例题",
      ],
    },
    {
      conceptId: "demo-no-aftereffect",
      score: 74,
      level: "high",
      reasons: [
        "同时出现在 1 页课件和 1 段笔记",
        "课程材料中重复出现 2 次",
        "与状态转移方程直接相关",
      ],
    },
    {
      conceptId: "demo-transition",
      score: 62,
      level: "medium",
      reasons: [
        "PPT 第 18 页作为标题出现",
        "关联 1 个例题",
      ],
    },
  ],
};
