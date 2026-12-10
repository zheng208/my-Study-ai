import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import type {
  Dimension,
  ProjectSnapshot,
  Question,
  SessionDraft,
  SessionRecord,
} from "../../shared/contracts/domain";
import { AppLayout } from "../components/AppLayout";
import { Segmented } from "../components/Segmented";
import { loadSessions } from "../db/session-repository";
import { safeGet, safeSet } from "../lib/storage";
import {
  DEFAULT_RUBRIC,
  buildProjectSnapshot,
  buildSessionDraft,
  startRealGeneration,
} from "../services/generation";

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

const SUMMARY_MAX_LENGTH = 5000;
const MATERIAL_FILE_MAX_BYTES = 500 * 1024;

function titleFromText(text: string): string {
  const firstLine = text.split("\n").find((line) => line.trim().length > 0) ?? "";
  return firstLine.replace(/^[#>\-*\s]+/, "").trim().slice(0, 60);
}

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

const projectTypeLabels: Record<SessionRecord["draft"]["project"]["projectType"], string> = {
  course: "课程设计",
  competition: "竞赛项目",
  graduation: "毕业答辩",
  other: "其他",
};

const sessionStateLabels: Record<SessionRecord["state"], string> = {
  draft: "材料草稿",
  generating: "正在生成问题",
  round1_practice: "第一轮答题中",
  round1_assessing: "第一轮评估中",
  round1_report_ready: "第一轮报告已生成",
  round2_practice: "第二轮答题中",
  round2_assessing: "第二轮评估中",
  comparison_ready: "两轮对比已生成",
  failed: "上次操作失败",
};

const dimensionLabels: Record<Dimension, string> = {
  logic: "技术逻辑",
  evidence: "证据充分度",
  innovation: "创新表达",
  risk: "风险应对",
};

const projectTypeValues: Record<string, ProjectSnapshot["projectType"]> = {
  课程设计: "course",
  竞赛项目: "competition",
  毕业答辩: "graduation",
  其他: "other",
};

export function HomePage() {
  const navigate = useNavigate();
  const [fields, setFields] = useState<Fields>(emptyFields);
  const [projectType, setProjectType] = useState("课程设计");
  const [questionCount, setQuestionCount] = useState("8");
  const [difficulty, setDifficulty] = useState("标准");
  const [privacyChecked, setPrivacyChecked] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [draftState, setDraftState] = useState("本地草稿");
  const [notice, setNotice] = useState("");
  const [resumable, setResumable] = useState<SessionRecord | null>(null);
  const [resumeError, setResumeError] = useState("");
  const [exampleLoaded, setExampleLoaded] = useState(false);
  const [uploadState, setUploadState] = useState("");
  const [uploadError, setUploadError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [generation, setGeneration] = useState<{
    visible: boolean;
    attempts: number;
    phase: "loading" | "error" | "done";
    message: string;
    retryable: boolean;
    questions: Question[];
    isExample: boolean;
    sessionId: string | null;
  }>({
    visible: false,
    attempts: 0,
    phase: "loading",
    message: "",
    retryable: false,
    questions: [],
    isExample: false,
    sessionId: null,
  });
  const [retryTarget, setRetryTarget] = useState<{
    signature: string;
    session: SessionRecord;
  } | null>(null);

  const refreshResumable = () => {
    const sessions = loadSessions();
    if (!sessions.ok) {
      setResumeError("本地练习记录读取失败；已有数据未被删除，请先导出后处理。");
      return;
    }
    setResumeError("");
    const latest = [...sessions.value]
      .filter((session) => !session.isExample)
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))[0];
    setResumable(latest ?? null);
  };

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
    refreshResumable();
  }, []);

  const updateField = (key: FieldKey, value: string) => {
    setFields((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: "" }));
    setExampleLoaded(false);
    const saved = safeSet(`defenseloop-${key}`, value);
    setDraftState(saved ? "草稿已保存到此浏览器" : "当前未保存");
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
    setExampleLoaded(true);
    let saved = true;
    (Object.keys(next) as FieldKey[]).forEach((key) => {
      if (!safeSet(`defenseloop-${key}`, next[key])) saved = false;
    });
    setDraftState(saved ? "示例材料已保存到此浏览器" : "示例材料已载入 · 当前未保存");
    setNotice("已载入固定示例演示数据；用它生成的练习会标记为示例，不计入真实指标。");
    document.getElementById("project-name")?.focus();
  };

  const handleMaterialFile = async (file: File) => {
    setUploadError("");
    setUploadState("");
    const lowerName = file.name.toLowerCase();
    const isTextFile =
      lowerName.endsWith(".txt") ||
      lowerName.endsWith(".md") ||
      file.type === "text/plain" ||
      file.type === "text/markdown";
    if (!isTextFile) {
      setUploadError(
        "目前只支持 .txt / .md 纯文本文件。PDF、DOCX 和图片请先复制文本，粘贴到“项目简介”。",
      );
      return;
    }
    if (file.size > MATERIAL_FILE_MAX_BYTES) {
      setUploadError("文件超过 500 KB。请精简为纯文本后再试。");
      return;
    }

    let text: string;
    try {
      text = await file.text();
    } catch {
      setUploadError("文件读取失败，请重试，或直接把文本粘贴到“项目简介”。");
      return;
    }

    const normalized = text.replace(/\r\n?/g, "\n").trim();
    const title = titleFromText(normalized);
    const summary = normalized.slice(0, SUMMARY_MAX_LENGTH);
    if (!title || summary.length < 30) {
      setUploadError("文件内容过少（至少 30 个字符）。请补充项目材料后再试。");
      return;
    }

    setFields((current) => ({
      ...current,
      "project-name": title,
      "project-summary": summary,
    }));
    setErrors((current) => ({
      ...current,
      "project-name": "",
      "project-summary": "",
    }));
    setExampleLoaded(false);
    const saved =
      safeSet("defenseloop-project-name", title) &&
      safeSet("defenseloop-project-summary", summary);
    setDraftState(saved ? "文件材料已保存到此浏览器" : "文件材料已填入 · 当前未保存");
    setUploadState(
      normalized.length > SUMMARY_MAX_LENGTH
        ? `已读取 ${file.name}，项目简介保留前 ${SUMMARY_MAX_LENGTH} 字符。`
        : `已读取 ${file.name}（${summary.length} 字符），已填入项目名称与简介。`,
    );
    setNotice(
      "文件只在浏览器本地读取，不会上传原始文件。点击“生成我的答辩问题”后，AI 会基于这些材料生成问题。",
    );
    document.getElementById("project-name")?.focus();
  };

  const restoreSession = (session: SessionRecord) => {    const { project } = session.draft;
    setFields({
      "project-name": project.title,
      "project-summary": project.summary,
      "project-goal": project.goal,
      "project-work": project.implementation,
      contribution: project.personalContribution,
      weakness: project.knownWeaknesses,
    });
    setProjectType(projectTypeLabels[project.projectType]);
    setQuestionCount(String(session.draft.settings.questionCount));
    setDifficulty(session.draft.settings.difficulty === "strict" ? "严格" : "标准");
    setErrors({});
    setExampleLoaded(false);
    setDraftState("已从本地会话恢复材料草稿");
    setNotice("已恢复本地练习草稿；没有生成新问题，也不会改动已有报告。");
  };

  const resumeRealSession = (session: SessionRecord) => {
    if (!session.baseline) {
      restoreSession(session);
      return;
    }
    if (session.state === "comparison_ready") {
      navigate(`/compare/${session.id}`);
      return;
    }
    const pendingRound =
      session.pendingOperation?.type === "generate-report"
        ? session.pendingOperation.roundNo
        : undefined;
    if (session.state === "round2_practice" || (session.state === "failed" && pendingRound === 2)) {
      navigate(`/practice/${session.id}?round=2`);
      return;
    }
    if (session.state === "round2_assessing") {
      navigate(`/report/${session.id}?round=2`);
      return;
    }
    const latestReportRound = session.rounds
      .filter((round) => round.report !== undefined)
      .map((round) => round.roundNo)
      .sort((left, right) => left - right)
      .at(-1);
    if (latestReportRound) {
      navigate(`/report/${session.id}?round=${latestReportRound}`);
      return;
    }
    navigate(`/practice/${session.id}`);
  };

  const resumeLabel = (session: SessionRecord): string => {
    if (!session.baseline) return "继续编辑材料";
    if (session.state === "comparison_ready") return "查看两轮对比";
    const pendingRound =
      session.pendingOperation?.type === "generate-report"
        ? session.pendingOperation.roundNo
        : undefined;
    if (session.state === "round2_practice" || (session.state === "failed" && pendingRound === 2)) {
      return "继续第二轮答题";
    }
    if (session.rounds.some((round) => round.report !== undefined)) return "查看最近一轮报告";
    return "继续逐题作答";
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

  const currentSignature = () =>
    JSON.stringify({ fields, projectType, questionCount, difficulty });

  const runGeneration = async (retrySession?: SessionRecord) => {
    if (generation.visible && generation.phase === "loading") return;
    const attempts = generation.attempts + 1;
    const signature = currentSignature();
    setGeneration((current) => ({
      ...current,
      visible: true,
      attempts,
      phase: "loading",
      message: "正在根据项目材料和评分标准生成问题，通常需要数十秒。",
      retryable: false,
      sessionId: null,
    }));
    setNotice("");

    let draft: SessionDraft;
    try {
      draft = buildSessionDraft({
        project: buildProjectSnapshot({
          projectType: projectTypeValues[projectType] ?? "other",
          title: fields["project-name"].trim(),
          summary: fields["project-summary"].trim(),
          goal: fields["project-goal"].trim(),
          implementation: fields["project-work"].trim(),
          personalContribution: fields.contribution.trim(),
          knownWeaknesses: fields.weakness.trim(),
        }),
        questionCount: Number(questionCount) as 8 | 9 | 10,
        difficulty: difficulty === "严格" ? "strict" : "standard",
      });
    } catch {
      setGeneration((current) => ({
        ...current,
        visible: true,
        attempts,
        phase: "error",
        message: "材料校验失败，请检查必填项后重试。你的材料草稿已保存在此浏览器。",
        retryable: false,
        questions: [],
        sessionId: null,
      }));
      return;
    }

    const result = await startRealGeneration({
      draft,
      isExample: exampleLoaded,
      retrySession,
    });

    if (result.ok) {
      const questions = result.session.baseline?.questionSet.questions ?? [];
      setRetryTarget(null);
      setGeneration((current) => ({
        ...current,
        visible: true,
        attempts,
        phase: "done",
        message: `已生成 ${questions.length} 个材料锚定问题，并保存了同一基准的题集与哈希。`,
        retryable: false,
        questions,
        isExample: result.session.isExample,
        sessionId: result.session.id,
      }));
      setNotice(
        result.session.isExample
          ? "本次练习标记为示例会话，不计入真实指标。"
          : "题库已保存到此浏览器；刷新后可从“继续上次练习”恢复。",
      );
      refreshResumable();
      return;
    }

    setRetryTarget(result.session ? { signature, session: result.session } : null);
    setGeneration((current) => ({
      ...current,
      visible: true,
      attempts,
      phase: "error",
      message: `${result.message} 你的材料草稿已保存在此浏览器。`,
      retryable: result.retryable,
      questions: [],
      sessionId: null,
    }));
    refreshResumable();
  };

  const retryGeneration = () => {
    const reusable =
      retryTarget &&
      retryTarget.signature === currentSignature() &&
      retryTarget.session.state === "failed"
        ? retryTarget.session
        : undefined;
    void runGeneration(reusable);
  };

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (generation.visible && generation.phase === "loading") return;
    if (!validate()) return;
    void runGeneration();
  };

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

            <div className="material-upload">
              <div>
                <p className="material-upload-title">从文本文件导入材料（可选）</p>
                <p className="material-upload-hint" id="material-file-hint">
                  支持 .txt / .md，浏览器在本地读取后填入项目名称与简介。PDF、DOCX 和图片暂不支持，请复制文本后粘贴。
                </p>
              </div>
              <div className="material-upload-row">
                <button
                  className="button button-secondary button-small"
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                >
                  选择文本文件
                </button>
                <input
                  ref={fileInputRef}
                  className="file-input-hidden"
                  id="material-file"
                  type="file"
                  accept=".txt,.md,text/plain,text/markdown"
                  aria-describedby="material-file-hint material-file-error"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) void handleMaterialFile(file);
                  }}
                />
                <span className="material-upload-state" aria-live="polite">
                  {uploadState}
                </span>
              </div>
              <span className="field-error" id="material-file-error">
                {uploadError}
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
                  查看预设评分项 <span>{DEFAULT_RUBRIC.criteria.length} 项 · 当前已选</span>
                </summary>
                <ul className="rubric-list">
                  {DEFAULT_RUBRIC.criteria.map((criterion) => (
                    <li key={criterion.id}>
                      {criterion.label}{" "}
                      <span>
                        {dimensionLabels[criterion.dimension]} ·{" "}
                        {Math.round(criterion.weight * 100)}%
                      </span>
                    </li>
                  ))}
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
                        ? "正在生成问题"
                        : "正在重试"
                      : generation.phase === "error"
                        ? "生成失败"
                        : "问题已生成"}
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
                    {generation.message}
                  </p>
                  {generation.phase === "done" && (
                    <>
                      {generation.isExample && (
                        <p className="generated-question-note">示例演示数据 · 不计入真实指标</p>
                      )}
                      <ol className="generated-question-list">
                        {generation.questions.map((question) => (
                          <li key={question.id}>
                            <strong>
                              {question.order}. {question.text}
                            </strong>
                            <span className="generated-question-meta">
                              {dimensionLabels[question.dimension]} · 依据：
                              {question.grounding[0]?.sourceQuote ?? "材料原文"}
                            </span>
                          </li>
                        ))}
                      </ol>
                      <div className="generation-actions">
                        {generation.sessionId ? (
                          <Link
                            className="button button-primary button-small"
                            to={`/practice/${generation.sessionId}`}
                          >
                            开始逐题作答 <span aria-hidden="true">→</span>
                          </Link>
                        ) : (
                          <p className="generated-question-note">
                            题集与基线已保存；刷新后可从“继续上次练习”恢复。
                          </p>
                        )}
                      </div>
                    </>
                  )}
                  {generation.phase === "error" && generation.retryable && (
                    <div className="generation-actions">
                      <button
                        className="button button-secondary button-small generation-retry"
                        type="button"
                        onClick={retryGeneration}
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
              {resumable ? (
                <>
                  <p className="empty-copy">
                    {resumable.name} · {sessionStateLabels[resumable.state]}
                  </p>
                  <button
                    className="button button-secondary button-small"
                    type="button"
                    onClick={() => resumeRealSession(resumable)}
                  >
                    {resumeLabel(resumable)}
                  </button>
                </>
              ) : (
                <>
                  <p className="empty-copy">
                    {resumeError || "还没有练习记录。先用示例走一遍，再换成你的材料。"}
                  </p>
                  <button
                    className="button button-secondary button-small"
                    type="button"
                    disabled
                  >
                    {resumeError ? "本地记录不可用" : "暂无可继续的练习"}
                  </button>
                </>
              )}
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
              <Link to="/about">了解产品与 AI 边界 →</Link>
            </p>
          </aside>
        </div>
      </main>
    </AppLayout>
  );
}
