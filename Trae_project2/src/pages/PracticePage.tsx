import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AppLayout } from "../components/AppLayout";
import { safeGet, safeSet } from "../lib/storage";

const questionNames = [
  "项目目标",
  "用户问题",
  "结果证据",
  "方案选择",
  "创新差异",
  "个人贡献",
  "局限风险",
  "追问收束",
];

const defaultAnswer =
  "我们邀请了 3 名同学试用，他们都能建立任务依赖，也反馈看板比群聊更清楚。我们觉得这已经能说明提醒有帮助。";

const questionTitle =
  "你在材料里写“帮助成员更早发现延期”，但试用只记录到 3 名同学能够设置依赖关系。你准备用什么结果证明它确实让风险更早被发现？";

type SpineStatus = "covered" | "partial" | "missing" | "waiting";

const initialSpine: Array<{ label: string; status: SpineStatus; text: string }> = [
  { label: "材料依据", status: "covered", text: "已确认" },
  { label: "你的主张", status: "waiting", text: "等待回答" },
  { label: "支撑证据", status: "waiting", text: "等待回答" },
  { label: "边界 / 风险", status: "waiting", text: "等待回答" },
];

const submittedSpine: Array<{ label: string; status: SpineStatus; text: string }> = [
  { label: "材料依据", status: "covered", text: "已覆盖" },
  { label: "你的主张", status: "covered", text: "已覆盖" },
  { label: "支撑证据", status: "partial", text: "部分覆盖" },
  { label: "边界 / 风险", status: "missing", text: "缺失" },
];

const skippedSpine: Array<{ label: string; status: SpineStatus; text: string }> = [
  { label: "材料依据", status: "covered", text: "已确认" },
  { label: "你的主张", status: "waiting", text: "已跳过" },
  { label: "支撑证据", status: "waiting", text: "已跳过" },
  { label: "边界 / 风险", status: "waiting", text: "已跳过" },
];

