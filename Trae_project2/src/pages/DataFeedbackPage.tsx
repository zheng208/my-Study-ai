import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AppLayout } from "../components/AppLayout";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Segmented } from "../components/Segmented";
import {
  FEEDBACK_KEY,
  SELF_REPORT_KEY,
  clearAllLocalData,
  downloadJson,
  formatTime,
  listRecords,
  readList,
  recordLabels,
  safeRemove,
  truncate,
  writeList,
  type FeedbackEntry,
  type SelfReportEntry,
} from "../lib/storage";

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

export function DataFeedbackPage() {
  const [status, setStatus] = useState("");
  const [records, setRecords] = useState(() => listRecords());
  const [feedbackList, setFeedbackList] = useState<FeedbackEntry[]>(() =>
    readList<FeedbackEntry>(FEEDBACK_KEY),
  );
  const [selfReportList, setSelfReportList] = useState<SelfReportEntry[]>(() =>
    readList<SelfReportEntry>(SELF_REPORT_KEY),
  );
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
  const [confirmOpen, setConfirmOpen] = useState(false);

  const totalRecords = records.length + feedbackList.length + selfReportList.length;
  const visibleRecords = useMemo(() => records, [records]);

  const refresh = () => {
    setRecords(listRecords());
    setFeedbackList(readList<FeedbackEntry>(FEEDBACK_KEY));
    setSelfReportList(readList<SelfReportEntry>(SELF_REPORT_KEY));
  };

  const exportRecords = () => {
    if (!totalRecords) {
      setStatus("当前浏览器没有可导出的练习记录。");
      return;
    }
    const payload = {
      product: "答辩雷达（交互原型）",
      note: "导出内容仅来自当前浏览器；云端同步尚未接入。",
      exportedAt: new Date().toISOString(),
      records: Object.fromEntries(records),
      feedback: feedbackList,
      selfreport: selfReportList,
    };
    const ok = downloadJson(payload, "答辩雷达练习记录.json");
    setStatus(
      ok
        ? `已导出 ${totalRecords} 条本地记录（未接入云端，导出仅来自本浏览器）。`
        : "导出失败：当前预览环境不允许下载文件。",
    );
  };

  const saveFeedback = () => {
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
    const saved = writeList(FEEDBACK_KEY, next);
    setFeedbackList(next);
    setRelevance("");
    setWeakPoints("");
    setWilling("");
    setMostHelpful("");
    setChangesCount("");
    setChangesTime("");
    setFeedbackNote("");
    setFeedbackError("");
    setStatus(
      saved
        ? "反馈已保存在本浏览器（原型记录，不会发送给任何服务）。修改处数与用时为用户自报数据，不参与评分。"
        : "反馈已记录在本页（当前预览环境不支持本地存储）。",
    );
  };

  const saveSelfReport = () => {
    const value = selfReportText.trim();
    if (!value) {
      setSelfReportError("请先填写自报修改内容。");
      return;
    }
    const next = [{ text: value, time: formatTime() }, ...selfReportList];
    const saved = writeList(SELF_REPORT_KEY, next);
    setSelfReportList(next);
    setSelfReportText("");
    setSelfReportError("");
    setStatus(
      saved
        ? "自报修改已保存在本浏览器；自报内容不参与评分。"
        : "自报修改已记录在本页（当前预览环境不支持本地存储）。",
    );
  };

  const deleteFeedback = (index: number) => {
    const next = feedbackList.filter((_, itemIndex) => itemIndex !== index);
    writeList(FEEDBACK_KEY, next);
    setFeedbackList(next);
    setStatus("已删除这条反馈记录（仅本浏览器）。");
  };

  const deleteSelfReport = (index: number) => {
    const next = selfReportList.filter((_, itemIndex) => itemIndex !== index);
    writeList(SELF_REPORT_KEY, next);
    setSelfReportList(next);
    setStatus("已删除这条自报修改（仅本浏览器）。");
  };

  const deleteRecord = (key: string) => {
    safeRemove(key);
    refresh();
    setStatus("已删除这条本地记录（仅本浏览器）。");
  };

  const clearAll = () => {
    const count = clearAllLocalData();
    refresh();
    setConfirmOpen(false);
    setStatus(`已清除本浏览器的全部练习记录（共 ${count} 项）。`);
  };

  return (
    <AppLayout action={{ kind: "help" }}>
      <main className="page-shell data-shell" id="data-feedback-main">
        <div className="crumb">
          课程小组协作看板 <span>/</span> 数据与反馈
        </div>
        <span className="status-tag status-example">原型交互 · 未接入真实数据</span>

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
              <h2>本地数据说明</h2>
              <p>这里列出当前浏览器中实际保存的答辩雷达记录。</p>
            </div>
          </div>
          <p className="data-lead" id="storage-note">
            记录包括你填写的项目材料、回答与追问补充，全部保存在本浏览器的本地存储中。
          </p>
          <ul className="record-list" id="record-list">
            {visibleRecords.length ? (
              visibleRecords.map(([key, value]) => (
                <li key={key}>
                  <span className="record-key">{recordLabels[key] ?? key.replace("defenseloop-", "")}</span>
                  <button
                    className="record-delete"
                    type="button"
                    aria-label={`删除本地记录：${recordLabels[key] ?? key}`}
                    onClick={() => deleteRecord(key)}
                  >
                    单条删除
                  </button>
                  {value && (
                    <span className="record-value" title={value}>
                      {truncate(value)}
                    </span>
                  )}
                </li>
              ))
            ) : (
              <li className="record-empty">
                当前浏览器还没有保存练习记录。载入示例或开始作答后，这里会列出实际保存的内容。
              </li>
            )}
          </ul>
        </section>

        <section className="data-section">
          <div className="section-title">
            <span className="section-index">02</span>
            <div>
              <h2>导出当前记录</h2>
              <p>导出内容仅来自本浏览器；云端备份尚未接入。</p>
            </div>
          </div>
          <p className="data-lead">
            把已保存的项目材料、回答、反馈和自报修改导出为一个 JSON 文件，便于自己留档。
          </p>
          <div className="data-actions">
            <button className="button button-secondary" id="export-button" type="button" onClick={exportRecords}>
              导出为 JSON 文件 <span aria-hidden="true">↓</span>
            </button>
          </div>
        </section>

        <section className="data-section">
          <div className="section-title">
            <span className="section-index">03</span>
            <div>
              <h2>试用反馈</h2>
              <p>记录你在试用中遇到的问题或建议。</p>
            </div>
          </div>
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
              <button className="button button-primary" id="feedback-submit" type="button" onClick={saveFeedback}>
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
            <span className="section-index">04</span>
            <div>
              <h2>自报修改</h2>
              <p>自己补充说明本轮练习之外的修改。</p>
            </div>
          </div>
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
              <button className="button button-primary" id="selfreport-submit" type="button" onClick={saveSelfReport}>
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
            <span className="section-index">05</span>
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
            <span className="section-index">06</span>
            <div>
              <h2>全部清除</h2>
            </div>
          </div>
          <div className="danger-zone">
            <p>
              将删除本浏览器保存的全部答辩雷达记录：项目材料、回答、追问补充、反馈与自报修改。删除后无法恢复。
            </p>
            <div className="data-actions">
              <button
                className="button-danger-solid button"
                id="clear-all-button"
                type="button"
                onClick={() => setConfirmOpen(true)}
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
          open={confirmOpen}
          title="全部清除本地记录？"
          description="将删除本浏览器保存的全部答辩雷达记录，删除后无法恢复。此操作只影响当前浏览器，不涉及任何服务器。"
          onCancel={() => setConfirmOpen(false)}
          onConfirm={clearAll}
        />
      </main>
    </AppLayout>
  );
}
