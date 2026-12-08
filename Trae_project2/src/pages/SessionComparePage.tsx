import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import type { Dimension, RoundRecord, SessionRecord } from "../../shared/contracts/domain";
import { COMPARISON_REASONS, computeComparison } from "../../shared/scoring/compute-comparison";
import type { ComparisonResult } from "../../shared/contracts/domain";
import { AppLayout } from "../components/AppLayout";
import { loadSession } from "../db/session-repository";

const dimensionLabels: Record<Dimension, string> = {
  logic: "技术逻辑",
  evidence: "证据充分度",
  innovation: "创新表达",
  risk: "风险应对",
};

const reasonLabels: Record<string, string> = {
  [COMPARISON_REASONS.questionSetMismatch]: "两轮题集与基线不一致。",
  [COMPARISON_REASONS.baselineHashMismatch]: "两轮报告引用的题集哈希不一致。",
  [COMPARISON_REASONS.scoringVersionMismatch]: "两轮使用的评分版本不一致。",
  [COMPARISON_REASONS.promptVersionMismatch]: "两轮使用的提示词版本不一致。",
  [COMPARISON_REASONS.reportMissing]: "至少一轮报告还没有生成。",
  [COMPARISON_REASONS.round1Incomplete]: "第一轮存在未评估或跳过的数据。",
  [COMPARISON_REASONS.round2Incomplete]: "第二轮存在未评估或跳过的数据。",
};

const reliabilityLabels = {
  full: "完整可比",
  partial: "部分数据可比",
  invalid: "不可比较",
} as const;

function scoreText(score: number | null): string {
  return score === null ? "部分数据" : score.toFixed(1);
}

function deltaText(value: number | undefined, digits = 1): string {
  if (value === undefined) return "—";
  const rounded = Number(value.toFixed(digits));
  if (rounded > 0) return `+${rounded.toFixed(digits)}`;
  return rounded.toFixed(digits);
}

function deltaTone(value: number | undefined, lowerIsBetter = false): string {
  if (value === undefined || value === 0) return "status-example";
  const improved = lowerIsBetter ? value < 0 : value > 0;
  return improved ? "status-success" : "status-warning";
}

