"use client";

import Link from "next/link";
import { useState, type CSSProperties } from "react";
import { BottomNav, BrandBar, StatusBar } from "@/components/chrome";
import {
  EvidenceDrawer,
  SourceTag,
  type EvidenceItem,
} from "@/components/evidence-drawer";
import { Icon } from "@/components/icons";
import { QaPanel } from "@/components/qa-panel";
import type {
  KnowledgeConcept,
  KnowledgeCourse,
  KnowledgeSource,
  MasteryState,
} from "@/lib/knowledge-types";

const NODE_POSITIONS = [
  { x: 24, y: 26 },
  { x: 76, y: 24 },
  { x: 84, y: 58 },
  { x: 64, y: 82 },
  { x: 28, y: 78 },
  { x: 14, y: 54 },
  { x: 50, y: 14 },
  { x: 50, y: 88 },
];

const MASTERY_LABELS: Record<MasteryState, string> = {
  unlearned: "未学习",
  fuzzy: "模糊",
  confused: "易混淆",
  mastered: "已掌握",
};

const MASTERY_TAG_CLASS: Record<MasteryState, string> = {
  unlearned: "mastery-tag--new",
  fuzzy: "mastery-tag--fuzzy",
  confused: "mastery-tag--confused",
  mastered: "mastery-tag--known",
};

function nodeStateClass(state: MasteryState): string {
  if (state === "mastered") {
    return "map-node--mastered";
  }

  if (state === "fuzzy") {
    return "map-node--fuzzy";
  }

  if (state === "confused") {
    return "map-node--confused";
  }

  return "map-node--new";
}

function statusClass(state: MasteryState): string {
  if (state === "mastered") {
    return "map-node__status map-node__status--success";
  }

  if (state === "fuzzy" || state === "confused") {
    return "map-node__status map-node__status--warn";
  }

  return "map-node__status";
}

function toEvidence(source: KnowledgeSource): EvidenceItem {
  return {
    sourceId: source.id,
    type: source.type,
    location: source.location,
    quote: source.quote,
    note: source.note,
  };
}

