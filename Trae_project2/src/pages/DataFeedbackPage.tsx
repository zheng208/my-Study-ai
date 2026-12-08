import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AppLayout } from "../components/AppLayout";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Segmented } from "../components/Segmented";
import { SESSION_DRAFT_MIRROR_PREFIX } from "../db/session-repository";
import type { SessionSummary } from "../db/session-repository";
import {
  FEEDBACK_KEY,
  SELF_REPORT_KEY,
  downloadJson,
  formatTime,
  recordLabels,
  truncate,
  writeList,
  type FeedbackEntry,
  type SelfReportEntry,
} from "../lib/storage";
import {
  buildDataExport,
  clearAllData,
  dataManagementErrorMessage,
  deleteLocalRecord,
  deleteSessionData,
  listLocalRecords,
  listSummaries,
  readFeedbackList,
  readSelfReportList,
  type LocalRecord,
} from "../services/data-management";

const relevanceOptions = ["1", "2", "3", "4", "5"].map((value) => ({ label: value, value }));
const weakPointOptions = ["0", "1", "2", "3 个及以上"].map((value) => ({ label: value, value }));
const willingOptions = ["愿意", "不确定", "不愿意"].map((value) => ({ label: value, value }));
const helpfulOptions = ["项目依据", "证据追问", "答辩报告", "二轮对比"].map((value) => ({
  label: value,
  value,
}));
const changesCountOptions = ["0", "1—2", "3—5", "5 处以上"].map((value) => ({ label: value, value }));
const changesTimeOptions = ["10 分钟以内", "10—30 分钟", "30—60 分钟", "60 分钟以上"].map(
  (value) => ({ label: value, value }),
);

const sessionStateLabels: Record<SessionSummary["state"], string> = {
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

type ConfirmState =
  | { kind: "session"; sessionId: string; label: string }
  | { kind: "record"; key: string; label: string }
  | { kind: "clear" };

function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("zh-CN", { hour12: false });
}

function recordLabel(key: string): string {
  if (key.startsWith(SESSION_DRAFT_MIRROR_PREFIX)) return "未提交回答草稿";
  return recordLabels[key] ?? key.replace("defenseloop-", "");
}

