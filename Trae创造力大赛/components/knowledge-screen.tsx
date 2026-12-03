"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { BottomNav } from "./bottom-nav";
import { EvidenceDrawer, type EvidenceSource } from "./evidence-drawer";

type ConceptData = {
  id: string;
  name: string;
  summary: string;
  masteryState: "unlearned" | "fuzzy" | "confused" | "mastered";
  masteryScore: number;
  sources: EvidenceSource[];
};

type FocusPointData = {
  id: string;
  conceptId: string;
  conceptName: string;
  score: number;
  reasons: string[];
  sources: EvidenceSource[];
};

type QaSourceLabel = {
  sourceId: string;
  label: string;
  text: string;
  title: string | null;
  type: "slide" | "note";
  pageNumber: number | null;
  paragraphIndex: number | null;
};

type QaTurn = {
  id: string;
  question: string;
  answer: string;
  citations: string[];
  sourceLabels: QaSourceLabel[];
  coverage: "partial" | "none";
};

type Props = {
  data: {
    id: string;
    name: string;
    school: string | null;
    isDemo?: boolean;
    conceptCount: number;
    focusCount: number;
    concepts: ConceptData[];
    focusPoints: FocusPointData[];
  };
};

const STATE_LABEL: Record<ConceptData["masteryState"], string> = {
  unlearned: "未学",
  fuzzy: "模糊",
  confused: "易混",
  mastered: "已掌握",
};

const STATE_COLOR: Record<ConceptData["masteryState"], string> = {
  unlearned: "#89928f",
  fuzzy: "#A96B17",
  confused: "#B8443C",
  mastered: "#2F7A55",
};

