"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BottomNav, CourseBar, StatusBar } from "@/components/chrome";
import {
  EvidenceDrawer,
  SourceTag,
  type EvidenceItem,
} from "@/components/evidence-drawer";
import { Icon } from "@/components/icons";
import type { MasteryState } from "@/lib/knowledge-types";
import type {
  TutorDiagnosisPayload,
  TutorSessionPayload,
  TutorSource,
} from "@/lib/tutor/types";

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

const RESULT_LABELS = {
  correct: "回答正确",
  partial: "部分正确",
  incorrect: "需要再想",
} as const;

const RESULT_CLASSES = {
  correct: "result-tag--correct",
  partial: "result-tag--partial",
  incorrect: "result-tag--incorrect",
} as const;

const DEMO_EXPLANATION =
  "无后效性要求状态一旦确定，后续决策只依赖当前状态，不依赖到达它的路径。这样同一个状态才能复用同一套后续最优解，状态转移方程也才能只由当前状态和更小的子问题决定。";

const DEMO_QUESTION =
  "为什么状态定义要保证无后效性？请结合一个子问题依赖的例子说明。";

function toEvidence(source: TutorSource): EvidenceItem {
  return {
    sourceId: source.id,
    type: source.type,
    location: source.location,
    quote: source.quote,
    note: source.note,
  };
}