export function DataFeedbackPage() {
  const [status, setStatus] = useState("");
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [sessionError, setSessionError] = useState("");
  const [records, setRecords] = useState<LocalRecord[]>([]);
  const [recordError, setRecordError] = useState("");
  const [feedbackList, setFeedbackList] = useState<FeedbackEntry[]>([]);
  const [selfReportList, setSelfReportList] = useState<SelfReportEntry[]>([]);
  const [feedbackListError, setFeedbackListError] = useState("");
  const [selfReportListError, setSelfReportListError] = useState("");
  const [relevance, setRelevance] = useState("");
  const [weakPoints, setWeakPoints] = useState("");
  const [willing, setWilling] = useState("");
  const [mostHelpful, setMostHelpful] = useState("");
  const [changesCount, setChangesCount] = useState("");
  const [changesTime, setChangesTime] = useState("");
  const [feedbackNote, setFeedbackNote] = useState("");
  const [feedbackError, setFeedbackError] = useState("");
  const [selfReportText, setSelfReportText] = useState("");
  const [selfReportError, setSelfReportError] = useState("");
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);

  const refresh = () => {
    const summaryResult = listSummaries();
    if (summaryResult.ok) {
      setSessions(summaryResult.value);
      setSessionError("");
    } else {
      setSessions([]);
      setSessionError(dataManagementErrorMessage(summaryResult.errorCode));
    }

    const recordResult = listLocalRecords();
    if (recordResult.ok) {
      setRecords(recordResult.value);
      setRecordError("");
    } else {
      setRecords([]);
      setRecordError(dataManagementErrorMessage(recordResult.errorCode));
    }

    const feedbackResult = readFeedbackList();
    if (feedbackResult.ok) {
      setFeedbackList(feedbackResult.value);
      setFeedbackListError("");
    } else {
      setFeedbackList([]);
      setFeedbackListError(dataManagementErrorMessage(feedbackResult.errorCode));
    }

    const selfReportResult = readSelfReportList();
    if (selfReportResult.ok) {
      setSelfReportList(selfReportResult.value);
      setSelfReportListError("");
    } else {
      setSelfReportList([]);
      setSelfReportListError(dataManagementErrorMessage(selfReportResult.errorCode));
    }
  };

  useEffect(() => {
    refresh();
  }, []);

  const exportRecords = () => {
    const exported = buildDataExport();
    if (!exported.ok) {
      setStatus(`导出失败：${dataManagementErrorMessage(exported.errorCode)}`);
      return;
    }

    const payload = exported.value;
    const otherCount = Object.keys(payload.otherLocalRecords).length;
    const total =
      payload.realSessions.length +
      payload.exampleSessions.length +
      otherCount +
      payload.feedback.length +
      payload.selfReport.length;
    if (total === 0) {
      setStatus("当前浏览器没有可导出的练习记录。");
      return;
    }

    const ok = downloadJson(payload, "答辩雷达练习记录.json");
    setStatus(
      ok
        ? `已导出 ${payload.realSessions.length} 个真实会话、${payload.exampleSessions.length} 个示例会话和 ${otherCount} 条其他记录；导出仅来自本浏览器。`
        : "导出失败：当前环境不允许下载文件；本地数据未被删除。",
    );
  };

  const saveFeedback = () => {
    if (feedbackListError) {
      setFeedbackError(feedbackListError);
      return;
    }
    if (!relevance) {
      setFeedbackError("请先选择「问题与我的项目相关性」的评分（1—5）。");
      return;
    }
    const entry: FeedbackEntry = {
      relevance,
      weakPointsFound: weakPoints,
      willing,
      mostHelpful,
      changesCount,
      changesTime,
      note: feedbackNote.trim(),
      time: formatTime(),
    };
    const next = [entry, ...feedbackList];
    if (!writeList(FEEDBACK_KEY, next)) {
      setStatus("保存失败：当前浏览器不允许本地存储，反馈未保存；页面上的内容仍然保留。");
      return;
    }
    setFeedbackList(next);
    setRelevance("");
    setWeakPoints("");
    setWilling("");
    setMostHelpful("");
    setChangesCount("");
    setChangesTime("");
    setFeedbackNote("");
    setFeedbackError("");
    setStatus("反馈已保存在本浏览器。修改处数与用时为用户自报数据，不参与评分。");
  };

  const saveSelfReport = () => {
    if (selfReportListError) {
      setSelfReportError(selfReportListError);
      return;
    }
    const value = selfReportText.trim();
    if (!value) {
      setSelfReportError("请先填写自报修改内容。");
      return;
    }
    const next = [{ text: value, time: formatTime() }, ...selfReportList];
    if (!writeList(SELF_REPORT_KEY, next)) {
      setStatus("保存失败：当前浏览器不允许本地存储，自报修改未保存；页面上的内容仍然保留。");
      return;
    }
    setSelfReportList(next);
    setSelfReportText("");
    setSelfReportError("");
    setStatus("自报修改已保存在本浏览器；自报内容不参与评分。");
  };

  const deleteFeedback = (index: number) => {
    const next = feedbackList.filter((_, itemIndex) => itemIndex !== index);
    if (!writeList(FEEDBACK_KEY, next)) {
      setStatus("删除失败：本地存储不可用，这条反馈仍然保留。");
      return;
    }
    setFeedbackList(next);
    setStatus("已删除这条反馈记录（仅本浏览器）。");
  };

  const deleteSelfReport = (index: number) => {
    const next = selfReportList.filter((_, itemIndex) => itemIndex !== index);
    if (!writeList(SELF_REPORT_KEY, next)) {
      setStatus("删除失败：本地存储不可用，这条自报修改仍然保留。");
      return;
    }
    setSelfReportList(next);
    setStatus("已删除这条自报修改（仅本浏览器）。");
  };

  const runConfirmedAction = () => {
    if (!confirmState) return;

    if (confirmState.kind === "clear") {
      const result = clearAllData();
      if (!result.ok) {
        setStatus(`清除失败：${dataManagementErrorMessage(result.errorCode)}`);
        setConfirmState(null);
        return;
      }
      refresh();
      setConfirmState(null);
      setStatus(`已清除本浏览器的全部答辩雷达记录（共 ${result.value.cleared} 项）。`);
      return;
    }

    if (confirmState.kind === "session") {
      const label = confirmState.label;
      const result = deleteSessionData(confirmState.sessionId);
      if (!result.ok) {
        setStatus(`删除失败：${dataManagementErrorMessage(result.errorCode)}`);
        setConfirmState(null);
        return;
      }
      refresh();
      setConfirmState(null);
      setStatus(
        result.value.removed
          ? `已删除会话「${label}」及其未提交草稿。`
          : "该会话已不存在，已刷新列表。",
      );
      return;
    }

    const result = deleteLocalRecord(confirmState.key);
    if (!result.ok) {
      setStatus(`删除失败：${dataManagementErrorMessage(result.errorCode)}`);
      setConfirmState(null);
      return;
    }
    refresh();
    setConfirmState(null);
    setStatus(result.value.removed ? "已删除这条本地记录（仅本浏览器）。" : "该记录已不存在。");
  };

  const confirmCopy =
    confirmState === null
      ? null
      : confirmState.kind === "clear"
        ? {
            title: "全部清除本地记录？",
            description:
              "将删除本浏览器保存的全部答辩雷达记录：会话、未提交草稿、旧版本数据、反馈和自报修改。删除后无法恢复。",
            confirmLabel: "全部清除",
          }
        : confirmState.kind === "session"
          ? {
              title: `删除会话「${confirmState.label}」？`,
              description:
                "将删除该会话的项目材料、回答、评估、报告和未提交草稿。其他会话不受影响，删除后无法恢复。",
              confirmLabel: "删除会话",
            }
          : {
              title: `删除记录「${confirmState.label}」？`,
              description: "仅删除这一条本地记录，其他数据不受影响，删除后无法恢复。",
              confirmLabel: "删除记录",
            };

  return (
    <AppLayout action={{ kind: "help" }}>
      <main className="page-shell data-shell" id="data-feedback-main">
        <div className="crumb">
          答辩雷达 <span>/</span> 数据与反馈
        </div>
        <span className="status-tag status-review">本地数据 · 无需账号</span>

        <section className="report-heading">
          <div>
            <p className="eyebrow">答辩彩排 · 本地数据</p>
            <h1>你的练习数据，留在本机。</h1>
            <p>练习记录只保存在当前浏览器；没有账号，也没有云端同步。下面的操作都只作用于本浏览器。</p>
          </div>
        </section>

        <p className="data-status" id="data-status" role="status">
          {status}
        </p>

        <section className="data-section">
          <div className="section-title">
            <span className="section-index">01</span>
            <div>
              <h2>真实练习会话</h2>
              <p>这里列出当前浏览器保存的正式会话，包括已完成和中断的练习。</p>
            </div>
          </div>
          {sessionError ? (
            <p className="field-error" role="alert">
              {sessionError}
            </p>
          ) : null}
          <ul className="record-list" id="session-list">
            {sessions.length ? (
              sessions.map((session) => (
                <li key={session.id}>
                  <div>
                    <span className="record-key">{session.name}</span>
                    <span className="record-value" title={session.id}>
                      状态：{sessionStateLabels[session.state]} · {session.roundCount} 轮 ·{" "}
                      {session.hasReport ? "已生成报告" : "尚无报告"} · 更新于{" "}
                      {formatDateTime(session.updatedAt)}
                    </span>
                    {session.isExample ? <small>示例演示数据，不计入真实指标</small> : null}
                  </div>
                  <button
                    className="record-delete"
                    type="button"
                    aria-label={`删除会话：${session.name}`}
                    onClick={() =>
                      setConfirmState({ kind: "session", sessionId: session.id, label: session.name })
                    }
                  >
                    删除会话
                  </button>
                </li>
              ))
            ) : (
              <li className="record-empty">
                {sessionError
                  ? "会话列表暂时无法读取。"
                  : "当前浏览器还没有正式练习会话。生成问题或开始作答后，这里会列出实际保存的内容。"}
              </li>
            )}
          </ul>
        </section>

        <section className="data-section">
          <div className="section-title">
            <span className="section-index">02</span>
            <div>
              <h2>其他本地记录</h2>
              <p>旧版本材料、回答草稿和迁移快照。正式会话请在上方管理。</p>
            </div>
          </div>
          {recordError ? (
            <p className="field-error" role="alert">
              {recordError}
            </p>
          ) : null}
          <ul className="record-list" id="record-list">
            {records.length ? (
              records.map((record) => (
                <li key={record.key}>
                  <div>
                    <span className="record-key">{recordLabel(record.key)}</span>
                    {record.value ? (
                      <span className="record-value" title={record.value}>
                        {truncate(record.value)}
                      </span>
                    ) : null}
                  </div>
                  <button
                    className="record-delete"
                    type="button"
                    aria-label={`删除本地记录：${recordLabel(record.key)}`}
                    onClick={() =>
                      setConfirmState({
                        kind: "record",
                        key: record.key,
                        label: recordLabel(record.key),
                      })
                    }
                  >
                    单条删除
                  </button>
                </li>
              ))
            ) : (
              <li className="record-empty">没有其他本地记录。</li>
            )}
          </ul>
        </section>

        <section className="data-section">
          <div className="section-title">
            <span className="section-index">03</span>
            <div>
              <h2>导出当前记录</h2>
              <p>导出内容仅来自本浏览器；云端备份尚未接入。</p>
            </div>
          </div>
          <p className="data-lead">
            把已保存的正式会话、示例会话、旧版本记录、反馈和自报修改导出为一个 JSON 文件，便于自己留档。示例会话会单独列出，不会被当作真实指标。
          </p>
          <div className="data-actions">
            <button
              className="button button-secondary"
              id="export-button"
              type="button"
              onClick={exportRecords}
            >
              导出为 JSON 文件 <span aria-hidden="true">↓</span>
            </button>
          </div>
        </section>

        <section className="data-section">
          <div className="section-title">
            <span className="section-index">04</span>
            <div>
              <h2>试用反馈</h2>
              <p>记录你在试用中遇到的问题或建议。</p>
            </div>
          </div>
          {feedbackListError ? (
            <p className="field-error" role="alert">
              {feedbackListError}
            </p>
          ) : null}
          <div className="inline-field feedback-form" id="feedback-form">
            <fieldset className="field-group feedback-fieldset">
              <legend className="field-label">
                问题与我的项目相关性 <em>必选</em>
              </legend>
              <Segmented
                ariaLabel="问题与我的项目相关性 1 到 5 分"
                options={relevanceOptions}
                value={relevance}
                onChange={setRelevance}
                className="feedback-segment"
              />
            </fieldset>
            <fieldset className="field-group feedback-fieldset">
              <legend className="field-label">这次是否发现了此前没注意的薄弱点</legend>
              <Segmented
                ariaLabel="发现的薄弱点数量"
                options={weakPointOptions}
                value={weakPoints}
                onChange={setWeakPoints}
                className="feedback-segment"
              />
            </fieldset>
            <fieldset className="field-group feedback-fieldset">
              <legend className="field-label">是否愿意再练一轮</legend>
              <Segmented
                ariaLabel="是否愿意再练一轮"
                options={willingOptions}
                value={willing}
                onChange={setWilling}
                className="feedback-segment"
              />
            </fieldset>
            <fieldset className="field-group feedback-fieldset">
              <legend className="field-label">最有帮助的功能</legend>
              <Segmented
                ariaLabel="最有帮助的功能"
                options={helpfulOptions}
                value={mostHelpful}
                onChange={setMostHelpful}
                className="feedback-segment"
              />
            </fieldset>
            <fieldset className="field-group feedback-fieldset">
              <legend className="field-label">
                二轮前实际修改处数 <span className="count">用户自报</span>
              </legend>
              <Segmented
                ariaLabel="二轮前实际修改处数，用户自报"
                options={changesCountOptions}
                value={changesCount}
                onChange={setChangesCount}
                className="feedback-segment"
              />
            </fieldset>
            <fieldset className="field-group feedback-fieldset">
              <legend className="field-label">
                实际修改用时 <span className="count">用户自报</span>
              </legend>
              <Segmented
                ariaLabel="实际修改用时，用户自报"
                options={changesTimeOptions}
                value={changesTime}
                onChange={setChangesTime}
                className="feedback-segment"
              />
            </fieldset>
            <label className="field-group" htmlFor="feedback-text">
              <span className="field-label">
                补充说明 <span className="count">可选自由文本</span>
              </span>
              <textarea
                className="text-area"
                id="feedback-text"
                placeholder="例如：哪一步让你困惑？哪个状态和预期不一致？"
                aria-describedby="feedback-error"
                value={feedbackNote}
                onChange={(event) => {
                  setFeedbackNote(event.target.value);
                  setFeedbackError("");
                }}
              />
              <span className="field-error" id="feedback-error">
                {feedbackError}
              </span>
            </label>
            <div className="data-actions">
              <button
                className="button button-primary"
                id="feedback-submit"
                type="button"
                disabled={Boolean(feedbackListError)}
                onClick={saveFeedback}
              >
                保存反馈
              </button>
            </div>
            <p className="data-lead">
              反馈只保存在本浏览器，不会发送给任何服务。修改处数与用时为用户自报数据，不参与评分。
            </p>
          </div>
        </section>

        <section className="data-section">
          <div className="section-title">
            <span className="section-index">05</span>
            <div>
              <h2>自报修改</h2>
              <p>自己补充说明本轮练习之外的修改。</p>
            </div>
          </div>
          {selfReportListError ? (
            <p className="field-error" role="alert">
              {selfReportListError}
            </p>
          ) : null}
          <div className="inline-field">
            <label className="field-group" htmlFor="selfreport-text">
              <span className="field-label">
                自报修改 <em>必填</em>
              </span>
              <textarea
                className="text-area"
                id="selfreport-text"
                placeholder="例如：答辩后根据建议补充了哪项测试或材料。"
                aria-describedby="selfreport-error"
                aria-invalid={Boolean(selfReportError)}
                value={selfReportText}
                onChange={(event) => {
                  setSelfReportText(event.target.value);
                  setSelfReportError("");
                }}
              />
              <span className="field-error" id="selfreport-error">
                {selfReportError}
              </span>
            </label>
            <div className="data-actions">
              <button
                className="button button-primary"
                id="selfreport-submit"
                type="button"
                disabled={Boolean(selfReportListError)}
                onClick={saveSelfReport}
              >
                保存自报修改
              </button>
            </div>
            <p className="data-lead">
              <span className="status-tag status-review">自报补充信息</span> 自报内容不参与综合评分。
            </p>
          </div>
        </section>

        <section className="data-section">
          <div className="section-title">
            <span className="section-index">06</span>
            <div>
              <h2>反馈与自报记录</h2>
              <p>每条记录都可以单独删除。</p>
            </div>
          </div>
          <h3 className="component-subheading">反馈记录</h3>
          <ul className="record-list" id="feedback-list">
            {feedbackList.length ? (
              feedbackList.map((item, index) => (
                <li key={`${item.time}-${index}`}>
                  <div>
                    <p className="record-entry-text">
                      {[
                        `相关性 ${item.relevance}/5`,
                        item.weakPointsFound ? `新发现薄弱点 ${item.weakPointsFound}` : "",
                        item.willing ? `再练一轮：${item.willing}` : "",
                        item.mostHelpful ? `最有帮助：${item.mostHelpful}` : "",
                        item.changesCount ? `二轮前修改：${item.changesCount}（用户自报）` : "",
                        item.changesTime ? `修改用时：${item.changesTime}（用户自报）` : "",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    {item.note && <p className="record-entry-text record-entry-note">{item.note}</p>}
                    <small>{item.time}</small>
                  </div>
                  <button
                    className="record-delete"
                    type="button"
                    aria-label={`删除这条反馈记录：相关性 ${item.relevance}/5`}
                    onClick={() => deleteFeedback(index)}
                  >
                    单条删除
                  </button>
                </li>
              ))
            ) : (
              <li className="record-empty">还没有反馈记录。</li>
            )}
          </ul>
          <h3 className="component-subheading">自报修改记录</h3>
          <ul className="record-list" id="selfreport-list">
            {selfReportList.length ? (
              selfReportList.map((item, index) => (
                <li key={`${item.time}-${index}`}>
                  <div>
                    <p className="record-entry-text">{item.text}</p>
                    <small>{item.time}</small>
                  </div>
                  <button
                    className="record-delete"
                    type="button"
                    aria-label={`删除这条自报修改：${item.text.slice(0, 12)}`}
                    onClick={() => deleteSelfReport(index)}
                  >
                    单条删除
                  </button>
                </li>
              ))
            ) : (
              <li className="record-empty">还没有自报修改记录。</li>
            )}
          </ul>
        </section>

        <section className="data-section">
          <div className="section-title">
            <span className="section-index">07</span>
            <div>
              <h2>全部清除</h2>
            </div>
          </div>
          <div className="danger-zone">
            <p>
              将删除本浏览器保存的全部答辩雷达记录：会话、未提交草稿、旧版本数据、反馈与自报修改。删除后无法恢复。
            </p>
            <div className="data-actions">
              <button
                className="button-danger-solid button"
                id="clear-all-button"
                type="button"
                onClick={() => setConfirmState({ kind: "clear" })}
              >
                全部清除…
              </button>
            </div>
          </div>
        </section>

        <div className="report-bottom-cta">
          <p>想了解哪些材料会被发送给模型？见隐私与数据页。</p>
          <Link className="button button-secondary" to="/privacy">
            查看隐私与数据 <span aria-hidden="true">→</span>
          </Link>
        </div>

        <ConfirmDialog
          open={confirmState !== null}
          title={confirmCopy?.title ?? ""}
          description={confirmCopy?.description ?? ""}
          confirmLabel={confirmCopy?.confirmLabel ?? "确认"}
          onCancel={() => setConfirmState(null)}
          onConfirm={runConfirmedAction}
        />
      </main>
    </AppLayout>
  );
}
