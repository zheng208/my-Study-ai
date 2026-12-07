import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AppLayout } from "../components/AppLayout";
import { Segmented } from "../components/Segmented";
import { safeGet, safeSet } from "../lib/storage";

const example = {
  name: "课程小组协作看板",
  summary:
    "我们在软件工程课程中设计了一套课程小组协作看板，帮助 4—6 人小组集中查看任务、截止时间和彼此之间的阻塞关系。系统会用不同状态展示待办、进行中和受阻任务，并提醒成员哪一项延期会影响后续任务。",
  goal: "减少小组成员在群聊里反复确认任务状态的时间，让延期和无人负责的任务更早被发现。",
  work: "使用网页方式完成任务创建、负责人选择、截止日期和依赖关系设置。目前邀请 3 名同学进行过一次可用性试用，能够创建任务并设置依赖，但还没有完整记录任务提醒是否真的减少了逾期。",
  contribution:
    "我负责需求访谈、任务依赖关系的前端交互和试用记录整理，另外两名成员分别负责数据结构和视觉设计。",
  weakness:
    "测试人数较少，尚未证明看板提醒与课程小组延期减少之间存在明确关系。",
};

const fieldKeys = [
  "project-name",
  "project-summary",
  "project-goal",
  "project-work",
  "contribution",
  "weakness",
] as const;

type FieldKey = (typeof fieldKeys)[number];
type Fields = Record<FieldKey, string>;

const emptyFields: Fields = {
  "project-name": "",
  "project-summary": "",
  "project-goal": "",
  "project-work": "",
  contribution: "",
  weakness: "",
};

function errorId(key: FieldKey) {
  return `${key}-error`;
}