function StarMap({
  concepts,
  onSelectConcept,
  selectedId,
}: {
  concepts: ConceptData[];
  onSelectConcept: (c: ConceptData) => void;
  selectedId: string | null;
}) {
  const positions = useMemo(() => {
    const n = Math.max(concepts.length, 1);
    const radius = n <= 3 ? 90 : n <= 5 ? 110 : 130;
    return concepts.map((c, i) => {
      const angle = (i / n) * Math.PI * 2 - Math.PI / 2;
      return {
        id: c.id,
        x: Math.cos(angle) * radius,
        y: Math.sin(angle) * radius,
        concept: c,
      };
    });
  }, [concepts]);

  const width = 320;
  const height = 320;
  const cx = width / 2;
  const cy = height / 2;

  return (
    <div
      className="w-full rounded-lg overflow-hidden relative"
      style={{ background: "#0B1220", height: 320 }}
      role="region"
      aria-label="知识星图"
    >
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        className="block mx-auto"
        style={{ display: "block", margin: "0 auto" }}
      >
        <circle cx={cx} cy={cy} r={60} fill="#15213A" />
        <circle cx={cx} cy={cy} r={40} fill="#0B1220" />
        <text
          x={cx}
          y={cy}
          fill="#DCE6FF"
          textAnchor="middle"
          fontSize="11"
          fontWeight="600"
        >
          课程
        </text>

        {positions.map((p) => (
          <line
            key={`line-${p.id}`}
            x1={cx}
            y1={cy}
            x2={cx + p.x}
            y2={cy + p.y}
            stroke="#3D5376"
            strokeWidth={1}
            strokeDasharray="2 3"
          />
        ))}

        {positions.map((p) => {
          const isSelected = selectedId === p.id;
          const color = STATE_COLOR[p.concept.masteryState];
          return (
            <g key={p.id}>
              <circle
                cx={cx + p.x}
                cy={cy + p.y}
                r={isSelected ? 10 : 7}
                fill={isSelected ? "#7E9CFF" : color}
                stroke={isSelected ? "#DCE6FF" : "transparent"}
                strokeWidth={isSelected ? 2 : 0}
              />
              <text
                x={cx + p.x}
                y={cy + p.y + 22}
                fill="#DCE6FF"
                textAnchor="middle"
                fontSize="10"
                fontWeight="500"
              >
                {p.concept.name}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="absolute inset-0 flex flex-col justify-center items-center pointer-events-none">
        {positions.map((p) => {
          const isSelected = selectedId === p.id;
          return (
            <button
              key={`btn-${p.id}`}
              type="button"
              onClick={() => onSelectConcept(p.concept)}
              aria-label={`选择概念 ${p.concept.name}`}
              aria-pressed={isSelected}
              className="absolute pointer-events-auto cursor-pointer"
              style={{
                left: `${cx + p.x}px`,
                top: `${cy + p.y}px`,
                transform: "translate(-50%, -50%)",
                width: 44,
                height: 44,
                borderRadius: 22,
                background: "transparent",
                border: isSelected
                  ? "2px solid #DCE6FF"
                  : "1px solid transparent",
                outline: "none",
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

function SourcePill({
  source,
  onClick,
}: {
  source: EvidenceSource;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-sm border border-line bg-surface-subtle px-2 py-1 font-mono text-xs text-ink-secondary hover:bg-accent-soft hover:text-accent transition-colors"
    >
      {source.type === "slide"
        ? `PPT ${source.pageNumber}`
        : `笔记 ${(source.paragraphIndex ?? 0) + 1}`}
    </button>
  );
}

function MasteryBadge({ state }: { state: ConceptData["masteryState"] }) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium"
      style={{ background: STATE_COLOR[state] + "1A", color: STATE_COLOR[state] }}
    >
      <span
        className="inline-block w-1.5 h-1.5 rounded-full"
        style={{ background: STATE_COLOR[state] }}
      />
      {STATE_LABEL[state]}
    </span>
  );
}

function QaHistoryItem({
  turn,
  onOpenSources,
}: {
  turn: QaTurn;
  onOpenSources: (sources: EvidenceSource[], label: string) => void;
}) {
  return (
    <div className="rounded-lg border border-line bg-surface-subtle p-3 space-y-2">
      <p className="text-sm text-ink font-medium">
        <span className="text-accent font-mono text-xs mr-1">Q</span>
        {turn.question}
      </p>
      <div className="text-sm leading-[22px] text-ink whitespace-pre-wrap">
        {turn.answer}
      </div>
      {turn.sourceLabels.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {turn.sourceLabels.map((s) => (
            <button
              type="button"
              key={s.sourceId}
              onClick={() =>
                onOpenSources(
                  [
                    {
                      type: s.type,
                      pageNumber: s.pageNumber,
                      paragraphIndex: s.paragraphIndex,
                      title: s.title,
                      text: s.text,
                    },
                  ],
                  s.label,
                )
              }
              className="rounded-sm border border-line bg-surface px-2 py-1 font-mono text-xs text-ink-secondary hover:bg-accent-soft hover:text-accent transition-colors"
            >
              {s.label}
            </button>
          ))}
        </div>
      )}
      {turn.coverage === "none" && turn.answer.includes("没有覆盖") && (
        <p className="text-xs text-warning pt-1">
          资料不足，回答可能不完整。
        </p>
      )}
    </div>
  );
}

export function KnowledgeScreen({ data }: Props) {
  const [view, setView] = useState<"starmap" | "list">("starmap");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerSources, setDrawerSources] = useState<EvidenceSource[]>([]);
  const [drawerLabel, setDrawerLabel] = useState("来源");
  const [selectedConceptId, setSelectedConceptId] = useState<string | null>(
    null,
  );

  const [qaOpen, setQaOpen] = useState(false);
  const [qaInput, setQaInput] = useState("");
  const [qaLoading, setQaLoading] = useState(false);
  const [qaHistory, setQaHistory] = useState<QaTurn[]>([]);
  const [qaError, setQaError] = useState<string | null>(null);

  const openDrawer = (sources: EvidenceSource[], label: string) => {
    setDrawerSources(sources);
    setDrawerLabel(label);
    setDrawerOpen(true);
  };

  const handleSelectConcept = (c: ConceptData) => {
    setSelectedConceptId(c.id);
    openDrawer(c.sources, c.name);
  };

  const submitQa = async () => {
    const q = qaInput.trim();
    if (q.length < 2) {
      setQaError("问题至少 2 个字符");
      return;
    }
    setQaError(null);
    setQaLoading(true);
    try {
      const res = await fetch(`/api/courses/${data.id}/qa`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ question: q }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { message?: string };
        throw new Error(err.message ?? `请求失败 ${res.status}`);
      }
      const body = (await res.json()) as {
        coverage: "partial" | "none";
        answer: string;
        citations: string[];
        sourceLabels: QaSourceLabel[];
      };
      setQaHistory((prev) => [
        {
          id: `${Date.now()}`,
          question: q,
          answer: body.answer,
          citations: body.citations,
          sourceLabels: body.sourceLabels,
          coverage: body.coverage,
        },
        ...prev,
      ]);
      setQaInput("");
    } catch (err) {
      setQaError(err instanceof Error ? err.message : "请求失败");
    } finally {
      setQaLoading(false);
    }
  };

  return (
    <main className="mx-auto min-h-dvh w-full max-w-[430px] pb-20">
      <header className="sticky top-0 z-20 border-b border-line bg-surface px-4 py-3">
        <div className="flex items-center justify-between">
          <Link className="text-sm text-ink-secondary" href="/">
            ‹ 返回
          </Link>
          <p className="font-mono text-xs text-ink-secondary truncate max-w-[200px]">
            {data.name}
          </p>
          <button
            type="button"
            className="text-sm text-ink-secondary hover:text-ink"
            onClick={() => {
              if (confirm("确认清空本次数据？返回首页。")) {
                fetch(`/api/courses/${data.id}`, {
                  method: "DELETE",
                  credentials: "include",
                }).then(() => {
                  window.location.href = "/";
                });
              }
            }}
          >
            清空
          </button>
        </div>
        <p className="mt-1 text-sm text-ink-secondary">
          {data.conceptCount} 个概念
          {data.focusCount > 0 && ` · ${data.focusCount} 个重点候选`}
          {data.isDemo && (
            <span className="ml-2 rounded-sm border border-warning/30 bg-warning/10 px-1.5 py-0.5 font-mono text-[10px] text-warning">
              合成演示数据
            </span>
          )}
        </p>
      </header>

      <div className="px-4 pt-4 space-y-4">
        {data.focusPoints.length > 0 && (
          <section aria-labelledby="focus-title">
            <div className="flex items-center justify-between mb-2">
              <h2 id="focus-title" className="text-[18px] leading-[28px] font-semibold">
                重点候选
              </h2>
              <span className="text-xs text-ink-secondary">
                复习优先级，非考试预测
              </span>
            </div>
            <ul className="space-y-2">
              {data.focusPoints.map((fp, idx) => (
                <li
                  key={fp.id}
                  className="rounded-lg border border-line bg-surface p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 flex-1 min-w-0">
                      <span className="font-mono text-xs text-highlight font-semibold">
                        #{idx + 1}
                      </span>
                      <h3 className="text-base font-semibold truncate">
                        {fp.conceptName}
                      </h3>
                    </div>
                    <span className="font-mono text-xs text-ink-secondary shrink-0">
                      优先 {fp.score}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center gap-2 text-xs text-ink-secondary">
                    {fp.reasons.map((r, i) => (
                      <span key={i}>{r}</span>
                    ))}
                  </div>
                  {fp.sources.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {fp.sources.slice(0, 3).map((s, i) => (
                        <SourcePill
                          key={`fp-${fp.id}-${i}`}
                          source={s}
                          onClick={() => openDrawer([s], fp.conceptName)}
                        />
                      ))}
                    </div>
                  )}
                  <div className="mt-3 flex gap-2">
                    <Link
                      href={`/course/${data.id}/tutor?concept=${fp.conceptId}`}
                      className="flex h-9 flex-1 items-center justify-center rounded bg-accent text-sm font-medium text-white"
                    >
                      开始复习
                    </Link>
                    <button
                      type="button"
                      onClick={() => openDrawer(fp.sources, fp.conceptName)}
                      className="flex h-9 flex-1 items-center justify-center rounded border border-line text-sm font-medium"
                    >
                      查看证据 ({fp.sources.length})
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section>
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-[18px] leading-[28px] font-semibold">知识地图</h2>
            <div className="flex items-center gap-1 text-xs">
              <button
                type="button"
                onClick={() => setView("starmap")}
                className={`px-2 py-1 rounded ${
                  view === "starmap"
                    ? "bg-accent text-white"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                星图
              </button>
              <button
                type="button"
                onClick={() => setView("list")}
                className={`px-2 py-1 rounded ${
                  view === "list"
                    ? "bg-accent text-white"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                列表
              </button>
            </div>
          </div>

          {view === "starmap" ? (
            data.concepts.length > 0 ? (
              <StarMap
                concepts={data.concepts}
                onSelectConcept={handleSelectConcept}
                selectedId={selectedConceptId}
              />
            ) : (
              <p className="text-sm text-ink-secondary text-center py-8">
                暂无概念
              </p>
            )
          ) : (
            <ul className="space-y-2">
              {data.concepts.map((c) => (
                <li
                  key={c.id}
                  className="rounded-lg border border-line bg-surface p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-base font-semibold flex-1">
                      {c.name}
                    </h3>
                    <MasteryBadge state={c.masteryState} />
                  </div>
                  <p className="mt-1 text-sm leading-[22px] text-ink-secondary">
                    {c.summary}
                  </p>
                  {c.sources.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {c.sources.slice(0, 4).map((s, i) => (
                        <SourcePill
                          key={`${c.id}-${i}`}
                          source={s}
                          onClick={() => openDrawer([s], c.name)}
                        />
                      ))}
                      {c.sources.length > 4 && (
                        <button
                          type="button"
                          onClick={() => openDrawer(c.sources, c.name)}
                          className="text-xs text-accent hover:underline"
                        >
                          全部 {c.sources.length}
                        </button>
                      )}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => openDrawer(c.sources, c.name)}
                    className="mt-2 text-xs text-accent hover:underline"
                  >
                    查看全部证据 →
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-lg border border-line bg-surface p-4">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-[18px] leading-[28px] font-semibold">
              问这门课
            </h2>
            {qaHistory.length > 0 && (
              <span className="text-xs text-ink-secondary">
                {qaHistory.length} 条
              </span>
            )}
          </div>
          <p className="text-sm text-ink-secondary mb-3">
            就课件和笔记中的内容提问，回答会带来源引用。
          </p>

          {!qaOpen ? (
            <button
              type="button"
              onClick={() => setQaOpen(true)}
              className="flex h-12 items-center justify-center rounded bg-accent text-base font-medium text-white w-full"
            >
              {qaHistory.length > 0 ? "继续提问" : "打开问答面板"}
            </button>
          ) : (
            <div className="space-y-3">
              <textarea
                value={qaInput}
                onChange={(e) => {
                  setQaInput(e.target.value);
                  if (qaError) setQaError(null);
                }}
                placeholder="例如：动态规划和分治的区别是什么？"
                rows={2}
                className="w-full rounded border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-secondary/60 resize-none focus:border-accent focus:outline-none"
                maxLength={500}
                aria-label="提问内容"
              />
              <div className="flex items-center gap-2">
                <span className="text-xs text-ink-secondary font-mono">
                  {qaInput.length}/500
                </span>
                <div className="flex-1" />
                <button
                  type="button"
                  onClick={() => {
                    setQaOpen(false);
                    setQaInput("");
                    setQaError(null);
                  }}
                  className="h-9 px-3 rounded border border-line text-sm text-ink-secondary"
                >
                  收起
                </button>
                <button
                  type="button"
                  onClick={submitQa}
                  disabled={qaLoading || qaInput.trim().length < 2}
                  className="h-9 px-4 rounded bg-accent text-sm font-medium text-white disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {qaLoading ? "思考中…" : "提问"}
                </button>
              </div>
              {qaError && (
                <p className="text-xs text-danger" role="alert">
                  {qaError}
                </p>
              )}

              {qaHistory.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-line">
                  {qaHistory.map((turn) => (
                    <QaHistoryItem
                      key={turn.id}
                      turn={turn}
                      onOpenSources={openDrawer}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      <EvidenceDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        sources={drawerSources}
        label={drawerLabel}
      />

      <BottomNav courseId={data.id} />
    </main>
  );
}
