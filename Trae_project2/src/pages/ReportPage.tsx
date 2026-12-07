import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AppLayout } from "../components/AppLayout";

type GapKind = "high" | "evidence" | "expression";

type Gap = {
  id: string;
  kind: GapKind;
  level: string;
  levelClass: string;
  dimension: string;
  question: string;
  answer?: string;
  detail: Array<[string, string]>;
};

const gaps: Gap[] = [
  {
    id: "gap-03",
    kind: "high" as GapKind,
    level: "高风险",
    levelClass: "status-danger",
    dimension: "证据充分度",
    question: "问题 03 · 你如何证明风险更早被发现？",
    answer: "“3 名同学觉得比群聊更清楚。”",
    detail: [
      ["缺什么", "没有任务发现时间、成功率或具体卡点。"],
      ["为什么影响答辩", "“更清楚”无法直接证明“更早发现”。"],
      ["建议", "补充用群聊和看板发现同一受阻任务的时间对比。"],
    ],
  },
  {
    id: "gap-05",
    kind: "evidence" as GapKind,
    level: "中风险",
    levelClass: "status-warning",
    dimension: "技术逻辑",
    question: "问题 05 · 这个看板与普通待办工具的关键差异是什么？",
    detail: [
      ["缺什么", "没有说明依赖关系之外的具体流程差异。"],
      ["建议", "展示上游延期如何影响下游负责人，并给出一次真实任务链示例。"],
    ],
  },
  {
    id: "gap-07",
    kind: "evidence" as GapKind,
    level: "中风险",
    levelClass: "status-warning",
    dimension: "风险应对",
    question: "问题 07 · 如果成员不维护任务状态怎么办？",
    detail: [
      ["缺什么", "没有说明提醒失真或数据不完整时的处理方式。"],
      ["建议", "补充过期任务标记、负责人确认或低活跃提示。"],
    ],
  },
];

