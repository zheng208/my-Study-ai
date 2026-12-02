"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BottomNav, StatusBar } from "@/components/chrome";
import {
  EvidenceDrawer,
  SourceTag,
  type EvidenceItem,
} from "@/components/evidence-drawer";
import { Icon } from "@/components/icons";
import type { MasteryState } from "@/lib/knowledge-types";
import type { TutorReport } from "@/lib/tutor/report";

const DEMO_EVIDENCE: Record<string, EvidenceItem> = {
  ppt18: {
    sourceId: "ppt18",
    type: "slide",
    location: "PPT 18",
    quote:
      "边界条件是状态转移的终止位置，必须在递推前明确；无后效性要求状态不依赖到达它的路径。",
    note: "课件原文 · 第 18 页",
  },
  note4: {
    sourceId: "note4",
    type: "note",
    location: "笔记 4",
    quote:
      "写状态转移时，我只关注当前状态怎么来，不关心未来怎么走。",
    note: "笔记原文 · 第 4 段",
  },
  note7: {
    sourceId: "note7",
    type: "note",
    location: "笔记 7",
    quote:
      "如果边界条件写错，后面的状态都会跟着错。",
    note: "笔记原文 · 第 7 段",
  },
};

const DEMO_REPORT: TutorReport = {
  status: {
    concepts: [
      { id: "demo-transition", name: "状态转移方程", state: "mastered", score: 82 },
      { id: "demo-boundary", name: "边界条件", state: "fuzzy", score: 52 },
      { id: "demo-no-aftereffect", name: "无后效性", state: "confused", score: 44 },
    ],
    weakestConceptId: "demo-no-aftereffect",
    summary:
      "你能解释问题如何拆分，但容易忽略子问题之间的依赖。",
  },
  actions: [
    {
      title: "回看 PPT 18 的无后效性反例",
      detail: "回到课件原文，标出无后效性与路径依赖的差别。",
      sourceIds: ["ppt18", "note4"],
      conceptId: "demo-no-aftereffect",
    },
    {
      title: "比较有依赖和无依赖的子问题",
      detail: "用两句话说明为什么状态不能依赖到达它的路径。",
      sourceIds: ["note4"],
      conceptId: "demo-no-aftereffect",
    },
    {
      title: "完成边界条件变式题",
      detail: "检查递推起点是否覆盖了所有终止情况。",
      sourceIds: ["ppt18"],
      conceptId: "demo-boundary",
    },
  ],
};

const STATE_META: Record<
  MasteryState,
  { label: string; stateClass: string; icon: "mastered" | "fuzzy" | "confused" }
> = {
  mastered: { label: "已掌握", stateClass: "known", icon: "mastered" },
  fuzzy: { label: "模糊", stateClass: "fuzzy", icon: "fuzzy" },
  confused: { label: "易混淆", stateClass: "confused", icon: "confused" },
  unlearned: { label: "未学习", stateClass: "new", icon: "fuzzy" },
};

