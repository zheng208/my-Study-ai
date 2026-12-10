import { Link } from "react-router-dom";
import { AppLayout } from "../components/AppLayout";

export function AboutPage() {
  return (
    <AppLayout>
      <main className="page-shell">
        <section className="report-heading">
          <div>
            <p className="eyebrow">关于答辩雷达</p>
            <h1>用材料支撑回答，而不是背标准答案。</h1>
            <p>
              答辩雷达（DefenseLoop）面向正在准备课程设计、竞赛项目、实验项目或毕业答辩的学生：
              用你自己的材料和评分标准，生成有依据的追问，指出回答中的证据缺口，并用同一基准练两轮。
            </p>
          </div>
        </section>

        <section className="data-section">
          <div className="section-title">
            <span className="section-index">01</span>
            <div>
              <h2>证据链如何工作</h2>
            </div>
          </div>
          <ul className="privacy-list">
            <li>
              <h3>材料锚定</h3>
              <p>每个主问题都能追溯到你的项目材料或评分项，不只依赖通用面试模板。</p>
            </li>
            <li>
              <h3>证据缺口</h3>
              <p>反馈会说明缺少的是数据、对比、过程、限制还是结论依据，而不是只给一个抽象分数。</p>
            </li>
            <li>
              <h3>同基准两轮</h3>
              <p>第二轮复用同一题集、预期证据、维度和评分版本，进步才有可比性。</p>
            </li>
          </ul>
        </section>

        <section className="data-section">
          <div className="section-title">
            <span className="section-index">02</span>
            <div>
              <h2>P0 范围</h2>
            </div>
          </div>
          <ul className="privacy-list">
            <li>
              <h3>当前提供</h3>
              <p>
                新建练习、材料与评分项输入、8—10 个主问题、逐题文字回答、证据追问、四维报告、
                第二轮同基准练习、两轮对比、数据导出与清除。
              </p>
            </li>
            <li>
              <h3>当前不做</h3>
              <p>
                账号与云同步、支付、多人协作、教师后台、PDF/DOCX/图片解析、完整答案代写、语音输入依赖。
                文本文件导入只支持 .txt / .md，并在浏览器本地读取。
              </p>
            </li>
          </ul>
        </section>

        <section className="data-section">
          <div className="section-title">
            <span className="section-index">03</span>
            <div>
              <h2>AI 的边界</h2>
            </div>
          </div>
          <ul className="privacy-list">
            <li className="ai-limit">
              <h3>不替你写答案</h3>
              <p>系统只指出缺口和思考方向，不生成可直接背诵的完整答辩答案。</p>
            </li>
            <li className="ai-limit">
              <h3>不伪造结果</h3>
              <p>模型失败、超时或输出不合契约时不会生成假报告、假分数或假引用。</p>
            </li>
            <li className="ai-limit">
              <h3>不冒充老师评分</h3>
              <p>练习反馈用于自查证据是否充分，不代表老师的最终评分或通过承诺。</p>
            </li>
          </ul>
        </section>

        <section className="data-section">
          <div className="section-title">
            <span className="section-index">04</span>
            <div>
              <h2>赛事与数据</h2>
            </div>
          </div>
          <p className="data-lead">
            本项目为 TRAE 全国大学生创造力大赛参赛作品。练习数据默认只保存在当前浏览器，无需登录；
            示例会话会标记“示例演示数据”，不计入真实指标。
          </p>
        </section>

        <div className="report-bottom-cta">
          <p>查看隐私说明，或直接开始一次练习。</p>
          <div className="empty-actions">
            <Link className="button button-secondary" to="/privacy">
              数据与隐私 <span aria-hidden="true">→</span>
            </Link>
            <Link className="button button-primary" to="/">
              返回新建练习 <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </main>
    </AppLayout>
  );
}