export function KnowledgeScreen({ course }: { course: KnowledgeCourse }) {
  const [view, setView] = useState<"map" | "list">("map");
  const [selectedId, setSelectedId] = useState(course.concepts[0]?.id ?? "");
  const [drawerItems, setDrawerItems] = useState<EvidenceItem[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const selectedConcept =
    course.concepts.find((concept) => concept.id === selectedId) ??
    course.concepts[0];

  const listConcepts = [...course.concepts].sort(
    (left, right) => right.masteryScore - left.masteryScore,
  );
  const focusPoints = course.focusPoints ?? [];

  function openSource(source: KnowledgeSource) {
    setDrawerItems([toEvidence(source)]);
    setDrawerOpen(true);
  }

  return (
    <div className="screen">
      <StatusBar />
      <BrandBar />

      <main className="s03-main">
        <div className="s03-head">
          <div className="s03-head__text">
            <h1 className="s03-course">{course.name}</h1>
            <p className="s03-meta">{course.meta}</p>
          </div>
          <div aria-label="视图切换" className="view-switch" role="group">
            <button
              aria-pressed={view === "map"}
              className={`view-switch__btn${view === "map" ? " is-active" : ""}`}
              onClick={() => setView("map")}
              type="button"
            >
              <Icon name="map" size={15} />
              星图
            </button>
            <button
              aria-pressed={view === "list"}
              className={`view-switch__btn${view === "list" ? " is-active" : ""}`}
              onClick={() => setView("list")}
              type="button"
            >
              <Icon name="report" size={15} />
              列表
            </button>
          </div>
        </div>

        {course.concepts.length === 0 ? (
          <div className="s03-view">
            <p className="s03-meta" style={{ marginTop: 24 }}>
              这门课程还没有生成概念。
            </p>
            <Link
              className="btn btn--primary btn--block"
              href="/create"
              style={{ marginTop: 16 }}
            >
              创建新课程
            </Link>
          </div>
        ) : view === "map" ? (
          <>
            <div aria-label="知识星图" className="star-map" role="group">
              <span className="map-hint">点击概念查看详情</span>
              <div className="map-canvas">
                <svg
                  aria-hidden="true"
                  className="map-lines"
                  preserveAspectRatio="none"
                  viewBox="0 0 100 100"
                >
                  {course.concepts.map((concept, index) => {
                    const position =
                      NODE_POSITIONS[index % NODE_POSITIONS.length];
                    return (
                      <path
                        className={
                          concept.id === selectedConcept?.id
                            ? "is-evidence"
                            : undefined
                        }
                        d={`M50 50 L${position.x} ${position.y}`}
                        key={concept.id}
                      />
                    );
                  })}
                </svg>

                <div
                  className="map-hub"
                  style={{ left: "50%", top: "50%" }}
                >
                  <span className="map-hub__ring" />
                  <span className="map-hub__core" />
                  <span className="map-hub__label">
                    {course.name}
                    <span>{course.concepts.length} 个概念</span>
                  </span>
                </div>

                {course.concepts.map((concept, index) => {
                  const position =
                    NODE_POSITIONS[index % NODE_POSITIONS.length];
                  const isSelected = concept.id === selectedConcept?.id;
                  const size = index < 3 ? 44 : 34;

                  return (
                    <button
                      aria-label={`${concept.name}，${MASTERY_LABELS[concept.masteryState]}`}
                      aria-pressed={isSelected}
                      className={`map-node ${nodeStateClass(concept.masteryState)} ${
                        isSelected ? "is-selected depth-front" : "depth-mid"
                      }`}
                      key={concept.id}
                      onClick={() => setSelectedId(concept.id)}
                      style={
                        {
                          left: `${position.x}%`,
                          top: `${position.y}%`,
                          "--node-size": `${size}px`,
                        } as CSSProperties
                      }
                      type="button"
                    >
                      <span className="map-node__dot" />
                      <span className="map-node__label">
                        <span className="map-node__name">{concept.name}</span>
                        <span className={statusClass(concept.masteryState)}>
                          {MASTERY_LABELS[concept.masteryState]}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {selectedConcept ? (
              <section aria-label="概念详情" className="concept-panel">
                <div className="concept-panel__head">
                  <h2 className="concept-panel__title">
                    {selectedConcept.name}
                  </h2>
                  <div className="concept-panel__facts">
                    <span
                      className={`mastery-tag ${MASTERY_TAG_CLASS[selectedConcept.masteryState]}`}
                    >
                      {MASTERY_LABELS[selectedConcept.masteryState]}
                    </span>
                    <span className="focus-score">
                      <strong>{selectedConcept.masteryScore}</strong> 重点
                    </span>
                  </div>
                </div>
                <p className="concept-panel__reason">
                  {selectedConcept.summary}
                </p>
                <p className="concept-panel__relation">
                  <span className="rel-key">来源</span>
                  <span>
                    {selectedConcept.sources.length > 0
                      ? `来自 ${selectedConcept.sources.length} 处课程材料，点击来源可查看原文。`
                      : "当前概念还没有关联来源。"}
                  </span>
                </p>
                <div className="concept-panel__sources sources">
                  {selectedConcept.sources.map((source) => (
                    <SourceTag
                      expanded={
                        drawerOpen && drawerItems[0]?.sourceId === source.id
                      }
                      item={toEvidence(source)}
                      key={source.id}
                      onClick={() => openSource(source)}
                    />
                  ))}
                </div>
                <Link
                  className="btn btn--primary btn--block"
                  href={`/course/${course.id}/tutor?concept=${encodeURIComponent(selectedConcept.id)}`}
                >
                  开始复习
                  <Icon className="btn__arrow" name="arrow" size={18} />
                </Link>
              </section>
            ) : null}
          </>
        ) : (
          <div className="s03-list">
            <div className="list-meta">
              <span>{course.concepts.length} 个概念</span>
              <span>按重点排序</span>
            </div>
            <div className="list-panel">
              {listConcepts.map((concept: KnowledgeConcept) => (
                <button
                  className="list-row"
                  key={concept.id}
                  onClick={() => {
                    setSelectedId(concept.id);
                    setView("map");
                  }}
                  type="button"
                >
                  <span>
                    <span className="list-row__name">{concept.name}</span>
                    <span className="list-row__meta">
                      {concept.sources.length} 处来源 · {concept.summary}
                    </span>
                  </span>
                  <span className="list-row__side">
                    <span
                      className={`mastery-tag ${MASTERY_TAG_CLASS[concept.masteryState]}`}
                    >
                      {MASTERY_LABELS[concept.masteryState]}
                    </span>
                    <span className="focus-score">
                      <strong>{concept.masteryScore}</strong> 重点
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {focusPoints.length > 0 ? (
          <section aria-label="重点候选" className="focus-section">
            <div className="focus-section__head">
              <p className="section-label">重点候选</p>
              <span className="focus-section__hint">
                按复习优先级排序，不代表考试预测
              </span>
            </div>
            <div className="focus-list">
              {focusPoints.map((focusPoint, index) => {
                const concept = course.concepts.find(
                  (item) => item.id === focusPoint.conceptId,
                );

                if (!concept) {
                  return null;
                }

                return (
                  <article className="focus-card" key={focusPoint.conceptId}>
                    <div className="focus-card__top">
                      <span className="focus-card__rank">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <span className="focus-card__score">
                        {focusPoint.score}
                        <span> 重点</span>
                      </span>
                    </div>
                    <h3 className="focus-card__name">{concept.name}</h3>
                    <ul className="focus-card__reasons">
                      {focusPoint.reasons.map((reason) => (
                        <li key={reason}>{reason}</li>
                      ))}
                    </ul>
                    <Link
                      className="focus-card__link"
                      href={`/course/${course.id}/tutor?concept=${encodeURIComponent(
                        concept.id,
                      )}`}
                    >
                      复习这个重点
                      <Icon name="arrow" size={14} />
                    </Link>
                  </article>
                );
              })}
            </div>
          </section>
        ) : null}

        {course.concepts.length > 0 ? (
          <QaPanel concepts={course.concepts} courseId={course.id} />
        ) : null}
      </main>

      <BottomNav active="map" courseId={course.id} />

      <EvidenceDrawer
        items={drawerItems}
        onClose={() => setDrawerOpen(false)}
        open={drawerOpen}
      />
    </div>
  );
}