export function SessionComparePage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const [session, setSession] = useState<SessionRecord | null>(null);
  const [loadError, setLoadError] = useState("");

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
          <p className="eyebrow">对比不可用</p>
          <h1>无法打开两轮对比</h1>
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
          <p className="eyebrow">正在读取两轮数据</p>
          <h1>正在恢复对比…</h1>
        </main>
      </AppLayout>
    );
  }

  const round1: RoundRecord | undefined = session.rounds.find((item) => item.roundNo === 1);
  const round2: RoundRecord | undefined = session.rounds.find((item) => item.roundNo === 2);

  if (!session.baseline || !round1?.report || !round2?.report) {
    return (
      <AppLayout action={{ kind: "link", label: "返回首页", to: "/" }}>
        <main className="page-shell report-shell">
          <div className="crumb">{session.name} <span>/</span> 两轮对比</div>
          <h1>两轮报告还没有全部完成。</h1>
          <p className="feedback-message">
            只有两轮都生成报告后才能比较；缺少一轮时不会展示进步幅度。
          </p>
          <div className="question-actions">
            <Link className="button button-secondary" to={`/report/${session.id}?round=1`}>
              查看第一轮报告
            </Link>
            <Link className="button button-secondary" to={`/report/${session.id}?round=2`}>
              查看第二轮报告
            </Link>
          </div>
        </main>
      </AppLayout>
    );
  }

  const comparison: ComparisonResult = computeComparison(round1, round2, session.baseline);
  const report1 = round1.report;
  const report2 = round2.report;
  const deltas = comparison.deltas;

  return (
    <AppLayout action={{ kind: "link", label: "返回首页", to: "/" }}>
      <main className="page-shell report-shell">
        <div className="crumb">
          {session.name} <span>/</span> 两轮对比
        </div>
        {session.isExample && (
          <span className="status-tag status-example">示例材料练习 · 不计入真实指标</span>
        )}

        <section className="report-heading">
          <div>
            <p className="eyebrow">同基准比较 · 第一轮与第二轮</p>
            <h1>两轮使用相同题集、预期证据和评分版本。</h1>
            <p>
              变化值由确定性代码计算；模型不参与本轮对比判断。结果只反映当前浏览器中保存的两轮数据。
            </p>
          </div>
          <span className={`status-tag ${comparison.reliability === "full" ? "status-success" : "status-warning"}`}>
            {reliabilityLabels[comparison.reliability]}
          </span>
        </section>

        {comparison.reliability !== "full" && (
          <div className="state-banner" role="status">
            {comparison.reliability === "invalid"
              ? "两轮数据不可比较，以下不展示进步幅度。"
              : "部分数据：至少一轮存在未评估或跳过的题目，变化只基于可用数据。"}
            {comparison.reasonCodes.length > 0 && (
              <ul className="rubric-list">
                {comparison.reasonCodes.map((code) => (
                  <li key={code}>{reasonLabels[code] ?? code}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {comparison.comparable && (
          <section className="report-overview">
            <div className="score-panel">
              <div className="section-title">
                <span className="section-index">01</span>
                <div>
                  <h2>综合变化</h2>
                  <p>第一轮到第二轮的变化，不承诺下一轮结果。</p>
                </div>
              </div>
              <dl className="dimension-list">
                <div>
                  <dt>综合分</dt>
                  <dd>
                    {scoreText(report1.metrics.overallScore)} → {scoreText(report2.metrics.overallScore)}
                    <span className={`status-tag ${deltaTone(deltas.overallScore)}`}>
                      {deltaText(deltas.overallScore)}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt>证据覆盖率</dt>
                  <dd>
                    {scoreText(report1.metrics.evidenceCoverage)}% → {scoreText(report2.metrics.evidenceCoverage)}%
                    <span className={`status-tag ${deltaTone(deltas.evidenceCoverage)}`}>
                      {deltaText(deltas.evidenceCoverage)}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt>高风险缺口</dt>
                  <dd>
                    {report1.metrics.highRiskGapCount} → {report2.metrics.highRiskGapCount}
                    <span className={`status-tag ${deltaTone(deltas.highRiskGapCount, true)}`}>
                      {deltaText(deltas.highRiskGapCount, 0)}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt>作答完成率</dt>
                  <dd>
                    {Math.round(report1.metrics.questionCompletionRate * 100)}% →{" "}
                    {Math.round(report2.metrics.questionCompletionRate * 100)}%
                    <span className={`status-tag ${deltaTone(deltas.completionRate)}`}>
                      {deltaText(
                        deltas.completionRate === undefined
                          ? undefined
                          : deltas.completionRate * 100,
                      )}
                    </span>
                  </dd>
                </div>
              </dl>
            </div>
            <aside className="score-summary">
              <p className="eyebrow">对比摘要</p>
              <div className="score-total">
                <strong>{deltaText(deltas.overallScore)}</strong>
                <span>综合分变化</span>
              </div>
              <dl>
                <div>
                  <dt>评估完整度</dt>
                  <dd>
                    {Math.round(report1.metrics.assessmentCompleteness * 100)}% →{" "}
                    {Math.round(report2.metrics.assessmentCompleteness * 100)}%
                  </dd>
                </div>
                <div>
                  <dt>有效时长</dt>
                  <dd>
                    {Math.round(report1.metrics.effectiveDurationSeconds / 60)} 分 →{" "}
                    {Math.round(report2.metrics.effectiveDurationSeconds / 60)} 分
                  </dd>
                </div>
              </dl>
              <span className="status-tag status-example">AI 练习反馈</span>
              <p className="score-disclaimer">本对比不代表老师评分。</p>
            </aside>
          </section>
        )}

        <section className="gap-section">
          <div className="section-title">
            <span className="section-index">02</span>
            <div>
              <h2>四维变化</h2>
              <p>仅供参考；不可比较时不展示变化。</p>
            </div>
          </div>
          <dl className="dimension-list compare-dimension-list">
            {(Object.keys(dimensionLabels) as Dimension[]).map((dimension) => {
              const before = report1.metrics.dimensionScores[dimension];
              const after = report2.metrics.dimensionScores[dimension];
              const delta = deltas.dimensions[dimension];
              return (
                <div key={dimension}>
                  <dt>{dimensionLabels[dimension]}</dt>
                  <dd>
                    {scoreText(before)} → {scoreText(after)}
                    <span className={`status-tag ${deltaTone(delta)}`}>
                      {comparison.comparable ? deltaText(delta) : "—"}
                    </span>
                  </dd>
                </div>
              );
            })}
          </dl>
        </section>

        <section className="question-review">
          <div className="section-title">
            <span className="section-index">03</span>
            <div>
              <h2>两轮报告入口</h2>
              <p>先核对单轮报告，再看变化。</p>
            </div>
          </div>
          <div className="question-actions">
            <Link className="button button-secondary" to={`/report/${session.id}?round=1`}>
              第一轮报告
            </Link>
            <Link className="button button-secondary" to={`/report/${session.id}?round=2`}>
              第二轮报告
            </Link>
            <Link className="button button-secondary" to="/">
              返回首页
            </Link>
          </div>
        </section>
      </main>
    </AppLayout>
  );
}
