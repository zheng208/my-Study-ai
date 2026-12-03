"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { BottomNav } from "./bottom-nav";

type ConceptLite = {
  id: string;
  name: string;
  masteryState: "unlearned" | "fuzzy" | "confused" | "mastered";
  masteryScore: number;
};

type ExistingTurn = {
  role: "tutor" | "student";
  content: string;
  diagnosis: string | null;
  createdAt: number;
};

type ExistingSession = {
  id: string;
  conceptId: string;
  conceptName: string;
  state: string;
  attempt: number;
  turns: ExistingTurn[];
};

type Props = {
  courseId: string;
  courseName: string;
  concepts: ConceptLite[];
  initialConceptId: string | null;
  existingSession: ExistingSession | null;
};

type SourceLabel = {
  sourceId: string;
  label: string;
  text: string;
  type: "slide" | "note";
  pageNumber: number | null;
  paragraphIndex: number | null;
};

type ApiTurn = {
  sessionId: string;
  state: string;
  attempt: number;
  verdict?: "correct" | "partial" | "wrong";
  explanation?: string;
  hint?: string | null;
  reveal?: { answer: string; explanation: string } | null;
  sourceLabels?: SourceLabel[];
  citations?: string[];
  message?: string;
};

const MASTERY_LABEL: Record<string, string> = {
  unlearned: "未学",
  fuzzy: "模糊",
  confused: "易混",
  mastered: "已掌握",
};

