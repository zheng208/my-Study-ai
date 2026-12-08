import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import type { Dimension, RoundNo, RoundReport, SessionRecord } from "../../shared/contracts/domain";
import { AppLayout } from "../components/AppLayout";
import { loadSession } from "../db/session-repository";
import { startSecondRound } from "../services/practice";

const dimensionLabels: Record<Dimension, string> = {
  logic: "技术逻辑",
  evidence: "证据充分度",
  innovation: "创新表达",
  risk: "风险应对",
};

const severityLabels = {
  high: "高风险",
  medium: "中风险",
  low: "低风险",
} as const;

function scoreText(score: number | null): string {
  return score === null ? "部分数据" : score.toFixed(1);
}

export function SessionReportPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const requestedRound = searchParams.get("round") === "2" ? 2 : 1;
  const [session, setSession] = useState<SessionRecord | null>(null);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");

  useEffect(() => {
    if (!sessionId) {
      setLoadError("缺少练习编号。");
      return;
    }
    const loaded = loadSession(sessionId);
    if (!loaded.ok) {
      setLoadError("本地练习记录读取失败；已有数据未被删除。");
      return;
    }
    if (!loaded.value) {
      setLoadError("找不到这个练习，可能已被删除。");
      return;
    }
    setSession(loaded.value);
  }, [sessionId]);

  if (loadError) {
    return (
      <AppLayout action={{ kind: "link", label: "返回首页", to: "/" }}>
        <main className="page-shell report-shell">
          <p className="eyebrow">报告不可用</p>
          <h1>无法打开这份报告</h1>
          <p className="feedback-message">{loadError}</p>
          <Link className="button button-primary" to="/">
            返回首页
          </Link>
        </main>
      </AppLayout>
    );
  }

  if (!session) {
    return (
      <AppLayout action={{ kind: "link", label: "返回首页", to: "/" }}>
        <main className="page-shell report-shell" aria-live="polite">
          <p className="eyebrow">正在读取本地报告</p>
          <h1>正在恢复报告…</h1>
        </main>
      </AppLayout>
    );
  }

  const roundNo: RoundNo = requestedRound === 2 ? 2 : 1;
  const round = session.rounds.find((item) => item.roundNo === roundNo);
  const report: RoundReport | undefined = round?.report;
  const round2Report = session.rounds.find((item) => item.roundNo === 2)?.report;
  const comparisonReady = session.state === "comparison_ready";

  const beginSecondRound = async () => {
    if (busy) return;
    setBusy(true);
    setActionError("");
    const result = await startSecondRound(session);
    if (result.ok) {
      navigate(`/practice/${result.session.id}?round=2`);
      return;
    }
    setBusy(false);
    setActionError(result.message);
  };

  if (!report) {
    return (
      <AppLayout action={{ kind: "link", label: "返回答题", to: `/practice/${session.id}?round=${roundNo}` }}>
        <main className="page-shell report-shell">
          <div className="crumb">
            {session.name} <span>/</span> 第 {roundNo} 轮报告
          </div>
          <h1>这一轮还没有可用报告。</h1>
          <p className="feedback-message">
            {session.state === "round1_assessing" || session.state === "round2_assessing"
              ? "报告正在生成或上次生成失败。你的回答已经保存，可以回到答题页重试。"
              : roundNo === 2
                ? "第二轮还没有开始，或还没有完成全部题目。"
                : "请先完成本轮所有题目，再生成报告。"}
          </p>
          <Link className="button button-primary" to={`/practice/${session.id}?round=${roundNo}`}>
            回到答题页 <span aria-hidden="true">→</span>
          </Link>
        </main>
      </AppLayout>
    );
  }

  const incomplete =
    report.metrics.assessmentCompleteness < 1 ||
    Object.values(report.metrics.dimensionScores).some((score) => score === null);

  return (
    <AppLayout action={{ kind: "link", label: "返回首页", to: "/" }}>
      <main className="page-shell report-shell">
        <div className="crumb">
          {session.name} <span>/</span> 第 {roundNo} 轮报告
        </div>
        {session.isExample && (
          <span className="status-tag status-example">示例材料练习 · 不计入真实指标</span>
        )}
        {incomplete && (
          <div className="state-banner" role="status">
            部分数据缺失：有题目评估失败或未评估，分数和缺口只基于已评估的数据。
          </div>
        )}

        <section className="report-heading">
          <div>
            <p className="eyebrow">答辩彩排 · 结果回看</p>
            <h1>{report.headline}</h1>
            <p>
              本报告由确定性评分代码计算分数与缺口，模型只生成本页的解释文案，不代表老师评分。
            </p>
          </div>
          <Link className="button button-secondary" to={`/practice/${session.id}?round=${roundNo}`}>
            回到答题记录
          </Link>
        </section>

        <section className="report-overview">
          <div className="score-panel">
            <div className="section-title">
              <span className="section-index">01</span>
              <div>
                <h2>四维评估</h2>
                <p>本轮回答依据当前评分标准整理</p>
              </div>
            </div>
            <div className="score-layout">
              <dl className="dimension-list">
                {(Object.keys(dimensionLabels) as Dimension[]).map((dimension) => (
                  <div key={dimension}>
                    <dt>{dimensionLabels[dimension]}</dt>
                    <dd>{scoreText(report.metrics.dimensionScores[dimension])}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
          <aside className="score-summary">
            <p className="eyebrow">本轮摘要</p>
            <div className="score-total">
              <strong>{scoreText(report.metrics.overallScore)}</strong>
              <span>综合分</span>
            </div>
            <dl>
              <div>
                <dt>证据覆盖率</dt>
                <dd>
                  {report.metrics.evidenceCoverage === null
                    ? "部分数据"
                    : `${report.metrics.evidenceCoverage.toFixed(1)}%`}
                </dd>
              </div>
              <div>
                <dt>高风险缺口</dt>
                <dd className="risk-value">{report.metrics.highRiskGapCount}</dd>
              </div>
              <div>
                <dt>评估完整度</dt>
                <dd>{Math.round(report.metrics.assessmentCompleteness * 100)}%</dd>
              </div>
              <div>
                <dt>作答完成率</dt>
                <dd>{Math.round(report.metrics.questionCompletionRate * 100)}%</dd>
              </div>
            </dl>
            <span className="status-tag status-example">AI 练习反馈</span>
            <p className="score-disclaimer">本报告不代表老师评分。</p>
          </aside>
        </section>

        {(report.warnings?.length ?? 0) > 0 && (
          <section className="priority-section">
            <div className="section-title">
              <span className="section-index">02</span>
              <div>
                <h2>数据提示</h2>
                <p>以下情况会影响本轮结论的完整度。</p>
              </div>
            </div>
            <ul className="rubric-list">
              {(report.warnings ?? []).map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </section>
        )}

        <section className="priority-section">
          <div className="section-title">
            <span className="section-index">03</span>
            <div>
              <h2>第二轮优先补这几件事</h2>
              <p>这些方向来自本轮证据缺口，不替代你自己的判断。</p>
            </div>
          </div>
          {report.priorityActions.length > 0 ? (
            <ol className="priority-list">
              {report.priorityActions.map((action, index) => (
                <li key={action}>
                  <span>{String(index + 1).padStart(2, "0")}</span>
                  <p>{action}</p>
                </li>
              ))}
            </ol>
          ) : (
            <p className="empty-copy">本轮没有生成额外交付建议。</p>
          )}
        </section>

        <section className="gap-section">
          <div className="section-title">
            <span className="section-index">04</span>
            <div>
              <h2>证据缺口</h2>
              <p>
                {report.gaps.length > 0
                  ? `本轮共 ${report.gaps.length} 条可追溯缺口。`
                  : "本轮没有记录到可追溯的证据缺口。"}
              </p>
            </div>
          </div>
          {report.gaps.map((gap) => (
            <article key={gap.id} className={`gap-card gap-${gap.severity}`} id={gap.id}>
              <div className="gap-title-row">
                <span
                  className={`status-tag ${gap.severity === "high" ? "status-danger" : "status-warning"}`}
                >
                  {severityLabels[gap.severity]}
                </span>
                <span className="gap-dimension">{dimensionLabels[gap.dimension]}</span>
                <span className="gap-question">{gap.questionId}</span>
              </div>
              {gap.answerQuote && (
                <div className="gap-answer">
                  <span>你的回答</span>
                  <blockquote>{gap.answerQuote}</blockquote>
                </div>
              )}
              <div className="gap-detail-grid">
                <div>
                  <h3>缺什么</h3>
                  <p>{gap.missingEvidence}</p>
                </div>
                <div>
                  <h3>为什么影响答辩</h3>
                  <p>{gap.impact}</p>
                </div>
                <div>
                  <h3>建议</h3>
                  <p>{gap.suggestion}</p>
                </div>
              </div>
            </article>
          ))}
        </section>

        {report.strengths.length > 0 && (
          <section className="question-review">
            <div className="section-title">
              <span className="section-index">05</span>
              <div>
                <h2>本轮已有优势</h2>
                <p>只来自已评估的证据状态。</p>
              </div>
            </div>
            <ul className="rubric-list">
              {report.strengths.map((strength) => (
                <li key={strength}>{strength}</li>
              ))}
            </ul>
          </section>
        )}

        <div className="report-bottom-cta">
          {actionError && (
            <p className="feedback-message is-error" role="status">
              {actionError}
            </p>
          )}
          {roundNo === 1 && session.state === "round1_report_ready" ? (
            <>
              <p>第二轮会复用同一题集、预期证据、四个维度和评分版本，用于同基准比较。</p>
              <button
                className="button button-primary"
                type="button"
                onClick={() => void beginSecondRound()}
                disabled={busy}
              >
                {busy ? "正在开始第二轮…" : "开始第二轮同基准练习 →"}
              </button>
            </>
          ) : roundNo === 1 && round2Report ? (
            <>
              <p>第二轮报告已生成，可以查看本轮结果或同基准对比。</p>
              <Link className="button button-secondary" to={`/report/${session.id}?round=2`}>
                查看第二轮报告
              </Link>
              {comparisonReady && (
                <Link className="button button-primary" to={`/compare/${session.id}`}>
                  查看两轮对比 <span aria-hidden="true">→</span>
                </Link>
              )}
            </>
          ) : roundNo === 2 && comparisonReady ? (
            <>
              <p>两轮使用相同基线与评分标准，可以查看同基准对比。</p>
              <Link className="button button-primary" to={`/compare/${session.id}`}>
                查看两轮对比 <span aria-hidden="true">→</span>
              </Link>
            </>
          ) : roundNo === 1 && session.state === "round2_practice" ? (
            <>
              <p>第二轮正在进行中，题目和评分标准与第一轮一致。</p>
              <Link className="button button-primary" to={`/practice/${session.id}?round=2`}>
                继续第二轮答题 <span aria-hidden="true">→</span>
              </Link>
            </>
          ) : (
            <>
              <p>第二轮会复用同一题集、预期证据和评分标准。</p>
              <Link className="button button-secondary" to={`/report/${session.id}?round=1`}>
                回到第一轮报告
              </Link>
            </>
          )}
          <Link className="button button-secondary" to="/">
            返回首页
          </Link>
        </div>
      </main>
    </AppLayout>
  );
}