export function TutorScreen({
  courseId,
  courseName,
  concept,
  sources,
  demo = false,
}: {
  courseId: string;
  courseName: string;
  concept: {
    id: string;
    name: string;
    summary: string;
    masteryState: MasteryState;
  };
  sources: EvidenceItem[];
  demo?: boolean;
}) {
  const router = useRouter();
  const startedKey = useRef<string | null>(null);
  const [session, setSession] = useState<TutorSessionPayload | null>(null);
  const [loading, setLoading] = useState(!demo);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [answer, setAnswer] = useState("");
  const [draft, setDraft] = useState("");
  const [diagnosis, setDiagnosis] = useState<TutorDiagnosisPayload | null>(
    null,
  );
  const [emptyPrompt, setEmptyPrompt] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [activeEvidence, setActiveEvidence] = useState<EvidenceItem | null>(
    null,
  );

  useEffect(() => {
    const key = `${courseId}:${concept.id}:${demo}:${reloadKey}`;

    if (startedKey.current === key) {
      return;
    }

    startedKey.current = key;
    let cancelled = false;

    async function start() {
      setLoading(true);
      setLoadError(null);
      setSession(null);
      setDiagnosis(null);
      setEmptyPrompt(false);
      setAnswer("");
      setDraft("");
      setActionError(null);

      if (demo) {
        setSession({
          sessionId: "demo",
          state: "awaiting_answer",
          attempt: 0,
          hintLevel: 0,
          concept,
          question: DEMO_QUESTION,
          sources: sources.map((source) => ({
            id: source.sourceId,
            type: source.type,
            location: source.location,
            quote: source.quote,
            note: source.note,
          })),
        });
        setLoading(false);
        return;
      }

      try {
        const response = await fetch("/api/tutor", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ courseId, conceptId: concept.id }),
        });
        const data = (await response.json()) as TutorSessionPayload & {
          message?: string;
        };

        if (!response.ok) {
          throw new Error(data.message ?? "无法开始复习，请重试");
        }

        if (!cancelled) {
          setSession(data);
        }
      } catch (error) {
        if (!cancelled) {
          setLoadError(
            error instanceof Error ? error.message : "无法开始复习，请重试",
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void start();

    return () => {
      cancelled = true;
    };
  }, [courseId, concept, demo, reloadKey, sources]);

  async function handleSubmit() {
    const submitted = draft.trim();

    if (!submitted) {
      setEmptyPrompt(true);
      setActionError(null);
      return;
    }

    setEmptyPrompt(false);
    setSubmitting(true);
    setActionError(null);

    try {
      if (demo) {
        const nextDiagnosis: TutorDiagnosisPayload = diagnosis
          ? {
              result: "partial",
              covered: ["你意识到后续决策只依赖当前状态。"],
              missing: ["还需要说明同一状态为什么能复用相同的后续最优解。"],
              misconceptions: ["把“不依赖路径”理解成了“可以忽略历史信息”"],
              message: DEMO_EXPLANATION,
              explanation: DEMO_EXPLANATION,
              reveal: true,
              state: "reveal",
              attempt: 2,
              hintLevel: 1,
              sources: session?.sources ?? [],
            }
          : {
              result: "partial",
              covered: ["你提到后续决策只依赖当前状态。"],
              missing: ["没有说明同一状态为什么可以复用相同的后续最优解。"],
              misconceptions: [],
              message:
                "再想一步：如果子问题之间互相依赖，之前保存的最优值还够用吗？",
              explanation: null,
              reveal: false,
              state: "awaiting_retry",
              attempt: 1,
              hintLevel: 1,
              sources: session?.sources ?? [],
            };

        setAnswer(submitted);
        setDraft("");
        setDiagnosis(nextDiagnosis);
        return;
      }

      if (!session) {
        throw new Error("复习会话不存在，请重新加载");
      }

      const response = await fetch(`/api/tutor/${session.sessionId}/turn`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          turnId: crypto.randomUUID(),
          answer: submitted,
        }),
      });
      const data = (await response.json()) as TutorDiagnosisPayload & {
        message?: string;
      };

      if (!response.ok) {
        throw new Error(data.message ?? "提交失败，请重试");
      }

      setAnswer(submitted);
      setDraft("");
      setDiagnosis(data);
      setSession((current) =>
        current
          ? {
              ...current,
              state: data.state,
              attempt: data.attempt,
              hintLevel: data.hintLevel,
            }
          : current,
      );
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "提交失败，请重试",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleFinish() {
    if (finishing) {
      return;
    }

    if (demo) {
      router.push(`/course/${courseId}/report`);
      return;
    }

    if (!session) {
      setActionError("复习会话不存在，请重新加载");
      return;
    }

    setFinishing(true);
    setActionError(null);

    try {
      const response = await fetch(
        `/api/tutor/${session.sessionId}/finish`,
        {
          method: "POST",
        },
      );
      const data = (await response.json()) as {
        reportId?: string;
        message?: string;
      };

      if (!response.ok) {
        throw new Error(data.message ?? "保存复习报告失败，请重试");
      }

      router.push(`/course/${courseId}/report`);
      router.refresh();
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "保存复习报告失败，请重试",
      );
      setFinishing(false);
    }
  }

  const currentSources: EvidenceItem[] =
    diagnosis?.sources.map(toEvidence) ??
    session?.sources.map(toEvidence) ??
    sources;
  const meta = loading
    ? "正在准备问题"
    : loadError
      ? "加载失败"
      : diagnosis
        ? `第 ${diagnosis.attempt} 次回答 · 提示 ${diagnosis.hintLevel} 级`
        : emptyPrompt
          ? "等待补充回答"
          : "等待你的回答";
  const showComposer = !loading && !loadError && session && !diagnosis?.reveal;

  return (
    <div className="screen">
      <StatusBar />
      <CourseBar
        active="tutor"
        backHref={`/course/${courseId}`}
        courseId={courseId}
        title={courseName}
      />

      <main className="s04-main">
        <header className="s04-head">
          <div className="s04-title-row">
            <h1 className="s04-title">{concept.name}</h1>
            <span
              className={`mastery-tag ${MASTERY_TAG_CLASS[concept.masteryState]}`}
            >
              {MASTERY_LABELS[concept.masteryState]}
            </span>
          </div>
          <p className="s04-meta">{meta}</p>
        </header>

        {loading ? (
          <section aria-label="问题" className="q-block">
            <p className="block-label">问题</p>
            <p className="q__text">正在根据课程材料准备问题…</p>
          </section>
        ) : null}

        {loadError ? (
          <section aria-label="加载失败" className="q-block">
            <p className="block-label">加载失败</p>
            <p className="q__text">{loadError}</p>
            <button
              className="btn btn--secondary"
              onClick={() => setReloadKey((key) => key + 1)}
              style={{ marginTop: 12 }}
              type="button"
            >
              重新加载
            </button>
          </section>
        ) : null}

        {session && !loadError ? (
          <>
            <section aria-label="问题" className="q-block">
              <p className="block-label">问题</p>
              <p className="q__text">{session.question}</p>
            </section>

            {answer ? (
              <section aria-label="你的回答" className="answer-block">
                <p className="block-label">你的回答</p>
                <p className="answer-inset">{answer}</p>
              </section>
            ) : null}

            {emptyPrompt || diagnosis ? (
              <section
                aria-live={emptyPrompt ? "polite" : undefined}
                aria-label="诊断"
                className="diag-block"
                role={emptyPrompt ? "alert" : undefined}
              >
                <div className="block-head">
                  <p className="block-label">诊断</p>
                  <span
                    className={`result-tag ${
                      emptyPrompt
                        ? "result-tag--partial"
                        : RESULT_CLASSES[diagnosis!.result]
                    }`}
                  >
                    {emptyPrompt
                      ? "需要补充"
                      : RESULT_LABELS[diagnosis!.result]}
                  </span>
                </div>
                <div className="diag">
                  {emptyPrompt ? (
                    <div className="diag__row">
                      <span className="diag__key diag__key--miss">缺少</span>
                      <span className="diag__val">
                        你还没有写下回答，暂时无法判断已掌握和遗漏的内容。
                      </span>
                    </div>
                  ) : (
                    <>
                      {diagnosis!.covered.map((text, index) => (
                        <div className="diag__row" key={`covered-${index}`}>
                          <span className="diag__key diag__key--ok">命中</span>
                          <span className="diag__val">{text}</span>
                        </div>
                      ))}
                      {diagnosis!.missing.map((text, index) => (
                        <div className="diag__row" key={`missing-${index}`}>
                          <span className="diag__key diag__key--miss">缺少</span>
                          <span className="diag__val">{text}</span>
                        </div>
                      ))}
                      {diagnosis!.misconceptions.map((text, index) => (
                        <div className="diag__row" key={`misconception-${index}`}>
                          <span className="diag__key diag__key--miss">误区</span>
                          <span className="diag__val">{text}</span>
                        </div>
                      ))}
                    </>
                  )}
                </div>
              </section>
            ) : null}

            {diagnosis && !diagnosis.reveal ? (
              <section aria-label="提示" className="hint-block">
                <div className="block-head">
                  <p className="block-label">提示</p>
                </div>
                <p className="hint-block__text">{diagnosis.message}</p>
              </section>
            ) : null}

            {diagnosis?.reveal ? (
              <section aria-label="解释" className="hint-block">
                <div className="block-head">
                  <p className="block-label">解释</p>
                </div>
                <p className="hint-block__text">
                  {diagnosis.explanation ?? diagnosis.message}
                </p>
              </section>
            ) : null}

            <section aria-label="证据" className="evidence-block">
              <p className="block-label">证据</p>
              <div className="sources">
                {currentSources.map((source) => (
                  <SourceTag
                    expanded={activeEvidence?.sourceId === source.sourceId}
                    item={source}
                    key={source.sourceId}
                    onClick={() => setActiveEvidence(source)}
                  />
                ))}
              </div>
            </section>

            {diagnosis?.reveal ? (
              <button
                className="btn btn--primary btn--block"
                disabled={finishing}
                onClick={handleFinish}
                style={{ marginTop: 18 }}
                type="button"
              >
                {finishing ? "正在保存…" : "完成本次复习"}
                <Icon className="btn__arrow" name="arrow" size={16} />
              </button>
            ) : null}

            {actionError && !showComposer ? (
              <p className="composer__hint" role="alert" style={{ marginTop: 12 }}>
                {actionError}
              </p>
            ) : null}
          </>
        ) : null}
      </main>

      {showComposer ? (
        <div className="composer">
          <label className="sr-only" htmlFor="tutor-answer">
            你的回答
          </label>
          <input
            className="composer__input"
            id="tutor-answer"
            maxLength={4000}
            onChange={(event) => {
              setDraft(event.target.value);
              setEmptyPrompt(false);
              setActionError(null);
            }}
            placeholder={
              diagnosis ? "补充你的回答…" : "写下你的理解，不用怕答错…"
            }
            value={draft}
          />
          {actionError ? (
            <p className="composer__hint" role="alert">
              {actionError}
            </p>
          ) : null}
          <div className="composer__actions">
            <button
              className="btn btn--primary"
              disabled={submitting}
              onClick={handleSubmit}
              type="button"
            >
              {submitting
                ? "诊断中…"
                : diagnosis
                  ? "提交重试"
                  : "提交回答"}
              <Icon className="btn__arrow" name="arrow" size={16} />
            </button>
          </div>
        </div>
      ) : null}

      <BottomNav active="tutor" courseId={courseId} />

      <EvidenceDrawer
        items={activeEvidence ? [activeEvidence] : []}
        onClose={() => setActiveEvidence(null)}
        open={activeEvidence !== null}
      />
    </div>
  );
}