export function PracticePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const roundTwo = searchParams.get("round") === "2";
  const step = searchParams.get("step");
  const rawQ = Number.parseInt(searchParams.get("q") ?? "", 10);
  const flowActive = !roundTwo && Number.isInteger(rawQ) && rawQ >= 1 && rawQ <= 8;
  const currentQuestion = flowActive ? rawQ : step === "4" ? 4 : 3;
  const doneSet = useMemo(
    () => new Set((searchParams.get("done") ?? "").split(",").filter(Boolean).map(Number)),
    [searchParams],
  );
  const skippedSet = useMemo(
    () => new Set((searchParams.get("skipped") ?? "").split(",").filter(Boolean).map(Number)),
    [searchParams],
  );
  const answerKey = roundTwo ? "defenseloop-answer-round-2" : "defenseloop-answer";

  const [answer, setAnswer] = useState("");
  const [answerNote, setAnswerNote] = useState("交互原型 · 当前未保存");
  const [spine, setSpine] = useState(initialSpine);
  const [feedback, setFeedback] = useState("");
  const [feedbackVisible, setFeedbackVisible] = useState(false);
  const [followUpVisible, setFollowUpVisible] = useState(false);
  const [followUpAnswer, setFollowUpAnswer] = useState("");
  const [followUpError, setFollowUpError] = useState("");
  const [hintVisible, setHintVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [skipped, setSkipped] = useState(false);
  const [roundTwoSaved, setRoundTwoSaved] = useState(false);
  const followUpRef = useRef<HTMLHeadingElement>(null);
  const answerRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const saved = safeGet(answerKey);
    if (saved !== null) {
      setAnswer(saved);
      setAnswerNote(saved ? "已从此浏览器恢复" : "交互原型 · 当前未保存");
    } else if (!roundTwo) {
      setAnswer(defaultAnswer);
      setAnswerNote("交互原型 · 当前未保存");
    }
    setSpine(initialSpine);
    setFeedback("");
    setFeedbackVisible(false);
    setFollowUpVisible(false);
    setFollowUpAnswer("");
    setFollowUpError("");
    setHintVisible(false);
    setSubmitting(false);
    setSubmitted(false);
    setSkipped(false);
    setRoundTwoSaved(false);
  }, [answerKey, roundTwo, currentQuestion]);

  useEffect(() => {
    return () => {
      // Timers in the submit handler are short-lived; state updates after unmount are ignored.
    };
  }, []);

  const carry = (q: number, extra: { skip?: number; done?: number; state?: string } = {}) => {
    const params = new URLSearchParams({ q: String(q) });
    const skips = new Set(skippedSet);
    const dones = new Set(doneSet);
    if (extra.skip) skips.add(extra.skip);
    if (extra.done) dones.add(extra.done);
    if (skips.size) params.set("skipped", Array.from(skips).sort((a, b) => a - b).join(","));
    if (dones.size) params.set("done", Array.from(dones).sort((a, b) => a - b).join(","));
    if (extra.state) params.set("state", extra.state);
    return `/practice?${params.toString()}`;
  };

  const reportHref = doneSet.size
    ? `/report?done=${Array.from(doneSet).sort((a, b) => a - b).join(",")}&skipped=${Array.from(skippedSet).sort((a, b) => a - b).join(",")}`
    : `/report?state=skipped&skipped=${Array.from(new Set([...skippedSet, 8])).sort((a, b) => a - b).join(",")}`;

  const updateAnswer = (value: string) => {
    setAnswer(value);
    const saved = safeSet(answerKey, value);
    setAnswerNote(saved ? "已自动保存到此浏览器" : "交互原型 · 当前未保存");
  };

  const showSubmitted = (isSkipped: boolean) => {
    setSubmitting(true);
    window.setTimeout(() => {
      setSpine(isSkipped ? skippedSpine : submittedSpine);
      setFeedbackVisible(true);
      setFeedback(
        isSkipped
          ? "已记录为未提供证据，将影响本轮证据覆盖率。"
          : "示例演示反馈：已覆盖 1 项证据，2 项需要补充。以下追问聚焦在可验证的结果记录。",
      );
      setFollowUpVisible(!isSkipped);
      setSubmitted(!isSkipped);
      setSkipped(isSkipped);
      setSubmitting(false);
    }, 450);
  };

  const handleMainSubmit = () => {
    if (roundTwo) {
      if (roundTwoSaved) {
        navigate("/compare");
        return;
      }
      if (!answer.trim()) {
        setFeedbackVisible(true);
        setFeedback("请先完成这道同题复练，再查看两轮对比。");
        answerRef.current?.setAttribute("aria-invalid", "true");
        answerRef.current?.focus();
        return;
      }
      setRoundTwoSaved(true);
      setFeedbackVisible(true);
      setFeedback("回答已在当前页面记录；对比页展示产品文档中的示例演示数据。");
      return;
    }
    if (skipped) {
      navigate(carry(4, { skip: 3 }));
      return;
    }
    if (submitted) {
      followUpRef.current?.focus();
      followUpRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (submitting) return;
    showSubmitted(false);
  };

  const handleSkip = () => {
    if (submitting) return;
    showSubmitted(true);
  };

  const submitFollowUp = () => {
    if (!followUpAnswer.trim()) {
      setFollowUpError("请先填写补充回答，或选择暂不补充继续。");
      document.getElementById("followup-answer")?.focus();
      return;
    }
    setFollowUpError("");
    safeSet("defenseloop-followup", followUpAnswer);
    navigate(carry(4, { done: 3 }));
  };

  const progressCount = roundTwo
    ? "3 / 8"
    : flowActive
      ? `${doneSet.size} / 8`
      : currentQuestion === 3
        ? "3 / 8"
        : `${Math.max(0, currentQuestion - 1)} / 8`;
  const progressText = roundTwo
    ? "同题复练"
    : flowActive && skippedSet.size
      ? `已完成 · ${skippedSet.size} 题已跳过`
      : "已完成";
  const progressWidth = roundTwo
    ? "37.5%"
    : flowActive
      ? `${Math.round(((currentQuestion - 1) / 8) * 100)}%`
      : "37.5%";

  const questionState = (n: number) => {
    if (roundTwo) return n === 3 ? "同题复练" : n < 3 ? "已完成" : "待回答";
    if (doneSet.has(n)) return "已完成";
    if (skippedSet.has(n)) return "已跳过";
    if (n < currentQuestion) return "已完成";
    if (n === currentQuestion) return "当前";
    return "待回答";
  };

  const isCurrent = (n: number) => n === currentQuestion;
  const isFullExample = currentQuestion === 3;

  return (
    <AppLayout action={{ kind: "link", label: "退出彩排", to: "/" }}>
      <main className="practice-shell">
        <aside className="progress-rail" aria-label="本轮题目进度">
          <div className="round-summary">
            <p className="eyebrow">课程小组协作看板</p>
            <h2>{roundTwo ? "第 2 轮" : "第 1 轮"}</h2>
            <p className="progress-count">
              <strong>{progressCount}</strong> {progressText}
            </p>
            <div
              className="progress-track"
              role="img"
              aria-label={`8 道题中已完成 ${progressCount} 道`}
            >
              <span style={{ width: progressWidth }} />
            </div>
          </div>
          <ol className="question-list">
            {questionNames.map((name, index) => {
              const n = index + 1;
              const canJump = !isCurrent(n);
              const content = (
                <>
                  <span className="question-number">{String(n).padStart(2, "0")}</span>
                  <span className="question-name">{name}</span>
                  <span className="question-state">{questionState(n)}</span>
                </>
              );
              return (
                <li
                  key={name}
                  className={`question-item${questionState(n) === "已完成" || questionState(n) === "已跳过" ? " completed" : ""}${isCurrent(n) ? " current" : ""}${canJump ? " flow-item" : ""}`}
                  aria-current={isCurrent(n) ? "step" : undefined}
                >
                  {canJump && !roundTwo ? (
                    <button
                      className="question-jump"
                      type="button"
                      aria-label={`查看第 ${n} 题：${name}`}
                      onClick={() => navigate(carry(n))}
                    >
                      {content}
                    </button>
                  ) : (
                    content
                  )}
                </li>
              );
            })}
          </ol>
          <p className="rail-note">
            当前为交互原型，示例题来自产品文档附录，尚未接入问题生成。
          </p>
        </aside>

        <section className="question-workspace" aria-labelledby="question-title">
          <div className="question-meta">
            <div>
              <span className="meta-kicker">第 {currentQuestion} 题</span>
              <span className="category-label">
                {questionNames[currentQuestion - 1] ?? "结果与证据"}
              </span>
              {followUpVisible && <span className="status-tag status-warning">需要补充</span>}
            </div>
            <span className="time-estimate">
              {followUpVisible
                ? "追问 1 / 3"
                : roundTwo
                  ? "第 2 轮 · 同一问题"
                  : "约 1—2 分钟"}
            </span>
          </div>
          {isFullExample ? (
            <>
              <span className="status-tag status-example question-example-tag">示例演示数据</span>
              <h1 className="question-title" id="question-title" tabIndex={-1}>
                {questionTitle}
              </h1>
              <section className="evidence-quote" aria-labelledby="basis-label">
                <div className="quote-heading">
                  <span className="quote-marker" id="basis-label">
                    问题依据
                  </span>
                  <span className="source-label">来源：项目材料</span>
                </div>
                <blockquote>
                  当上游任务延期时，下游负责人可以在看板上直接看到风险。
                </blockquote>
                <div className="quote-footer">
                  <span>关联评分项</span>
                  <strong>结果必须有可验证证据</strong>
                </div>
                {roundTwo && (
                  <p className="round-two-note">
                    第二轮沿用本题与同一证据基准。完成回答后可查看文档示例中的两轮变化。
                  </p>
                )}
              </section>

              <label className="answer-label" htmlFor="answer">
                你的回答 <span id="answer-count">{answer.length} 字</span>
              </label>
              <textarea
                className="text-area answer-area"
                id="answer"
                ref={answerRef}
                placeholder="尽量说明：原本怎样、现在怎样，你用什么数据或观察证明变化。"
                aria-describedby="autosave-note"
                aria-invalid={roundTwo && !answer.trim() ? true : undefined}
                readOnly={submitted || skipped || roundTwoSaved}
                value={answer}
                onChange={(event) => updateAnswer(event.target.value)}
              />
              <div className="answer-meta">
                <span id="autosave-note" aria-live="polite">
                  {answerNote}
                </span>
                <span>回答会用于本轮练习反馈</span>
              </div>

              {followUpVisible && (
                <section className="followup-panel" id="followup-panel" aria-labelledby="followup-title">
                  <div className="followup-kicker">
                    <span className="review-rule" />
                    <span id="followup-title" ref={followUpRef} tabIndex={-1}>
                      追问
                    </span>
                  </div>
                  <p>
                    你提到 3 名同学觉得“更清楚”，但没有说明他们是否更早发现了任务。他们试用时用的是同一项任务吗？从出现延误到发现延误，分别花了多久？
                  </p>
                  <div className="followup-answer">
                    <label className="answer-label" htmlFor="followup-answer">
                      补充回答
                    </label>
                    <textarea
                      className="text-area followup-textarea"
                      id="followup-answer"
                      placeholder="补充具体任务、观察过程或记录数据。"
                      value={followUpAnswer}
                      onChange={(event) => {
                        setFollowUpAnswer(event.target.value);
                        setFollowUpError("");
                      }}
                    />
                    <div className="answer-meta">
                      <span>交互原型 · 当前未保存</span>
                      <span>本轮追问上限为 3 次</span>
                    </div>
                    {followUpError && <span className="field-error">{followUpError}</span>}
                  </div>
                  <div className="question-actions">
                    <div className="secondary-actions">
                      <button
                        className="quiet-action"
                        type="button"
                        onClick={() => navigate(carry(4, { done: 3 }))}
                      >
                        暂不补充，继续
                      </button>
                    </div>
                    <button className="button button-primary" type="button" onClick={submitFollowUp}>
                      补充回答 <span aria-hidden="true">→</span>
                    </button>
                  </div>
                </section>
              )}

              <div className="question-actions">
                <div className="secondary-actions">
                  <button
                    className="text-action"
                    type="button"
                    id="hint-button"
                    onClick={() => setHintVisible((value) => !value)}
                  >
                    给我一个思考方向
                  </button>
                  <button
                    className="quiet-action"
                    type="button"
                    id="skip-button"
                    onClick={handleSkip}
                    disabled={submitting || submitted || skipped}
                  >
                    暂时不会，先跳过
                  </button>
                </div>
                <button
                  className="button button-primary"
                  type="button"
                  id="submit-answer"
                  onClick={handleMainSubmit}
                  disabled={submitting}
                >
                  {submitting
                    ? "正在核对…"
                    : roundTwo
                      ? roundTwoSaved
                        ? "查看两轮对比 →"
                        : "提交第二轮回答 →"
                      : skipped
                        ? "下一题 →"
                        : submitted
                          ? "查看追问 →"
                          : "提交回答 →"}
                </button>
              </div>
              {hintVisible && (
                <p className="hint-message" id="hint-message">
                  可以尝试比较同一类延期任务在群聊和看板中的发现时间，并说明目前样本数量的限制。
                </p>
              )}
              {feedbackVisible && (
                <p className="feedback-message" id="feedback-message" role="status">
                  {feedback}
                </p>
              )}
              {roundTwo && (
                <p className="compare-empty-entry">
                  <Link className="quiet-action" to="/compare?state=empty">
                    第二轮还没完成？先看对比页的空状态 →
                  </Link>
                </p>
              )}
              {roundTwo && roundTwoSaved && (
                <div className="report-bottom-cta" style={{ marginTop: 16 }}>
                  <Link className="button button-primary" to="/compare">
                    查看两轮对比 <span aria-hidden="true">→</span>
                  </Link>
                </div>
              )}
            </>
          ) : (
            <>
              <h1 className="question-title" id="question-title" tabIndex={-1}>
                {currentQuestion === 4 && step === "4"
                  ? "第 4 题的完整题干和材料依据未在现有附录中提供。当前为原型，题目内容待真实生成接口接入。"
                  : "当前为原型，题目内容待真实生成接口接入。"}
              </h1>
              <section className="question-pending-state">
                <p className="eyebrow">
                  第 {currentQuestion} 题 · {questionNames[currentQuestion - 1] ?? ""}
                </p>
                <p>
                  产品文档附录只提供第 3 题的完整题干与依据，其余题目等待真实生成接口接入，这里不自行编写题目。接入后将显示材料依据、关键证据和证据链。
                </p>
                <div className="pending-actions">
                  {currentQuestion > 1 && (
                    <Link className="quiet-action" to={carry(currentQuestion - 1)}>
                      上一题
                    </Link>
                  )}
                  {currentQuestion < 8 ? (
                    <Link
                      className="button button-primary"
                      to={carry(currentQuestion + 1, { skip: currentQuestion })}
                    >
                      跳过此题，继续 →
                    </Link>
                  ) : (
                    <>
                      <button
                        className="button button-primary"
                        type="button"
                        onClick={() => navigate(reportHref)}
                      >
                        将第 8 题标记为跳过并完成本轮 →
                      </button>
                      <Link className="quiet-action" to="/report?state=skipped">
                        查看全部跳过状态的报告示例
                      </Link>
                    </>
                  )}
                </div>
              </section>
            </>
          )}
        </section>

        <aside className="evidence-rail" aria-label="本题关注与证据链">
          {isFullExample ? (
            <>
              <section className="focus-block">
                <p className="eyebrow">本题关注</p>
                <h2>结果证据</h2>
                <span className="focus-subject">关键证据</span>
                <p>需要具体的测试、数据、对比或用户观察。</p>
              </section>
              <section className="spine-block">
                <div className="spine-heading">
                  <h2>证据链</h2>
                  <span className="spine-caption" id="spine-state">
                    {skipped ? "未提供证据" : submitted ? "示例反馈" : "回答后更新"}
                  </span>
                </div>
                <ol className="evidence-spine" id="evidence-spine">
                  {spine.map((node) => (
                    <li key={node.label} className={`spine-node ${node.status}`}>
                      <span className="node-mark" aria-hidden="true" />
                      <div>
                        <strong>{node.label}</strong>
                        <span className="node-status">{node.text}</span>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            </>
          ) : (
            <section className="rail-pending-state">
              <p className="eyebrow">本题依据与证据链</p>
              <p>本题内容待真实生成接口接入。接入后将显示材料依据、关键证据和证据链。</p>
            </section>
          )}
          <div className="ai-boundary">
            <span className="boundary-rule" />
            <p>AI 反馈仅用于练习，不代表老师评分。</p>
          </div>
        </aside>
      </main>
    </AppLayout>
  );
}
