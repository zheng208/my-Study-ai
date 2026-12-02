"use client";

import { useId, useState, type FormEvent } from "react";
import {
  EvidenceDrawer,
  SourceTag,
  type EvidenceItem,
} from "@/components/evidence-drawer";
import { Icon } from "@/components/icons";
import type { KnowledgeConcept } from "@/lib/knowledge-types";
import type { QaAnswerResponse, QaCitation } from "@/lib/qa/types";

const NO_COVERAGE_ANSWER =
  "当前课程材料没有覆盖这个问题。你可以补充相关课件页或笔记后再试。";

const COVERAGE_LABELS = {
  full: "材料已覆盖",
  partial: "材料只覆盖了部分内容",
  none: "材料未覆盖",
} as const;

function toEvidence(citation: QaCitation): EvidenceItem {
  return {
    sourceId: citation.sourceId,
    type: citation.type,
    location: citation.location,
    quote: citation.quote,
    note: citation.note,
  };
}

function collectBigrams(text: string): string[] {
  const chunks = text.toLowerCase().match(/[\u4e00-\u9fff]+/g) ?? [];
  const terms = new Set<string>();

  for (const chunk of chunks) {
    const characters = Array.from(chunk);

    for (let index = 0; index < characters.length - 1; index += 1) {
      terms.add(`${characters[index]}${characters[index + 1]}`);
    }
  }

  return Array.from(terms);
}

function answerDemo(
  question: string,
  concepts: KnowledgeConcept[],
): QaAnswerResponse {
  const terms = collectBigrams(question);
  let best: KnowledgeConcept | null = null;
  let bestScore = 0;

  for (const concept of concepts) {
    const haystack = `${concept.name}${concept.summary}`;
    let score = 0;

    for (const term of terms) {
      if (haystack.includes(term)) {
        score += 1;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      best = concept;
    }
  }

  const matched = best;

  if (!matched || bestScore < 2 || matched.sources.length === 0) {
    return {
      answer: NO_COVERAGE_ANSWER,
      coverage: "none",
      citations: [],
      retrievalMode: "keyword",
    };
  }

  const citations: QaCitation[] = matched.sources.map((source, index) => ({
    index: index + 1,
    sourceId: source.id,
    type: source.type,
    location: source.location,
    quote: source.quote,
    note: source.note ?? "",
  }));

  return {
    answer: `根据课程材料：${matched.summary}`,
    coverage: matched.sources.length >= 2 ? "full" : "partial",
    citations,
    retrievalMode: "keyword",
  };
}

export function QaPanel({
  courseId,
  concepts,
}: {
  courseId: string;
  concepts: KnowledgeConcept[];
}) {
  const inputId = useId();
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<QaAnswerResponse | null>(null);
  const [drawerItems, setDrawerItems] = useState<EvidenceItem[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const isDemo = courseId === "demo";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const trimmed = question.trim();

    if (trimmed.length < 2) {
      setError("请输入至少 2 个字符的问题");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      if (isDemo) {
        setResult(answerDemo(trimmed, concepts));
        return;
      }

      const response = await fetch(`/api/courses/${courseId}/qa`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question: trimmed }),
      });
      const data = (await response.json().catch(() => null)) as
        | (QaAnswerResponse & { message?: string })
        | null;

      if (!response.ok || !data) {
        throw new Error(data?.message ?? "提问失败，请重试");
      }

      setResult(data);
    } catch (submitError) {
      setError(
        submitError instanceof Error ? submitError.message : "提问失败，请重试",
      );
    } finally {
      setLoading(false);
    }
  }

  function openCitation(citation: QaCitation) {
    setDrawerItems([toEvidence(citation)]);
    setDrawerOpen(true);
  }

  return (
    <section aria-label="问这门课" className="qa-panel">
      <div className="qa-panel__head">
        <p className="section-label">问这门课</p>
        <span className="qa-panel__hint">回答会标注来源，资料不足会直接说明</span>
      </div>

      <form className="qa-form" onSubmit={handleSubmit}>
        <label className="qa-form__label" htmlFor={inputId}>
          用一句话提问
        </label>
        <textarea
          className="textarea qa-form__input"
          id={inputId}
          maxLength={500}
          onChange={(event) => setQuestion(event.target.value)}
          placeholder="例如：为什么动态规划需要无后效性？"
          rows={2}
          value={question}
        />
        <div className="qa-form__foot">
          <span className="qa-form__count">{question.trim().length}/500</span>
          <button
            className="btn btn--primary btn--compact"
            disabled={loading}
            type="submit"
          >
            {loading ? "检索中…" : "提问"}
            {loading ? null : <Icon name="arrow" size={16} />}
          </button>
        </div>
      </form>

      {error ? (
        <p className="field-error" role="alert">
          {error}
        </p>
      ) : null}

      <div aria-live="polite">
        {result ? (
          <article className="qa-answer">
            <div className="qa-answer__head">
              <span
                className={`m-tag m-tag--${result.coverage === "none" ? "new" : "fuzzy"}`}
              >
                {COVERAGE_LABELS[result.coverage]}
              </span>
              <span className="qa-answer__mode">仅使用关键词检索</span>
            </div>
            <p className="qa-answer__text">{result.answer}</p>
            {result.citations.length > 0 ? (
              <div className="qa-answer__sources sources">
                {result.citations.map((citation) => (
                  <span className="qa-citation" key={citation.sourceId}>
                    <span className="qa-citation__index">
                      [{citation.index}]
                    </span>
                    <SourceTag
                      expanded={
                        drawerOpen && drawerItems[0]?.sourceId === citation.sourceId
                      }
                      item={toEvidence(citation)}
                      onClick={() => openCitation(citation)}
                    />
                  </span>
                ))}
              </div>
            ) : null}
          </article>
        ) : null}
      </div>

      <EvidenceDrawer
        items={drawerItems}
        onClose={() => setDrawerOpen(false)}
        open={drawerOpen}
      />
    </section>
  );
}
