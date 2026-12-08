import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import type {
  Question,
  RoundNo,
  SessionRecord,
} from "../../shared/contracts/domain";
import { AppLayout } from "../components/AppLayout";
import {
  clearSessionDraftMirror,
  loadSession,
  loadSessionDraftMirror,
} from "../db/session-repository";
import {
  completeRoundAndGenerateReport,
  countFollowUpsThisRound,
  evaluateQuestion,
  findAssessment,
  retryGenerateReport,
  saveAnswer,
  saveAnswerDraft,
  skipQuestion,
} from "../services/practice";

const dimensionLabels = {
  logic: "技术逻辑",
  evidence: "证据充分度",
  innovation: "创新表达",
  risk: "风险应对",
} as const;

const statusLabels = {
  covered: "已覆盖",
  partial: "部分覆盖",
  missing: "缺失",
} as const;

const severityLabels = {
  high: "高风险",
  medium: "中风险",
  low: "低风险",
} as const;

type Notice = { kind: "info" | "error"; message: string } | null;

function findMainAnswer(session: SessionRecord, roundNo: RoundNo, questionId: string) {
  const round = session.rounds.find((item) => item.roundNo === roundNo);
  return round?.answers
    .filter((answer) => answer.questionId === questionId && answer.kind === "main")
    .at(-1);
}

function roundFor(session: SessionRecord, roundNo: RoundNo) {
  return session.rounds.find((round) => round.roundNo === roundNo);
}