export function ReportScreen({
  courseId,
  courseName,
  report,
  sourceMap,
}: {
  courseId: string;
  courseName: string;
  report: TutorReport | null;
  sourceMap: Record<string, EvidenceItem>;
}) {
  const router = useRouter();
  const isDemo = courseId === "demo";
  const effectiveReport = isDemo ? DEMO_REPORT : report;
  const effectiveSourceMap = isDemo ? DEMO_EVIDENCE : sourceMap;
  const [activeEvidence, setActiveEvidence] = useState<EvidenceItem | null>(
    null,
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [clearError, setClearError] = useState<string | null>(null);

  const concepts = effectiveReport?.status.concepts ?? [];
  const actions = effectiveReport?.actions ?? [];
  const weakestConceptId = effectiveReport?.status.weakestConceptId ?? "";
  const confusedCount = concepts.filter(
    (concept) => concept.state === "confused",
  ).length;
  const conceptNameById = new Map(
    concepts.map((concept) => [concept.id, concept.name]),
  );
  const statusRows = concepts.map((concept) => {
    const meta = STATE_META[concept.state];
    return {
      name: concept.name,
      label: meta.label,
      state: meta.stateClass,
      icon: meta.icon,
    };
  });
  const rounds = actions.map((action, index) => ({
    num: String(index + 1).padStart(2, "0"),
    action,
    concept: action.conceptId
      ? conceptNameById.get(action.conceptId)
      : undefined,
    sources: action.sourceIds
      .map((sourceId) => effectiveSourceMap[sourceId])
      .filter((source): source is EvidenceItem => Boolean(source)),
  }));

  async function handleClear() {
    setClearing(true);
    setClearError(null);

    try {
      if (courseId !== "demo") {
        const response = await fetch(`/api/courses/${courseId}`, {
          method: "DELETE",
        });

        if (!response.ok) {
          throw new Error("delete failed");
        }
      }

      router.push("/");
      router.refresh();
    } catch {
      setClearing(false);
      setClearError("清空失败，请重试。");
    }
  }

  return (
    <div className="screen">
      <StatusBar />
      <header className="appbar appbar--s05">
        <div className="appbar__lead">
          <Link
            aria-label="返回学习教练"
            className="icon-btn"
            href={`/course/${courseId}/tutor`}
          >
            <Icon name="back" />
          </Link>
          <span className="appbar__course">{courseName}</span>
          {isDemo ? <span className="tag-demo">合成演示数据</span> : null}
        </div>
        <button
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          aria-label="更多操作"
          className="icon-btn"
          onClick={() => setMenuOpen((open) => !open)}
          type="button"
        >
          <Icon name="more" />
        </button>
      </header>

      <main className="s05-main">
        {effectiveReport ? (
          <>
            <div className="s05-head">
              <h1 className="s05-title">本次复习完成</h1>
              <p className="s05-sub">
                你处理了 {concepts.length} 个概念，发现 {confusedCount} 个易混淆点。
              </p>
            </div>

            <section aria-label="掌握状态" className="status-section">
              <p className="section-label">掌握状态</p>
              <div className="status-panel">
                {statusRows.map((row) => (
                  <div className="status-row" key={row.name}>
                    <span
                      className={`status-row__icon status-row__icon--${row.state}`}
                    >
                      <Icon name={row.icon} size={18} />
                    </span>
                    <span className="status-row__name">{row.name}</span>
                    <span className={`m-tag m-tag--${row.state}`}>
                      {row.label}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            <section aria-label="关键发现" className="finding">
              <p className="section-label">关键发现</p>
              <p className="finding__text">
                {effectiveReport.status.summary}
              </p>
            </section>

            <section aria-label="下一轮复习" className="rounds">
              <p className="section-label">下一轮复习</p>
              <div className="round-panel">
                {rounds.map((round) => (
                  <article className="round" key={round.num}>
                    <div className="round__top">
                      <span className="round__num">{round.num}</span>
                      <p className="round__desc">{round.action.title}</p>
                    </div>
                    <p className="round__detail">{round.action.detail}</p>
                    <div className="round__meta">
                      {round.concept ? (
                        <span className="concept-chip">{round.concept}</span>
                      ) : null}
                      {round.sources.map((source) => (
                        <SourceTag
                          expanded={
                            activeEvidence?.sourceId === source.sourceId
                          }
                          item={source}
                          key={source.sourceId}
                          onClick={() => setActiveEvidence(source)}
                        />
                      ))}
                      <Link
                        className="round__go"
                        href={`/course/${courseId}/tutor?concept=${encodeURIComponent(
                          round.action.conceptId ?? weakestConceptId,
                        )}`}
                      >
                        开始
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          </>
        ) : (
          <section aria-label="暂无复习报告" className="finding">
            <p className="section-label">复习报告</p>
            <h1 className="s05-title">还没有复习报告</h1>
            <p className="s05-sub">
              完成一次学习教练复习后，这里会生成掌握状态、关键发现和下一轮动作。
            </p>
            <Link
              className="btn btn--primary btn--block"
              href={`/course/${courseId}/tutor`}
              style={{ marginTop: 20 }}
            >
              开始复习
            </Link>
          </section>
        )}
      </main>

      <div className="s05-actions">
        <Link className="btn btn--secondary" href={`/course/${courseId}`}>
          返回知识地图
        </Link>
        <Link
          className="btn btn--primary"
          href={
            weakestConceptId
              ? `/course/${courseId}/tutor?concept=${encodeURIComponent(
                  weakestConceptId,
                )}`
              : `/course/${courseId}/tutor`
          }
        >
          再复习一次
        </Link>
      </div>

      <BottomNav active="report" courseId={courseId} />

      {menuOpen ? (
        <>
          <button
            aria-label="关闭更多操作"
            className="menu-scrim"
            onClick={() => setMenuOpen(false)}
            type="button"
          />
          <div className="menu-pop" role="menu">
            <button
              className="menu-pop__item"
              onClick={() => {
                setMenuOpen(false);
                setDialogOpen(true);
              }}
              role="menuitem"
              type="button"
            >
              清空本次数据
            </button>
          </div>
        </>
      ) : null}

      {dialogOpen ? (
        <div className="dialog-layer">
          <button
            aria-label="关闭确认对话框"
            className="dialog-backdrop"
            onClick={() => setDialogOpen(false)}
            type="button"
          />
          <div
            aria-describedby="clear-dialog-desc"
            aria-labelledby="clear-dialog-title"
            aria-modal="true"
            className="dialog"
            role="alertdialog"
          >
            <h2 className="dialog__title" id="clear-dialog-title">
              清空本次数据？
            </h2>
            <p className="dialog__text" id="clear-dialog-desc">
              课程、概念、复习记录与报告将立即删除，无法恢复。
            </p>
            {clearError ? (
              <p className="field-error" role="alert">
                {clearError}
              </p>
            ) : null}
            <div className="dialog__actions">
              <button
                className="btn btn--danger"
                disabled={clearing}
                onClick={handleClear}
                type="button"
              >
                {clearing ? "正在清空…" : "确认清空"}
              </button>
              <button
                className="btn btn--secondary"
                disabled={clearing}
                onClick={() => setDialogOpen(false)}
                type="button"
              >
                取消
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <EvidenceDrawer
        items={activeEvidence ? [activeEvidence] : []}
        onClose={() => setActiveEvidence(null)}
        open={activeEvidence !== null}
      />
    </div>
  );
}