export function ReportPage() {
  const [searchParams] = useSearchParams();
  const skipped = searchParams.get("state") === "skipped";
  const [filter, setFilter] = useState<"all" | "high" | "evidence" | "expression">("all");
  const counts = useMemo(
    () => ({
      all: gaps.length,
      high: gaps.filter((gap) => gap.kind === "high").length,
      evidence: gaps.filter((gap) => gap.kind === "evidence").length,
      expression: gaps.filter((gap) => gap.kind === "expression").length,
    }),
    [],
  );
  const visibleGaps = gaps.filter((gap) => filter === "all" || gap.kind === filter);

  return (
    <AppLayout action={{ kind: "link", label: "返回彩排", to: "/practice" }}>
      <main className={`page-shell report-shell${skipped ? " report-skipped" : ""}`}>
        <div className="crumb">
          课程小组协作看板 <span>/</span> 第 1 轮报告
        </div>
        <span className="status-tag status-example">示例演示数据</span>

        {skipped && (
          <div className="state-banner" role="status">
            全部题目已跳过：本轮没有可评估的回答，证据覆盖率记为 0%。
          </div>
        )}

        <section className="report-heading">
          <div>
            <p className="eyebrow">答辩彩排 · 结果回看</p>
            <h1>{skipped ? "本轮没有形成可评估的回答。" : "这一轮，证据比表达更需要补强。"}</h1>
            <p>
              {skipped
                ? "所有题目均未提供回答，因此没有足够数据判断能力强弱。"
                : "你能说清做了什么，但“如何证明有效”仍然缺少前后对比和具体观察。"}
            </p>
          </div>
          <Link className="button button-primary" to="/practice?round=2">
            开始第二轮强化 <span aria-hidden="true">→</span>
          </Link>
        </section>

        <section className="report-overview">
          <div className="score-panel">
            <div className="section-title">
              <span className="section-index">01</span>
              <div>
                <h2>四维评估</h2>
                <p>{skipped ? "全部题目已跳过，本轮没有可评估维度。" : "本轮回答依据当前评分标准整理"}</p>
              </div>
            </div>
            <div className="score-layout">
              {!skipped && (
                <figure className="radar-figure">
                  <svg
                    className="radar-chart"
                    viewBox="0 0 300 260"
                    role="img"
                    aria-labelledby="radar-title radar-desc"
                  >
                    <title id="radar-title">本轮四维分数图</title>
                    <desc id="radar-desc">
                      技术逻辑 72，证据充分度 54，创新表达 69，风险应对 63。
                    </desc>
                    <polygon points="150,27 260,106 218,224 82,224 40,106" fill="none" stroke="#D7DBD4" />
                    <polygon points="150,54 231,112 200,200 100,200 69,112" fill="none" stroke="#D7DBD4" />
                    <polygon points="150,81 202,119 181,177 119,177 98,119" fill="none" stroke="#D7DBD4" />
                    <line x1="150" y1="132" x2="150" y2="27" stroke="#D7DBD4" />
                    <line x1="150" y1="132" x2="260" y2="106" stroke="#D7DBD4" />
                    <line x1="150" y1="132" x2="218" y2="224" stroke="#D7DBD4" />
                    <line x1="150" y1="132" x2="82" y2="224" stroke="#D7DBD4" />
                    <line x1="150" y1="132" x2="40" y2="106" stroke="#D7DBD4" />
                    <polygon
                      points="150,56 209,118 197,196 107,190 82,116"
                      fill="rgba(35,90,78,.14)"
                      stroke="#235A4E"
                      strokeWidth="2.5"
                    />
                    <circle cx="150" cy="56" r="4" fill="#235A4E" />
                    <circle cx="209" cy="118" r="4" fill="#235A4E" />
                    <circle cx="197" cy="196" r="4" fill="#235A4E" />
                    <circle cx="107" cy="190" r="4" fill="#235A4E" />
                    <circle cx="82" cy="116" r="4" fill="#235A4E" />
                    <text x="150" y="15" textAnchor="middle">
                      技术逻辑
                    </text>
                    <text x="266" y="103">
                      证据充分度
                    </text>
                    <text x="219" y="246">
                      创新表达
                    </text>
                    <text x="81" y="246" textAnchor="end">
                      风险应对
                    </text>
                  </svg>
                </figure>
              )}
              {skipped && <p className="radar-empty-state">暂无可评估维度</p>}
              <dl className="dimension-list">
                <div>
                  <dt>技术逻辑</dt>
                  <dd>{skipped ? "—" : "72"}</dd>
                </div>
                <div>
                  <dt>证据充分度</dt>
                  <dd>{skipped ? "—" : "54"}</dd>
                </div>
                <div>
                  <dt>创新表达</dt>
                  <dd>{skipped ? "—" : "69"}</dd>
                </div>
                <div>
                  <dt>风险应对</dt>
                  <dd>{skipped ? "—" : "63"}</dd>
                </div>
              </dl>
            </div>
          </div>
          <aside className="score-summary">
            <p className="eyebrow">本轮摘要</p>
            <div className="score-total">
              <strong>{skipped ? "—" : "67"}</strong>
              <span>综合分</span>
            </div>
            <dl>
              <div>
                <dt>证据覆盖率</dt>
                <dd>{skipped ? "0%" : "54%"}</dd>
              </div>
              <div>
                <dt>高风险缺口</dt>
                <dd className="risk-value">{skipped ? "—" : "4"}</dd>
              </div>
            </dl>
            <span className="status-tag status-example">AI 练习反馈</span>
            <p className="score-disclaimer">本报告不代表老师评分。</p>
          </aside>
        </section>

        {!skipped && (
          <section className="priority-section">
            <div className="section-title">
              <span className="section-index">02</span>
              <div>
                <h2>第二轮优先补这三件事</h2>
                <p>
                  从可核验的证据开始修改；前两条建议都关联问题 03，分别对应时间对比与试用记录。
                </p>
              </div>
            </div>
            <ol className="priority-list">
              <li>
                <span>01</span>
                <p>用同一任务比较看板和群聊的风险发现时间。</p>
                <a href="#gap-03">查看问题 03</a>
              </li>
              <li>
                <span>02</span>
                <p>把 3 名同学的试用整理为任务、成功情况与卡点。</p>
                <a href="#gap-03">查看问题 03 的试用记录</a>
              </li>
              <li>
                <span>03</span>
                <p>补充依赖判断出错或提醒误报时的处理方式。</p>
                <a href="#gap-07">查看问题 07</a>
              </li>
            </ol>
          </section>
        )}

        <section className="gap-section">
          <div className="section-title">
            <span className="section-index">03</span>
            <div>
              <h2>证据缺口</h2>
              <p>
                {skipped
                  ? "本轮没有可评估回答，暂时无法生成证据缺口。"
                  : `当前展示 ${gaps.length} 条示例缺口`}
              </p>
            </div>
          </div>
          {!skipped && (
            <div className="gap-filters" role="group" aria-label="缺口筛选">
              {(
                [
                  ["all", "全部", counts.all],
                  ["high", "高风险", counts.high],
                  ["evidence", "待补证据", counts.evidence],
                  ["expression", "表达建议", counts.expression],
                ] as const
              ).map(([value, label, count]) => (
                <button
                  key={value}
                  className={`filter-button${filter === value ? " selected" : ""}`}
                  type="button"
                  aria-pressed={filter === value}
                  onClick={() => setFilter(value)}
                >
                  {label} <span>{count}</span>
                </button>
              ))}
            </div>
          )}
          {!skipped && (
            <p className="gap-empty-state" hidden={visibleGaps.length > 0}>
              当前展示的 {gaps.length} 条示例缺口中没有这一类条目。
            </p>
          )}
          {!skipped &&
            visibleGaps.map((gap) => (
              <article
                key={gap.id}
                className={`gap-card gap-${gap.kind}`}
                id={gap.id}
              >
                <div className="gap-title-row">
                  <span className={`status-tag ${gap.levelClass}`}>{gap.level}</span>
                  <span className="gap-dimension">{gap.dimension}</span>
                  <span className="gap-question">{gap.question}</span>
                </div>
                {gap.answer && (
                  <div className="gap-answer">
                    <span>你的回答</span>
                    <blockquote>{gap.answer}</blockquote>
                  </div>
                )}
                <div className="gap-detail-grid">
                  {gap.detail.map(([title, text]) => (
                    <div key={title}>
                      <h3>{title}</h3>
                      <p>{text}</p>
                    </div>
                  ))}
                </div>
              </article>
            ))}
        </section>

        {!skipped && (
          <section className="question-review">
            <div className="section-title">
              <span className="section-index">04</span>
              <div>
                <h2>逐题反馈 · 已提供示例</h2>
                <p>仅展示附录提供完整题目与回答依据的问题。</p>
              </div>
            </div>
            <details className="review-row" open>
              <summary>
                <span>03</span>
                <strong>结果证据</strong>
                <span className="status-tag status-danger">已覆盖 1 / 3 · 高风险</span>
              </summary>
              <div className="review-expanded">
                <p>
                  <strong>问题依据：</strong>当上游任务延期时，下游负责人可以在看板上直接看到风险。
                </p>
                <p>
                  <strong>回答摘要：</strong>3 名同学可建立任务依赖，并反馈看板比群聊更清楚。
                </p>
                <p>
                  <strong>证据链：</strong>材料依据已确认 · 主张已覆盖 · 支撑证据部分覆盖 · 边界/风险缺失。
                </p>
                <p>
                  <strong>建议：</strong>比较群聊和看板发现同一受阻任务所需的时间。
                </p>
              </div>
            </details>
            <details className="review-row">
              <summary>
                <span>04</span>
                <strong>方案选择</strong>
                <span className="status-tag status-muted">未评估</span>
              </summary>
              <div className="review-expanded">
                <p>本题题干与回答未在产品文档附录中提供，当前为原型，题目内容待真实生成接口接入。</p>
              </div>
            </details>
          </section>
        )}

        <div className="report-bottom-cta">
          <p>第二轮沿用相同材料、问题和评分标准。</p>
        </div>
      </main>
    </AppLayout>
  );
}