export function TutorScreen({
  courseId,
  courseName,
  concepts,
  initialConceptId,
  existingSession,
}: Props) {
  const [conceptId, setConceptId] = useState<string | null>(initialConceptId);
  const [tutorSessionId, setTutorSessionId] = useState<string | null>(
    existingSession?.id ?? null,
  );
  const [state, setState] = useState<string>(existingSession?.state ?? "idle");
  const [, setQuestion] = useState<string | null>(
    existingSession?.turns.find((t) => t.role === "tutor")?.content ?? null,
  );
  const [attempt, setAttempt] = useState<number>(existingSession?.attempt ?? 0);
  const [history, setHistory] = useState<
    Array<{ role: "tutor" | "student"; content: string; extra?: string }>
  >(
    existingSession
      ? existingSession.turns.map((t) => ({ role: t.role, content: t.content }))
      : [],
  );

  const [answer, setAnswer] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const currentConcept = concepts.find((c) => c.id === conceptId);

  useEffect(() => {
    if (state === "awaiting_answer" || state === "awaiting_retry") {
      textareaRef.current?.focus();
    }
  }, [state]);

  const startSession = async () => {
    if (!conceptId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/tutor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ courseId, conceptId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message ?? "启动失败");
        return;
      }
      setTutorSessionId(data.sessionId);
      setState(data.state);
      setQuestion(data.question);
      setAttempt(0);
      setHistory([{ role: "tutor", content: data.question }]);
    } catch {
      setError("网络错误");
    } finally {
      setLoading(false);
    }
  };

  const submitAnswer = async () => {
    if (!tutorSessionId || !answer.trim()) {
      setError("请先写一个回答");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await fetch(`/api/tutor/${tutorSessionId}/turn`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ answer: answer.trim() }),
      });
      const data: ApiTurn = await res.json();
      if (!res.ok) {
        setError(data.message ?? "提交失败");
        return;
      }
      setAnswer("");
      setState(data.state);
      setAttempt(data.attempt);

      const newHistory: typeof history = [
        ...history,
        { role: "student", content: data.explanation ? answer.trim() : answer.trim() },
      ];

      if (data.explanation) {
        const verdictLabel =
          data.verdict === "correct"
            ? "✓ 回答正确"
            : data.verdict === "partial"
              ? "△ 部分正确"
              : "✗ 回答有误";
        newHistory.push({
          role: "tutor",
          content: `${verdictLabel}\n${data.explanation}`,
        });
      }

      if (data.hint) {
        newHistory.push({ role: "tutor", content: `提示：${data.hint}` });
      }

      if (data.reveal) {
        newHistory.push({
          role: "tutor",
          content: `完整答案：\n${data.reveal.answer}\n\n解释：\n${data.reveal.explanation}`,
        });
      }

      setHistory(newHistory);
    } catch {
      setError("网络错误");
    } finally {
      setLoading(false);
    }
  };

  const resetSession = () => {
    setTutorSessionId(null);
    setState("idle");
    setQuestion(null);
    setAttempt(0);
    setHistory([]);
    setAnswer("");
    setError(null);
  };

  return (
    <main className="mx-auto min-h-dvh w-full max-w-[430px] pb-20">
      <header className="sticky top-0 z-20 border-b border-line bg-surface px-4 py-3">
        <div className="flex items-center justify-between">
          <Link className="text-sm text-ink-secondary" href={`/course/${courseId}`}>
            ‹ 地图
          </Link>
          <p className="font-mono text-xs text-ink-secondary truncate max-w-[200px]">
            {courseName}
          </p>
          {tutorSessionId && (
            <button
              type="button"
              onClick={resetSession}
              className="text-sm text-ink-secondary hover:text-ink"
            >
              换题
            </button>
          )}
        </div>
      </header>

      <div className="px-4 pt-4">
        {!tutorSessionId ? (
          <section className="space-y-3">
            <h1 className="text-[22px] leading-[30px] font-semibold">
              选一个概念开始练习
            </h1>
            <p className="text-sm text-ink-secondary">
              一次只围绕一个概念，先提问题，再诊断你的理解。
            </p>
            <ul className="space-y-2">
              {concepts.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => setConceptId(c.id)}
                    className={`w-full rounded-lg border p-3 text-left transition-colors ${
                      conceptId === c.id
                        ? "border-accent bg-accent-soft"
                        : "border-line bg-surface hover:bg-surface-subtle"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">{c.name}</span>
                      <span className="text-xs text-ink-secondary">
                        {MASTERY_LABEL[c.masteryState] ?? c.masteryState} · {c.masteryScore}分
                      </span>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
            <button
              type="button"
              disabled={!conceptId || loading}
              onClick={startSession}
              className="mt-2 flex h-12 w-full items-center justify-center rounded bg-accent text-base font-medium text-white disabled:opacity-50"
            >
              {loading ? "准备问题..." : "开始练习"}
            </button>
          </section>
        ) : (
          <section className="space-y-4">
            <div className="rounded-lg border border-line bg-surface p-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold">
                  {currentConcept?.name ?? "概念"}
                </span>
                <span className="text-xs text-ink-secondary">
                  第 {attempt} 次尝试
                  {state === "completed" && " · 完成"}
                  {state === "reveal" && " · 已揭示"}
                </span>
              </div>
            </div>

            <div className="space-y-3">
              {history.map((h, i) => (
                <div
                  key={i}
                  className={`rounded-lg p-3 text-sm leading-[22px] whitespace-pre-wrap ${
                    h.role === "tutor"
                      ? "bg-surface-subtle text-ink"
                      : "bg-accent-soft text-ink"
                  }`}
                >
                  {h.content}
                </div>
              ))}
            </div>

            {error && (
              <p className="text-sm text-danger">{error}</p>
            )}

            {state !== "completed" && state !== "reveal" && (
              <div className="rounded-lg border border-line bg-surface p-3 space-y-2">
                <textarea
                  ref={textareaRef}
                  value={answer}
                  onChange={(e) => {
                    setAnswer(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="用一句话写下你的理解..."
                  rows={3}
                  disabled={loading}
                  className="w-full resize-none rounded border border-line bg-surface-raised px-3 py-2 text-sm outline-none focus:border-accent disabled:opacity-50"
                />
                <button
                  type="button"
                  onClick={submitAnswer}
                  disabled={loading || !answer.trim()}
                  className="flex h-10 w-full items-center justify-center rounded bg-accent text-sm font-medium text-white disabled:opacity-50"
                >
                  {loading ? "诊断中..." : "提交回答"}
                </button>
              </div>
            )}

            {(state === "completed" || state === "reveal") && (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={resetSession}
                  className="flex h-11 w-full items-center justify-center rounded bg-accent text-base font-medium text-white"
                >
                  换一个概念练习
                </button>
                <Link
                  href={`/course/${courseId}/report`}
                  className="flex h-11 w-full items-center justify-center rounded border border-line text-base font-medium"
                >
                  查看复习报告
                </Link>
              </div>
            )}
          </section>
        )}
      </div>

      <BottomNav courseId={courseId} />
    </main>
  );
}
