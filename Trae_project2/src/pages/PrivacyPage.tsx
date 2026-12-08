import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AppLayout } from "../components/AppLayout";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { SESSION_DRAFT_MIRROR_PREFIX } from "../db/session-repository";
import { downloadJson, recordLabels, truncate } from "../lib/storage";
import {
  buildDataExport,
  clearAllData,
  dataManagementErrorMessage,
  deleteLocalRecord,
  listLocalRecords,
  listSummaries,
  readFeedbackList,
  readSelfReportList,
  type LocalRecord,
} from "../services/data-management";

function recordLabel(key: string): string {
  if (key.startsWith(SESSION_DRAFT_MIRROR_PREFIX)) return "未提交回答草稿";
  return recordLabels[key] ?? key.replace("defenseloop-", "");
}

export function PrivacyPage() {
  const [records, setRecords] = useState<LocalRecord[]>([]);
  const [readError, setReadError] = useState("");
  const [sessionCount, setSessionCount] = useState(0);
  const [feedbackCount, setFeedbackCount] = useState(0);
  const [selfReportCount, setSelfReportCount] = useState(0);
  const [status, setStatus] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);

  const refresh = () => {
    const recordResult = listLocalRecords();
    if (recordResult.ok) {
      setRecords(recordResult.value);
      setReadError("");
    } else {
      setRecords([]);
      setReadError(dataManagementErrorMessage(recordResult.errorCode));
    }

    const summaryResult = listSummaries();
    setSessionCount(summaryResult.ok ? summaryResult.value.length : 0);

    const feedbackResult = readFeedbackList();
    setFeedbackCount(feedbackResult.ok ? feedbackResult.value.length : 0);

    const selfReportResult = readSelfReportList();
    setSelfReportCount(selfReportResult.ok ? selfReportResult.value.length : 0);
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
    if (!total) {
      setStatus("当前浏览器没有可导出的练习记录。");
      return;
    }

    const ok = downloadJson(payload, "答辩雷达隐私数据.json");
    setStatus(
      ok
        ? `已导出 ${total} 项本地数据（仅来自当前浏览器）。`
        : "导出失败：当前环境不允许下载文件；本地数据未被删除。",
    );
  };

  const deleteRecord = (key: string) => {
    const result = deleteLocalRecord(key);
    if (!result.ok) {
      setStatus(`删除失败：${dataManagementErrorMessage(result.errorCode)}`);
      return;
    }
    refresh();
    setStatus("已删除这条本地记录（仅本浏览器）。");
  };

  const clearAll = () => {
    const result = clearAllData();
    setConfirmOpen(false);
    if (!result.ok) {
      setStatus(`清除失败：${dataManagementErrorMessage(result.errorCode)}`);
      return;
    }
    refresh();
    setStatus(`已清除本浏览器的全部答辩雷达记录（共 ${result.value.cleared} 项）。`);
  };

  return (
    <AppLayout action={{ kind: "help" }}>
      <main className="page-shell privacy-shell">
        <div className="crumb">
          答辩雷达 <span>/</span> 隐私与数据
        </div>
        <span className="status-tag status-review">本地数据 · 无需账号</span>

        <section className="report-heading">
          <div>
            <p className="eyebrow">隐私与数据</p>
            <h1>练习数据默认留在你的浏览器。</h1>
            <p>默认不需要账号，也不要求姓名、学校、证件或成绩单。下面的记录和操作都只作用于当前浏览器。</p>
          </div>
        </section>

        <p className="data-status" role="status">
          {status}
        </p>

        <section className="data-section">
          <div className="section-title">
            <span className="section-index">01</span>
            <div>
              <h2>这里保存什么</h2>
              <p>当前浏览器实际保存的答辩雷达记录：</p>
            </div>
          </div>
          {readError ? (
            <p className="field-error" role="alert">
              {readError}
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
                    onClick={() => deleteRecord(record.key)}
                  >
                    单条删除
                  </button>
                </li>
              ))
            ) : (
              <li className="record-empty">
                当前浏览器还没有保存练习记录。载入示例或开始作答后，这里会列出实际保存的内容。
              </li>
            )}
          </ul>
          <p className="data-lead">
            另有 {sessionCount} 个练习会话、{feedbackCount} 条试用反馈、{selfReportCount} 条自报修改；可在
            <Link to="/settings">数据与反馈页</Link>查看和管理会话，或逐条删除反馈与自报修改。
          </p>
          <p className="data-lead">清除后，刷新页面或重新打开浏览器，这些记录不会被恢复。</p>
          <div className="data-actions">
            <button className="button button-secondary" type="button" onClick={exportRecords}>
              导出我的数据 <span aria-hidden="true">↓</span>
            </button>
          </div>
        </section>

        <section className="data-section">
          <div className="section-title">
            <span className="section-index">02</span>
            <div>
              <h2>导出和删除</h2>
            </div>
          </div>
          <div className="danger-zone">
            <p>
              删除会清除当前浏览器中的答辩雷达记录：会话、未提交草稿、旧版本数据、反馈和自报修改。删除后无法恢复。
            </p>
            <div className="data-actions">
              <button
                className="button-danger-solid button"
                type="button"
                onClick={() => setConfirmOpen(true)}
              >
                全部清除…
              </button>
            </div>
          </div>
        </section>

        <section className="data-section">
          <div className="section-title">
            <span className="section-index">03</span>
            <div>
              <h2>AI 的边界</h2>
            </div>
          </div>
          <ul className="privacy-list">
            <li>
              <h3>生成时会发送什么</h3>
              <p>
                点击生成问题、提交回答或生成报告时，相关材料与回答会发送到本应用的同源 Serverless
                接口，再由接口调用模型；不会发送姓名、学校或证件等无关信息。
              </p>
            </li>
            <li>
              <h3>模型密钥不会出现在前端</h3>
              <p>模型密钥只保存在服务端环境变量中，构建产物和浏览器存储都不包含密钥。</p>
            </li>
            <li>
              <h3>不会训练模型</h3>
              <p>P0 不训练、不微调模型，也不把你的材料用于模型训练。</p>
            </li>
            <li>
              <h3>不生成完整答案</h3>
              <p>系统只指出证据缺口和思考方向，不生成可直接背诵的完整答辩答案。</p>
            </li>
          </ul>
        </section>

        <section className="data-section">
          <div className="section-title">
            <span className="section-index">04</span>
            <div>
              <h2>不收集什么</h2>
            </div>
          </div>
          <ul className="privacy-list">
            <li>姓名、学校、学号、手机号、身份证号。</li>
            <li>成绩单、证书、证件照片。</li>
            <li>与答辩练习无关的联系方式或位置信息。</li>
            <li>模型训练所需的用户材料授权。</li>
          </ul>
          <p className="data-lead">
            如果你在项目材料中主动写入个人或保密信息，它会随材料保存在本浏览器；请只放入适合练习的内容。
          </p>
        </section>

        <div className="report-bottom-cta">
          <p>查看当前浏览器保存了哪些内容，或返回练习。</p>
          <div className="empty-actions">
            <Link className="button button-secondary" to="/settings">
              数据与反馈 <span aria-hidden="true">→</span>
            </Link>
            <Link className="button button-primary" to="/">
              返回新建练习 <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>

        <ConfirmDialog
          open={confirmOpen}
          title="全部清除本地记录？"
          description="将删除本浏览器保存的全部答辩雷达记录：会话、未提交草稿、旧版本数据、反馈和自报修改。删除后无法恢复。此操作只影响当前浏览器，不涉及任何服务器。"
          onCancel={() => setConfirmOpen(false)}
          onConfirm={clearAll}
        />
      </main>
    </AppLayout>
  );
}