export function HomePage() {
  const [fields, setFields] = useState<Fields>(emptyFields);
  const [projectType, setProjectType] = useState("课程设计");
  const [questionCount, setQuestionCount] = useState("8");
  const [difficulty, setDifficulty] = useState("标准");
  const [privacyChecked, setPrivacyChecked] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [draftState, setDraftState] = useState("交互原型");
  const [notice, setNotice] = useState("");
  const [generation, setGeneration] = useState<{
    visible: boolean;
    attempts: number;
    phase: "loading" | "error" | "done";
  }>({ visible: false, attempts: 0, phase: "loading" });
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const restored: Fields = { ...emptyFields };
    let hasDraft = false;
    fieldKeys.forEach((key) => {
      const saved = safeGet(`defenseloop-${key}`);
      if (saved) {
        restored[key] = saved;
        hasDraft = true;
      }
    });
    setFields(restored);
    if (hasDraft) setDraftState("草稿已从此浏览器恢复");
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const updateField = (key: FieldKey, value: string) => {
    setFields((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: "" }));
    const saved = safeSet(`defenseloop-${key}`, value);
    setDraftState(saved ? "草稿已保存到此浏览器" : "交互原型 · 当前未保存");
  };

  const loadExample = () => {
    const next: Fields = {
      "project-name": example.name,
      "project-summary": example.summary,
      "project-goal": example.goal,
      "project-work": example.work,
      contribution: example.contribution,
      weakness: example.weakness,
    };
    setFields(next);
    setErrors({});
    let saved = true;
    (Object.keys(next) as FieldKey[]).forEach((key) => {
      if (!safeSet(`defenseloop-${key}`, next[key])) saved = false;
    });
    setDraftState(saved ? "示例材料已保存到此浏览器" : "示例材料已载入 · 当前未保存");
    setNotice("已载入固定示例演示数据；提交不会生成个性化问题。");
    document.getElementById("project-name")?.focus();
  };

  const validate = () => {
    const nextErrors: Record<string, string> = {};
    const name = fields["project-name"].trim();
    const summary = fields["project-summary"].trim();
    if (!name) nextErrors["project-name"] = "请填写项目名称。";
    if (summary.length < 30) {
      nextErrors["project-summary"] = summary.length
        ? `项目简介至少需要 30 个字符，当前 ${summary.length} 个。请补充项目面向谁、解决什么问题或主要做法。`
        : "请填写项目简介（至少 30 个字符）。";
    }
    if (!privacyChecked) nextErrors.privacy = "请先确认材料不包含不适合提交的个人隐私或保密信息。";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      const firstKey = nextErrors["project-name"]
        ? "project-name"
        : nextErrors["project-summary"]
          ? "project-summary"
          : "privacy-consent";
      document.getElementById(firstKey)?.focus();
      return false;
    }
    return true;
  };

  const runGeneration = () => {
    const attempts = generation.attempts + 1;
    setGeneration({ visible: true, attempts, phase: "loading" });
    setNotice("");
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(
      () => {
        setGeneration({ visible: true, attempts, phase: attempts === 1 ? "error" : "done" });
      },
      attempts === 1 ? 1100 : 800,
    );
  };

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!validate()) return;
    runGeneration();
  };

  const generationStatus =
    generation.phase === "loading"
      ? "正在根据项目材料和评分标准组织问题。（原型演示状态：随后会显示一次请求失败与重试，不会生成任何题目。）"
      : generation.phase === "error"
        ? "生成失败（原型演示状态）：问题生成接口尚未接入，本轮没有生成任何题目。"
        : "当前为交互原型，问题生成尚未接入。重试不会产生真实题目；可载入示例项目体验固定示例题。";

  return (
    <AppLayout action={{ kind: "help" }}>
      <main className="page-shell home-shell">
        <section className="intro-row" aria-labelledby="page-title">
          <div>
            <p className="eyebrow">答辩彩排 · 从材料出发</p>
            <h1 id="page-title">先让项目经得起追问。</h1>
            <p className="intro-copy">
              用你自己的材料和评分标准，完成一次会追问、能指出证据缺口的答辩彩排。
            </p>
          </div>
          <button className="button button-secondary example-shortcut" type="button" onClick={loadExample}>
            载入示例项目
          </button>
        </section>

        <div className="home-grid">
          <form className="form-panel" id="practice-form" noValidate onSubmit={submit}>
            <div className="panel-heading">
              <div>
                <p className="eyebrow">新建练习</p>
                <h2>这次要准备什么？</h2>
              </div>
              <span className="draft-state" id="draft-state" aria-live="polite">
                {draftState}
              </span>
            </div>

            <section className="form-section">
              <div className="section-title">
                <span className="section-index">01</span>
                <h3>项目定位</h3>
              </div>
              <fieldset className="field-group">
                <legend className="field-label">项目类型</legend>
                <Segmented
                  ariaLabel="项目类型"
                  options={[
                    { label: "课程设计", value: "课程设计" },
                    { label: "竞赛项目", value: "竞赛项目" },
                    { label: "毕业答辩", value: "毕业答辩" },
                    { label: "其他", value: "其他" },
                  ]}
                  value={projectType}
                  onChange={setProjectType}
                  className="project-types"
                />
              </fieldset>
              <label className="field-group" htmlFor="project-name">
                <span className="field-label">
                  项目名称 <em>必填</em>
                </span>
                <input
                  className="text-input"
                  id="project-name"
                  name="project-name"
                  placeholder="例如：课程小组协作看板"
                  autoComplete="off"
                  required
                  aria-describedby={errorId("project-name")}
                  aria-invalid={Boolean(errors["project-name"])}
                  value={fields["project-name"]}
                  onChange={(event) => updateField("project-name", event.target.value)}
                />
                <span className="field-error" id={errorId("project-name")}>
                  {errors["project-name"] ?? ""}
                </span>
              </label>
              <label className="field-group" htmlFor="project-summary">
                <span className="field-label">
                  项目简介 <em>必填</em>{" "}
                  <span className="count" id="summary-count">
                    {fields["project-summary"].length} / 5000
                  </span>
                </span>
                <textarea
                  className="text-area summary-area"
                  id="project-summary"
                  name="project-summary"
                  maxLength={5000}
                  placeholder="说明项目面向谁、解决什么问题，以及主要做法。"
                  required
                  aria-describedby={errorId("project-summary")}
                  aria-invalid={Boolean(errors["project-summary"])}
                  value={fields["project-summary"]}
                  onChange={(event) => updateField("project-summary", event.target.value)}
                />
                <span className="field-error" id={errorId("project-summary")}>
                  {errors["project-summary"] ?? ""}
                </span>
              </label>
            </section>

            <section className="form-section">
              <div className="section-title">
                <span className="section-index">02</span>
                <h3>告诉系统你做了什么</h3>
              </div>
              <div className="field-columns">
                <label className="field-group" htmlFor="project-goal">
                  <span className="field-label">项目目标</span>
                  <textarea
                    className="text-area compact-area"
                    id="project-goal"
                    placeholder="希望改变什么？"
                    value={fields["project-goal"]}
                    onChange={(event) => updateField("project-goal", event.target.value)}
                  />
                </label>
                <label className="field-group" htmlFor="project-work">
                  <span className="field-label">实现与验证</span>
                  <textarea
                    className="text-area compact-area"
                    id="project-work"
                    placeholder="做了什么，如何验证？"
                    value={fields["project-work"]}
                    onChange={(event) => updateField("project-work", event.target.value)}
                  />
                </label>
              </div>
              <details className="more-materials">
                <summary>更多材料：个人贡献、已知薄弱点</summary>
                <div className="field-columns more-fields">
                  <label className="field-group" htmlFor="contribution">
                    <span className="field-label">个人贡献</span>
                    <textarea
                      className="text-area compact-area"
                      id="contribution"
                      placeholder="你具体负责的部分"
                      value={fields.contribution}
                      onChange={(event) => updateField("contribution", event.target.value)}
                    />
                  </label>
                  <label className="field-group" htmlFor="weakness">
                    <span className="field-label">已知薄弱点</span>
                    <textarea
                      className="text-area compact-area"
                      id="weakness"
                      placeholder="尚未验证或仍有疑问的部分"
                      value={fields.weakness}
                      onChange={(event) => updateField("weakness", event.target.value)}
                    />
                  </label>
                </div>
              </details>
            </section>

            <section className="form-section rubric-section">
              <div className="section-title">
                <span className="section-index">03</span>
                <div>
                  <h3>评分标准</h3>
                  <p>沿用同一基准，才能比较两轮变化。</p>
                </div>
              </div>
              <div className="rubric-line" aria-label="评分维度与权重">
                <div>
                  <span>技术逻辑</span>
                  <strong>30%</strong>
                </div>
                <div>
                  <span>证据充分度</span>
                  <strong>30%</strong>
                </div>
                <div>
                  <span>创新表达</span>
                  <strong>20%</strong>
                </div>
                <div>
                  <span>风险应对</span>
                  <strong>20%</strong>
                </div>
              </div>
              <details className="rubric-details">
                <summary>
                  查看预设评分项 <span>7 项 · 当前已选</span>
                </summary>
                <ul className="rubric-list">
                  <li>
                    问题是否来自真实课程协作场景 <span>技术逻辑 · 10%</span>
                  </li>
                  <li>
                    是否说明目标用户和当前替代方式 <span>证据充分度 · 15%</span>
                  </li>
                  <li>
                    方案是否合理并可运行 <span>技术逻辑 · 20%</span>
                  </li>
                  <li>
                    核心流程是否完整可用 <span>技术逻辑 · 15%</span>
                  </li>
                  <li>
                    测试、数据或用户反馈是否支持结果 <span>证据充分度 · 25%</span>
                  </li>
                  <li>
                    是否说清与普通待办工具的差异 <span>创新表达 · 10%</span>
                  </li>
                  <li>
                    是否识别限制、风险和改进方向 <span>风险应对 · 5%</span>
                  </li>
                </ul>
              </details>
            </section>

            <section className="form-section settings-section">
              <div className="section-title">
                <span className="section-index">04</span>
                <h3>练习设置</h3>
              </div>
              <div className="setting-row">
                <span className="field-label">问题数量</span>
                <Segmented
                  ariaLabel="问题数量"
                  compact
                  options={[
                    { label: "8 题", value: "8" },
                    { label: "9 题", value: "9" },
                    { label: "10 题", value: "10" },
                  ]}
                  value={questionCount}
                  onChange={setQuestionCount}
                />
              </div>
              <div className="setting-row">
                <span className="field-label">难度</span>
                <Segmented
                  ariaLabel="难度"
                  compact
                  options={[
                    { label: "标准", value: "标准" },
                    { label: "严格", value: "严格" },
                  ]}
                  value={difficulty}
                  onChange={setDifficulty}
                />
              </div>
              <label className="privacy-check">
                <input
                  type="checkbox"
                  id="privacy-consent"
                  required
                  aria-describedby="privacy-error"
                  aria-invalid={Boolean(errors.privacy)}
                  checked={privacyChecked}
                  onChange={(event) => {
                    setPrivacyChecked(event.target.checked);
                    setErrors((current) => ({ ...current, privacy: "" }));
                  }}
                />
                <span>我确认材料不包含不适合提交的个人隐私或保密信息。</span>
              </label>
              <span className="field-error privacy-error" id="privacy-error">
                {errors.privacy ?? ""}
              </span>
            </section>

            <div className="form-footer">
              <p>约需 10—15 分钟完成本轮练习</p>
              <button
                className="button button-primary"
                type="submit"
                disabled={generation.visible && generation.phase === "loading"}
              >
                {generation.visible && generation.phase === "loading" ? (
                  <>
                    <span className="spinner" aria-hidden="true" />
                    正在生成问题…
                  </>
                ) : (
                  <>
                    生成我的答辩问题 <span aria-hidden="true">→</span>
                  </>
                )}
              </button>
            </div>
            <p className="form-notice" id="form-notice" role="status">
              {notice}
            </p>
            {generation.visible && (
              <section className="generation-state" id="generation-state" aria-live="polite">
                <div
                  className={`generation-panel${generation.phase === "error" ? " is-error" : ""}${generation.phase === "done" ? " is-done" : ""}`}
                >
                  <p className="generation-title">
                    {generation.phase === "loading"
                      ? generation.attempts === 1
                        ? "首次生成中"
                        : "正在重试"
                      : generation.phase === "error"
                        ? "首次生成失败"
                        : "原型状态"}
                  </p>
                  {generation.phase === "loading" && (
                    <div className="generation-skeleton" aria-hidden="true">
                      <div className="skeleton-line wide" />
                      <div className="skeleton-line" />
                      <div className="skeleton-line" />
                      <div className="skeleton-block" />
                    </div>
                  )}
                  <p
                    className={`generation-status${generation.phase === "error" ? " is-error" : ""}${generation.phase === "done" ? " is-done" : ""}`}
                  >
                    {generationStatus}
                  </p>
                  {generation.phase === "error" && (
                    <div className="generation-actions">
                      <button
                        className="button button-secondary button-small generation-retry"
                        type="button"
                        onClick={runGeneration}
                      >
                        重试生成
                      </button>
                    </div>
                  )}
                </div>
              </section>
            )}
          </form>

          <aside className="side-column" aria-label="练习辅助信息">
            <section className="side-block continue-block">
              <div className="side-block-head">
                <h2>继续上次练习</h2>
                <span className="text-label">本地记录</span>
              </div>
              <p className="empty-copy">还没有练习记录。先用示例走一遍，再换成你的材料。</p>
              <button className="button button-secondary button-small" type="button" disabled>
                暂无可继续的练习
              </button>
            </section>
            <section className="example-block">
              <div className="side-block-head">
                <span className="status-tag status-example">示例演示数据</span>
                <span className="example-ref">课程设计</span>
              </div>
              <h2>课程小组协作看板</h2>
              <p>一个适合体验“证据追问”的课程设计项目。</p>
              <button className="text-action" type="button" onClick={loadExample}>
                载入示例 <span aria-hidden="true">→</span>
              </button>
            </section>
            <section className="steps-block">
              <h2>彩排如何进行</h2>
              <ol className="steps-list">
                <li>
                  <span>01</span>放入项目材料
                </li>
                <li>
                  <span>02</span>回答问题与被追问
                </li>
                <li>
                  <span>03</span>阅读证据缺口
                </li>
                <li>
                  <span>04</span>用同一基准练第二轮
                </li>
              </ol>
            </section>
            <p className="boundary-note" id="privacy">
              系统不会替你写标准答案，也不会把 AI 反馈当作老师评分。
              <Link to="/privacy">查看隐私与数据 →</Link>
            </p>
          </aside>
        </div>
      </main>
    </AppLayout>
  );
}
