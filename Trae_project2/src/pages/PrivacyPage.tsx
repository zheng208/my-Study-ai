import { useState } from "react";
import { Link } from "react-router-dom";
import { AppLayout } from "../components/AppLayout";
import { ConfirmDialog } from "../components/ConfirmDialog";
import {
  FEEDBACK_KEY,
  SELF_REPORT_KEY,
  clearAllLocalData,
  downloadJson,
  listRecords,
  readList,
  recordLabels,
  safeRemove,
  truncate,
  type FeedbackEntry,
  type SelfReportEntry,
} from "../lib/storage";

export function PrivacyPage() {
  const [records, setRecords] = useState(() => listRecords());
  const [feedbackList, setFeedbackList] = useState<FeedbackEntry[]>(() =>
    readList<FeedbackEntry>(FEEDBACK_KEY),
  );
  const [selfReportList, setSelfReportList] = useState<SelfReportEntry[]>(() =>
    readList<SelfReportEntry>(SELF_REPORT_KEY),
  );
  const [status, setStatus] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);

  const refresh = () => {
    setRecords(listRecords());
    setFeedbackList(readList<FeedbackEntry>(FEEDBACK_KEY));
    setSelfReportList(readList<SelfReportEntry>(SELF_REPORT_KEY));
  };

  const exportRecords = () => {
    const total = records.length + feedbackList.length + selfReportList.length;
    if (!total) {
      setStatus("当前浏览器没有可导出的练习记录。");
      return;
    }
    const ok = downloadJson(
      {
        product: "答辩雷达（交互原型）",
        note: "导出内容仅来自当前浏览器；云端同步尚未接入。",
        exportedAt: new Date().toISOString(),
        records: Object.fromEntries(records),
        feedback: feedbackList,
        selfreport: selfReportList,
      },
      "答辩雷达隐私数据.json",
    );
    setStatus(
      ok
        ? `已导出 ${total} 条本地记录（仅来自当前浏览器）。`
        : "导出失败：当前预览环境不允许下载文件。",
    );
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
    setStatus(`已清除本浏览器的全部答辩雷达记录（共 ${count} 项）。`);
  };

  return (
    <AppLayout action={{ kind: "help" }}>
      <main className="page-shell privacy-shell">
        <div className="crumb">
          答辩雷达 <span>/</span> 隐私与数据
        </div>
        <span className="status-tag status-example">原型交互 · 未接入真实数据</span>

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
          <ul className="record-list" id="record-list">
            {records.length ? (
              records.map(([key, value]) => (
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
          <p className="data-lead">
            另有 {feedbackList.length} 条试用反馈、{selfReportList.length} 条自报修改；可在
            <Link to="/settings">数据与反馈页</Link>逐条查看和删除。
          </p>
          <p className="data-lead">
            清除后，刷新页面或重新打开浏览器，这些记录不会被恢复。
          </p>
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
              删除会清除当前浏览器中的答辩雷达记录：项目材料、回答、追问补充、反馈和自报修改。删除后无法恢复。
            </p>
            <div className="data-actions">
              <button className="button-danger-solid button" type="button" onClick={() => setConfirmOpen(true)}>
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
              <h3>本原型不发送任何数据</h3>
              <p>当前是静态交互原型，不会把你的材料发送给任何模型或服务器。</p>
            </li>
            <li>
              <h3>正式应用会如何发送</h3>
              <p>正式接入 AI 后，材料将发送到同源 Serverless 接口，再由接口调用模型；模型密钥不会出现在前端。</p>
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
          description="将删除本浏览器保存的全部答辩雷达记录，删除后无法恢复。此操作只影响当前浏览器，不涉及任何服务器。"
          onCancel={() => setConfirmOpen(false)}
          onConfirm={clearAll}
        />
      </main>
    </AppLayout>
  );
}