export function RealPracticePage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const roundNo: RoundNo = searchParams.get("round") === "2" ? 2 : 1;
  const [session, setSession] = useState<SessionRecord | null>(null);
  const [loadError, setLoadError] = useState("");
  const [questionIndex, setQuestionIndex] = useState(0);
  const [answerText, setAnswerText] = useState("");
  const [autoSaveNote, setAutoSaveNote] = useState("回答会保存在此浏览器");
  const [followUpText, setFollowUpText] = useState("");
  const [busy, setBusy] = useState<"answer" | "followup" | "report" | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [fieldError, setFieldError] = useState("");
  const [hintVisible, setHintVisible] = useState(false);
  const startedAtRef = useRef(Date.now());
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!sessionId) {
      setLoadError("缺少练习编号。");
      return;
    }
    const loaded = loadSession(sessionId);
    if (!loaded.ok) {
      setLoadError("本地练习记录读取失败；已有数据未被删除。请返回首页导出后处理。");
      return;
    }
    if (!loaded.value) {
      setLoadError("找不到这个练习，可能已被删除。");
      return;
    }
    setSession(loaded.value);
    const round = loaded.value.rounds.find((item) => item.roundNo === roundNo);
    const firstUnanswered =
      loaded.value.baseline?.questionSet.questions.findIndex(
        (question) =>
          !round?.answers.some(
            (answer) => answer.questionId === question.id && answer.kind === "main",
          ),
      ) ?? 0;
    setQuestionIndex(firstUnanswered >= 0 ? firstUnanswered : 0);
  }, [sessionId, roundNo]);

  const questions = useMemo(
    () =>
      session?.baseline?.questionSet.questions.slice().sort((a, b) => a.order - b.order) ?? [],
    [session],
  );
  const question = questions[questionIndex];
  const round = session ? roundFor(session, roundNo) : undefined;
  const assessment = question && round ? findAssessment(round, question.id) : undefined;
  const mainAnswer = question && session ? findMainAnswer(session, roundNo, question.id) : undefined;
  const followUpAnswered = assessment?.followUpAnswer !== undefined;

  useEffect(() => {
    if (!session || !question) return;
    const existing = findMainAnswer(session, roundNo, question.id);
    const mirror = loadSessionDraftMirror(session.id);
    const mirrorText =
      mirror.ok &&
      mirror.value?.questionId === question.id &&
      mirror.value.roundNo === roundNo
        ? mirror.value.text
        : "";
    setAnswerText(existing?.text ?? mirrorText);
    setFollowUpText(assessment?.followUpAnswer?.text ?? "");
    setAutoSaveNote(mirrorText ? "已从此浏览器恢复未提交草稿" : "回答会保存在此浏览器");
    setFieldError("");
    setNotice(null);
    setHintVisible(false);
    startedAtRef.current = Date.now();
  }, [question?.id, session?.id, roundNo]);

  useEffect(() => {
    if (!question) return;
    titleRef.current?.focus();
  }, [question?.id]);

  if (loadError) {
    return (
      <AppLayout action={{ kind: "link", label: "返回首页", to: "/" }}>
        <main className="page-shell practice-shell">
          <section className="question-workspace">
            <p className="eyebrow">练习不可用</p>
            <h1 className="question-title">无法打开这个练习</h1>
            <p className="feedback-message">{loadError}</p>
            <Link className="button button-primary" to="/">
              返回首页
            </Link>
          </section>
        </main>
      </AppLayout>
    );
  }

  if (!session) {
    return (
      <AppLayout action={{ kind: "link", label: "返回首页", to: "/" }}>
        <main className="page-shell practice-shell">
          <section className="question-workspace" aria-live="polite">
            <p className="eyebrow">正在读取本地练习</p>
            <h1 className="question-title">正在恢复答题进度…</h1>
          </section>
        </main>
      </AppLayout>
    );
  }

  if (roundNo === 2 && !session.rounds.some((item) => item.roundNo === 2)) {
    return (
      <AppLayout action={{ kind: "link", label: "返回第一轮报告", to: `/report/${session.id}?round=1` }}>
        <main className="page-shell practice-shell">
          <section className="question-workspace">
            <p className="eyebrow">第二轮</p>
            <h1 className="question-title">第二轮还没有开始。</h1>
            <p className="feedback-message">
              请先在第一轮报告底部选择“开始第二轮同基准练习”，系统会复用同一题集和评分标准。
            </p>
            <Link className="button button-primary" to={`/report/${session.id}?round=1`}>
              回到第一轮报告 <span aria-hidden="true">→</span>
            </Link>
          </section>
        </main>
      </AppLayout>
    );
  }

  if (!session.baseline || !question || !round) {
    return (
      <AppLayout action={{ kind: "link", label: "返回首页", to: "/" }}>
        <main className="page-shell practice-shell">
          <section className="question-workspace">
            <h1 className="question-title">这个练习还没有可作答的题集</h1>
            <p className="feedback-message">请返回首页重新生成问题。</p>
            <Link className="button button-primary" to="/">
              返回首页
            </Link>
          </section>
        </main>
      </AppLayout>
    );
  }

  const allAnswered = questions.every((item) =>
    Boolean(findMainAnswer(session, roundNo, item.id)),
  );
  const isLast = questionIndex === questions.length - 1;
  const submitted = mainAnswer !== undefined;
  const followUpCount = countFollowUpsThisRound(round);

  const onAnswerChange = (value: string) => {
    setAnswerText(value);
    setFieldError("");
    const saved = saveAnswerDraft(session, roundNo, question.id, value);
    setAutoSaveNote(saved.ok ? "已自动保存到此浏览器" : "草稿保存失败，请勿关闭页面");
  };

  const refreshSession = (next: SessionRecord) => {
    setSession(next);
  };

  const runEvaluation = async (
    mode: "main" | "followup",
    currentSession: SessionRecord = session,
  ) => {
    const answer =
      mode === "main"
        ? findMainAnswer(currentSession, roundNo, question.id)
        : round.answers
            .filter((item) => item.questionId === question.id && item.kind === "followup")
            .at(-1);
    if (!answer) {
      setNotice({ kind: "error", message: "找不到已保存的回答，请重试。" });
      return;
    }
    const result = await evaluateQuestion(
      {
        session: currentSession,
        roundNo,
        question,
        answer,
        mode,
        ...(mode === "followup" && assessment?.followUp
          ? { existingFollowUp: assessment.followUp }
          : {}),
      },
      {},
    );
    refreshSession(result.session);
    if (!result.ok) {
      setNotice({ kind: "error", message: result.message });
      return;
    }
    setNotice({
      kind: "info",
      message:
        mode === "followup"
          ? "补充回答已评估。本题不会再生成新的追问。"
          : result.assessment.followUp
            ? "回答已评估。本题还有 1 次证据追问。"
            : "回答已评估。可以进入下一题。",
    });
  };

  const submitMain = async () => {
    if (busy) return;
    if (!answerText.trim()) {
      setFieldError("请先填写回答，或选择跳过本题。");
      setNotice(null);
      return;
    }
    setBusy("answer");
    setNotice(null);
    const seconds = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
    const saved = saveAnswer(
      session,
      roundNo,
      {
        questionId: question.id,
        kind: "main",
        text: answerText,
        skipped: false,
        durationSeconds: seconds,
      },
      {},
    );
    if (!saved.ok) {
      setBusy(null);
      setNotice({ kind: "error", message: "无法保存回答，请检查浏览器存储后重试。" });
      return;
    }
    refreshSession(saved.value);
    clearSessionDraftMirror(session.id);
    setAutoSaveNote("回答已保存到此浏览器");
    await runEvaluation("main", saved.value);
    setBusy(null);
  };

  const submitFollowUp = async () => {
    if (busy) return;
    if (!followUpText.trim()) {
      setFieldError("请先填写补充回答。");
      return;
    }
    setBusy("followup");
    setNotice(null);
    const seconds = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
    const saved = saveAnswer(
      session,
      roundNo,
      {
        questionId: question.id,
        kind: "followup",
        followUpId: assessment?.followUp?.id,
        text: followUpText,
        skipped: false,
        durationSeconds: seconds,
      },
      {},
    );
    if (!saved.ok) {
      setBusy(null);
      setNotice({ kind: "error", message: "无法保存补充回答，请检查浏览器存储后重试。" });
      return;
    }
    refreshSession(saved.value);
    // 使用最新会话重新评估，确保追问回答已被记录
    const latest = saved.value;
    const latestRound = roundFor(latest, roundNo);
    const latestAssessment = latestRound
      ? findAssessment(latestRound, question.id)
      : undefined;
    const answer = latestRound?.answers
      .filter((item) => item.questionId === question.id && item.kind === "followup")
      .at(-1);
    if (!answer) {
      setBusy(null);
      setNotice({ kind: "error", message: "找不到已保存的补充回答，请重试。" });
      return;
    }
    const result = await evaluateQuestion(
      {
        session: latest,
        roundNo,
        question,
        answer,
        mode: "followup",
        ...(latestAssessment?.followUp
          ? { existingFollowUp: latestAssessment.followUp }
          : {}),
      },
      {},
    );
    refreshSession(result.session);
    setBusy(null);
    setNotice(
      result.ok
        ? { kind: "info", message: "补充回答已评估。本题不会再生成新的追问。" }
        : { kind: "error", message: result.message },
    );
  };

  const skip = () => {
    if (busy) return;
    const saved = skipQuestion(session, roundNo, question, {});
    if (!saved.ok) {
      setNotice({ kind: "error", message: "无法记录跳过状态，请检查浏览器存储后重试。" });
      return;
    }
    refreshSession(saved.value);
    clearSessionDraftMirror(session.id);
    setAnswerText("");
    setNotice({ kind: "info", message: "已记录跳过；该题预期证据将按缺失处理。" });
  };

  const retryAssessment = async () => {
    if (busy) return;
    setBusy("answer");
    setNotice(null);
    await runEvaluation(mainAnswer ? "main" : "followup");
    setBusy(null);
  };

  const completeRound = async () => {
    if (busy) return;
    setBusy("report");
    setNotice(null);
    const result = await completeRoundAndGenerateReport(session, roundNo, {});
    refreshSession(result.session);
    if (result.ok) {
      navigate(`/report/${result.session.id}?round=${roundNo}`);
      return;
    }
    setBusy(null);
    setNotice({ kind: "error", message: result.message });
  };

  const retryReport = async () => {
    if (busy) return;
    setBusy("report");
    const result = await retryGenerateReport(session, {});
    refreshSession(result.session);
    if (result.ok) {
      navigate(`/report/${result.session.id}?round=${roundNo}`);
      return;
    }
    setBusy(null);
    setNotice({ kind: "error", message: result.message });
  };

  const questionState = (item: Question, index: number) => {
    const answer = findMainAnswer(session, roundNo, item.id);
    if (answer) {
      const itemAssessment = findAssessment(round, item.id);
      if (answer.skipped) return "已跳过";
      if (itemAssessment?.status === "failed") return "评估失败";
      return "已完成";
    }
    if (index === questionIndex) return "当前";
    return "待回答";
  };

  const answeredCount = questions.filter((item) =>
    Boolean(findMainAnswer(session, roundNo, item.id)),
  ).length;

  const evidenceById = new Map(
    (assessment?.evidence ?? []).map((item) => [item.evidenceId, item]),
  );

  return (
    <AppLayout action={{ kind: "link", label: "保存并退出", to: "/" }}>
      <main className="practice-shell">
        <aside className="progress-rail" aria-label="本轮题目进度">
          <div className="round-summary">
            <p className="eyebrow">{session.name}</p>
            <h2>第 {roundNo} 轮</h2>
            <p className="progress-count">
              <strong>
                {answeredCount} / {questions.length}
              </strong>{" "}
              已完成
            </p>
            <div
              className="progress-track"
              role="img"
              aria-label={`${questions.length} 道题中已完成 ${answeredCount} 道`}
            >
              <span style={{ width: `${Math.round((answeredCount / questions.length) * 100)}%` }} />
            </div>
          </div>
          <ol className="question-list">
            {questions.map((item, index) => {
              const state = questionState(item, index);
              const isCurrent = index === questionIndex;
              return (
                <li
                  key={item.id}
                  className={`question-item${state === "已完成" || state === "已跳过" ? " completed" : ""}${isCurrent ? " current" : ""} flow-item`}
                  aria-current={isCurrent ? "step" : undefined}
                >
                  <button
                    className="question-jump"
                    type="button"
                    aria-label={`查看第 ${index + 1} 题`}
                    onClick={() => setQuestionIndex(index)}
                  >
                    <span className="question-number">{String(index + 1).padStart(2, "0")}</span>
                    <span className="question-name">{dimensionLabels[item.dimension]}</span>
                    <span className="question-state">{state}</span>
                  </button>
                </li>
              );
            })}
          </ol>
          <p className="rail-note">每轮每题最多 1 次证据追问，本轮最多 3 次。</p>
        </aside>

        <section className="question-workspace" aria-labelledby="question-title">
          <div className="question-meta">
            <div>
              <span className="meta-kicker">第 {questionIndex + 1} 题</span>
              <span className="category-label">{dimensionLabels[question.dimension]}</span>
              {assessment?.followUp && !followUpAnswered && (
                <span className="status-tag status-warning">需要补充</span>
              )}
              {assessment?.status === "failed" && (
                <span className="status-tag status-danger">评估失败</span>
              )}
            </div>
            <span className="time-estimate">
              追问 {followUpCount} / 3
            </span>
          </div>

          <h1 className="question-title" id="question-title" ref={titleRef} tabIndex={-1}>
            {question.text}
          </h1>

          <section className="evidence-quote" aria-labelledby="basis-label">
            <div className="quote-heading">
              <span className="quote-marker" id="basis-label">
                问题依据
              </span>
              <span className="source-label">
                来源：{question.grounding[0]?.sourceType === "rubric" ? "评分项" : "项目材料"}
              </span>
            </div>
            <blockquote>{question.grounding[0]?.sourceQuote ?? "未提供依据"}</blockquote>
            <div className="quote-footer">
              <span>关联评分项</span>
              <strong>{question.grounding[0]?.label ?? "材料依据"}</strong>
            </div>
          </section>

          <p className="feedback-message">{question.whyAsked}</p>

          <label className="answer-label" htmlFor="answer">
            你的回答 <span>{answerText.length} 字</span>
          </label>
          <textarea
            className="text-area answer-area"
            id="answer"
            placeholder="说明原本怎样、现在怎样，以及你用什么数据、记录或观察证明。"
            aria-describedby="autosave-note"
            aria-invalid={fieldError ? true : undefined}
            readOnly={submitted}
            value={answerText}
            onChange={(event) => onAnswerChange(event.target.value)}
          />
          <div className="answer-meta">
            <span id="autosave-note" aria-live="polite">
              {autoSaveNote}
            </span>
            <span>本题有 {question.expectedEvidence.length} 项预期证据</span>
          </div>
          {fieldError && <span className="field-error">{fieldError}</span>}

          {assessment && assessment.status !== "failed" && (
            <section className="followup-panel" aria-labelledby="assessment-title">
              <div className="followup-kicker">
                <span className="review-rule" />
                <span id="assessment-title">本题证据核对</span>
              </div>
              <ul className="gap-detail-grid">
                {question.expectedEvidence.map((expected) => {
                  const result = evidenceById.get(expected.id);
                  const status = result?.status ?? "missing";
                  return (
                    <li key={expected.id}>
                      <h3>
                        {statusLabels[status]}
                        {expected.critical ? " · 关键证据" : ""}
                      </h3>
                      <p>{expected.description}</p>
                      {result?.answerQuote && (
                        <blockquote>“{result.answerQuote}”</blockquote>
                      )}
                      <p>{result?.reason ?? "未评估"}</p>
                    </li>
                  );
                })}
              </ul>
              {assessment.gaps.length > 0 && (
                <div className="gap-section">
                  <h3>证据缺口</h3>
                  {assessment.gaps.map((gap) => (
                    <article key={gap.id} className={`gap-card gap-${gap.severity}`}>
                      <span className={`status-tag ${gap.severity === "high" ? "status-danger" : "status-warning"}`}>
                        {severityLabels[gap.severity]}
                      </span>
                      <p>
                        <strong>缺什么：</strong>
                        {gap.missingEvidence}
                      </p>
                      <p>
                        <strong>为什么影响：</strong>
                        {gap.impact}
                      </p>
                      <p>
                        <strong>建议：</strong>
                        {gap.suggestion}
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}

          {assessment?.status === "failed" && (
            <section className="followup-panel" aria-live="polite">
              <p>
                本题评估失败，没有生成分数或缺口。你的回答已保存，可以重试；报告会把本题标记为部分数据。
              </p>
              <button
                className="button button-secondary button-small"
                type="button"
                onClick={() => void retryAssessment()}
                disabled={busy !== null}
              >
                重试本题评估
              </button>
            </section>
          )}

          {assessment?.followUp && !followUpAnswered && (
            <section className="followup-panel" id="followup-panel" aria-labelledby="followup-title">
              <div className="followup-kicker">
                <span className="review-rule" />
                <span id="followup-title">证据追问</span>
              </div>
              <p>{assessment.followUp.text}</p>
              <div className="followup-answer">
                <label className="answer-label" htmlFor="followup-answer">
                  补充回答
                </label>
                <textarea
                  className="text-area followup-textarea"
                  id="followup-answer"
                  placeholder="补充具体任务、观察过程或记录数据。"
                  value={followUpText}
                  onChange={(event) => {
                    setFollowUpText(event.target.value);
                    setFieldError("");
                  }}
                />
                <div className="answer-meta">
                  <span>每轮最多 3 次追问</span>
                  <span>本题不会再生成新的追问</span>
                </div>
              </div>
              <button
                className="button button-primary"
                type="button"
                onClick={() => void submitFollowUp()}
                disabled={busy !== null}
              >
                提交补充回答
              </button>
            </section>
          )}

          {assessment?.followUpAnswer && (
            <p className="feedback-message">
              补充回答已记录：{assessment.followUpAnswer.text}
            </p>
          )}

          {hintVisible && <p className="hint-message">{question.hint || "回到项目材料中找一个可核验的事实。"}</p>}

          {notice && (
            <p
              className={`feedback-message${notice.kind === "error" ? " is-error" : ""}`}
              role="status"
            >
              {notice.message}
            </p>
          )}

          <div className="question-actions">
            <div className="secondary-actions">
              <button
                className="text-action"
                type="button"
                onClick={() => setHintVisible((value) => !value)}
              >
                给我一个思考方向
              </button>
              {!submitted && (
                <button
                  className="quiet-action"
                  type="button"
                  onClick={skip}
                  disabled={busy !== null}
                >
                  暂时不会，先跳过
                </button>
              )}
            </div>
            {!submitted ? (
              <button
                className="button button-primary"
                type="button"
                onClick={() => void submitMain()}
                disabled={busy !== null}
              >
                {busy === "answer" ? "正在核对证据…" : "提交回答 →"}
              </button>
            ) : isLast ? (
              <button
                className="button button-primary"
                type="button"
                onClick={() => void completeRound()}
                disabled={busy !== null || !allAnswered}
              >
                {busy === "report" ? "正在生成报告…" : "完成本轮并生成报告 →"}
              </button>
            ) : (
              <button
                className="button button-primary"
                type="button"
                onClick={() => setQuestionIndex(questionIndex + 1)}
              >
                下一题 →
              </button>
            )}
          </div>

          {questionIndex > 0 && (
            <button
              className="quiet-action"
              type="button"
              onClick={() => setQuestionIndex(questionIndex - 1)}
            >
              上一题
            </button>
          )}

          {session.state === "failed" &&
            session.pendingOperation?.type === "generate-report" &&
            session.pendingOperation.roundNo === roundNo && (
            <button
              className="button button-secondary button-small"
              type="button"
              onClick={() => void retryReport()}
              disabled={busy !== null}
            >
              重试生成报告
            </button>
          )}
        </section>

        <aside className="evidence-rail" aria-label="本题关注与记录">
          <section className="focus-block">
            <p className="eyebrow">本题关注</p>
            <h2>{dimensionLabels[question.dimension]}</h2>
            <span className="focus-subject">
              {question.expectedEvidence.some((evidence) => evidence.critical)
                ? "含关键证据"
                : "普通证据"}
            </span>
            <p>需要具体的测试、数据、对比或用户观察。</p>
          </section>
          <p className="ai-boundary">
            <span className="boundary-rule" />
            AI 反馈仅用于练习，不代表老师评分。
          </p>
        </aside>
      </main>
    </AppLayout>
  );
}
