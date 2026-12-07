import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AppLayout } from "../components/AppLayout";
import type { CSSProperties } from "react";

const barStyle = (value: string): CSSProperties => ({ "--value": value }) as CSSProperties;

const dimensions = [
  { name: "技术逻辑", first: 72, second: 79, delta: "+7" },
  { name: "证据充分度", first: 54, second: 73, delta: "+19" },
  { name: "创新表达", first: 69, second: 72, delta: "+3" },
  { name: "风险应对", first: 63, second: 70, delta: "+7" },
];

export function ComparePage() {
  const [searchParams] = useSearchParams();
  const initiallyEmpty = searchParams.get("state") === "empty";
  const [showExample, setShowExample] = useState(!initiallyEmpty);

  const contentVisible = !initiallyEmpty || showExample;

  return (
    <AppLayout action={{ kind: "link", label: "返回报告", to: "/report" }}>
      <main className="page-shell compare-shell">
        <div className="crumb">
          课程小组协作看板 <span>/</span> 两轮对比
        </div>
        {contentVisible && (
          <div className="compare-rule">
            <span className="status-tag status-example">示例演示数据</span>
            <span className="status-tag status-example">两轮使用同一题集与评分标准</span>
          </div>
        )}

        <section className="report-heading">
          <div>
            <p className="eyebrow">答辩彩排 · 变化回看</p>
            <h1>{contentVisible ? "第二轮，证据更完整了。" : "完成第二轮后，这里会出现对比。"}</h1>
            <p>
              {contentVisible
                ? "综合分提升 11 分，证据覆盖率提升 19 个百分点，高风险缺口从 4 个降到 2 个。"
                : "第二轮还没有完成，当前没有可比较的两轮数据。"}
            </p>
          </div>
          <Link className="button button-primary" to="/">
            开始新的练习 <span aria-hidden="true">→</span>
          </Link>
        </section>

        {initiallyEmpty && !showExample && (
          <section className="compare-empty-state" role="status">
            <h2>第二轮尚未完成</h2>
            <p>对比需要同一套题目下的两轮回答。你可以继续第二轮，或查看产品文档附录提供的示例对比。</p>
            <div className="empty-actions">
              <Link className="button button-primary" to="/practice?round=2">
                继续第二轮 <span aria-hidden="true">→</span>
              </Link>
              <button className="button button-secondary" type="button" onClick={() => setShowExample(true)}>
                查看示例对比
              </button>
            </div>
            <p className="empty-note">示例对比展示固定演示数据，不代表当前练习结果。</p>
          </section>
        )}

        {contentVisible && (
          <>
            <section className="comparison-metrics" aria-label="两轮主要指标">
              <div className="metric-cell">
                <span>综合分</span>
                <div>
                  <small>67</small>
                  <b aria-hidden="true">→</b>
                  <strong>78</strong>
                </div>
                <em>+11</em>
              </div>
              <div className="metric-cell">
                <span>证据覆盖率</span>
                <div>
                  <small>54%</small>
                  <b aria-hidden="true">→</b>
                  <strong>73%</strong>
                </div>
                <em>+19 个百分点</em>
              </div>
              <div className="metric-cell">
                <span>高风险缺口</span>
                <div>
                  <small>4</small>
                  <b aria-hidden="true">→</b>
                  <strong>2</strong>
                </div>
                <em>减少 2 项</em>
              </div>
            </section>

            <section className="paired-score-section">
              <div className="section-title">
                <span className="section-index">01</span>
                <div>
                  <h2>四个评分维度的变化</h2>
                  <p>每行同时展示两轮分数，便于看见提升来自哪里。</p>
                </div>
              </div>
              <div className="paired-chart">
                <div className="chart-legend">
                  <span>
                    <i className="legend-first" />
                    第一轮
                  </span>
                  <span>
                    <i className="legend-second" />
                    第二轮
                  </span>
                </div>
                {dimensions.map((dimension) => (
                  <div className="paired-row" key={dimension.name}>
                    <strong>{dimension.name}</strong>
                    <div className="bar-pair">
                      <div className="bar-track">
                        <span className="bar-first" style={barStyle(`${dimension.first}%`)} />
                      </div>
                      <b>{dimension.first}</b>
                      <div className="bar-track">
                        <span className="bar-second" style={barStyle(`${dimension.second}%`)} />
                      </div>
                      <b>{dimension.second}</b>
                    </div>
                    <em>{dimension.delta}</em>
                  </div>
                ))}
              </div>
            </section>

            <section className="compare-detail-grid">
              <div className="change-section">
                <div className="section-title">
                  <span className="section-index">02</span>
                  <div>
                    <h2>改变了什么</h2>
                    <p>来自两轮回答中的证据变化</p>
                  </div>
                </div>
                <ol className="change-list">
                  <li>
                    <span>01</span>
                    <p>结果证据从“觉得更清楚”变成具体的任务发现时间对比。</p>
                  </li>
                  <li>
                    <span>02</span>
                    <p>补充了依赖识别失败和提醒误报时的处理。</p>
                  </li>
                </ol>
              </div>
              <aside className="still-missing">
                <div className="section-title">
                  <span className="section-index">03</span>
                  <div>
                    <h2>仍需补充</h2>
                  </div>
                </div>
                <p className="missing-lead">仍缺一次更大样本的真实任务测试。</p>
                <p>当前只有 3 名同学试用，结论仍应保持克制。</p>
                <div className="self-report">
                  <span className="status-tag status-review">自报补充信息</span>
                  <strong>3 处回答 / 材料 · 约 25 分钟</strong>
                  <small>此数据由用户自行填写，不参与综合评分。</small>
                </div>
              </aside>
            </section>

            <section className="compare-evidence">
              <div className="section-title">
                <span className="section-index">04</span>
                <div>
                  <h2>证据链变化 · 问题 03</h2>
                  <p>同一问题、同一证据节点，对照两轮回答</p>
                </div>
              </div>
              <div className="evidence-compare-grid">
                <article>
                  <h3>第一轮</h3>
                  <blockquote>“3 名同学觉得比群聊更清楚。”</blockquote>
                  <ol className="evidence-spine">
                    <li className="spine-node covered">
                      <span className="node-mark" />
                      <div>
                        <strong>材料依据</strong>
                        <span className="node-status">已确认</span>
                      </div>
                    </li>
                    <li className="spine-node covered">
                      <span className="node-mark" />
                      <div>
                        <strong>你的主张</strong>
                        <span className="node-status">已覆盖</span>
                      </div>
                    </li>
                    <li className="spine-node partial">
                      <span className="node-mark" />
                      <div>
                        <strong>支撑证据</strong>
                        <span className="node-status">部分覆盖</span>
                      </div>
                    </li>
                    <li className="spine-node missing">
                      <span className="node-mark" />
                      <div>
                        <strong>边界 / 风险</strong>
                        <span className="node-status">缺失</span>
                      </div>
                    </li>
                  </ol>
                </article>
                <article>
                  <h3>第二轮</h3>
                  <blockquote>结果证据改为具体的任务发现时间对比；补充依赖识别失败和提醒误报时的处理。</blockquote>
                  <ol className="evidence-spine">
                    <li className="spine-node covered">
                      <span className="node-mark" />
                      <div>
                        <strong>材料依据</strong>
                        <span className="node-status">已确认</span>
                      </div>
                    </li>
                    <li className="spine-node covered">
                      <span className="node-mark" />
                      <div>
                        <strong>你的主张</strong>
                        <span className="node-status">已覆盖</span>
                      </div>
                    </li>
                    <li className="spine-node covered">
                      <span className="node-mark" />
                      <div>
                        <strong>支撑证据</strong>
                        <span className="node-status">已覆盖</span>
                      </div>
                    </li>
                    <li className="spine-node partial">
                      <span className="node-mark" />
                      <div>
                        <strong>边界 / 风险</strong>
                        <span className="node-status">仍需补充</span>
                      </div>
                    </li>
                  </ol>
                </article>
              </div>
            </section>

            <div className="report-bottom-cta">
              <p>练习记录保存在当前浏览器。</p>
              <Link className="button button-secondary" to="/">
                开始新的练习 <span aria-hidden="true">→</span>
              </Link>
            </div>
          </>
        )}
      </main>
    </AppLayout>
  );
}
