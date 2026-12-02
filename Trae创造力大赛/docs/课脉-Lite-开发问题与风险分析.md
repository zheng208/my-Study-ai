# 课脉 Lite 开发问题与风险分析

- 文档日期：2026-12-02
- 适用范围：当前仓库的脚手架、五屏前端、上传解析、概念生成、S04 学习教练闭环
- 结论：五屏主流程已可演示，S04 已接入真实模型与状态机；截至 2026-12-02，S05 真实报告、重点候选与引用问答三个高优先级缺口已修复，剩余问题集中在中优先级的错误码、日志、数据保留与 E2E。

---

## 1. 开发过程中遇到的问题与处理

### 1.1 S04 空回答未进入诊断

- **现象**：空回答点击「提交回答」时，只在输入框下方提示「请先写下你的回答」，页面没有进入诊断区。
- **原因**：原实现把空回答当作纯表单校验，直接 `return`，不创建任何诊断状态。
- **处理**：按确认后的方案改为前端本地「待补充诊断」：
  - 顶部状态显示「等待补充回答」
  - 诊断区显示「需要补充」和「缺少：你还没有写下回答，暂时无法判断已掌握和遗漏的内容」
  - 不调用模型、不增加回答次数、不改变掌握分数
  - 用户开始输入后自动清除待补充状态
- **涉及文件**：[components/tutor-screen.tsx](../components/tutor-screen.tsx)
- **验证**：浏览器实测空提交出现「需要补充」诊断；随后输入答案并提交，正常进入「部分正确 / 命中 / 缺少 / 提示」。
- **状态**：已解决。

### 1.2 S04 第二次回答返回 409 `TUTOR_STATE_INVALID`

- **现象**：第一次回答成功，第二次回答接口返回 `409 TUTOR_STATE_INVALID`。
- **根因**：`getStoredQuestion` 取的是该会话最新一条 `tutor` 轮次。第一次诊断后，最新 `tutor` 轮次已经变成诊断结果，不再是首题，导致第二次回答找不到原始问题。
- **处理**：改为按时间顺序扫描 `tutor` 轮次，只返回 `diagnosisJson.kind === "question"` 的首题记录。
- **涉及文件**：[lib/tutor/data.ts](../lib/tutor/data.ts)
- **验证**：真实 DeepSeek 链路完成「首题 → 第一次错误 → 提示 → 第二次回答 → 解释 → 完成报告」。
- **状态**：已解决。

### 1.3 DeepSeek 偶发 504 `LLM_TIMEOUT`

- **现象**：真实链路测试中，第二次诊断调用曾返回一次 `504 LLM_TIMEOUT`；同一流程重新执行后通过。
- **可能原因**：模型返回内容未通过 Zod Schema 校验，或请求本身超时。当前 `LlmOutputError` 与 `LlmRequestError` 都被映射为同一个 `LLM_TIMEOUT`，无法区分。
- **当前处理**：模型调用失败后自动重试一次；仍失败则返回安全错误。
- **风险**：如果模型持续返回不符合 Schema 的 JSON，用户只会看到「模型响应超时」，不利于定位。
- **涉及文件**：[lib/ai/tutor.ts](../lib/ai/tutor.ts)、[lib/tutor/errors.ts](../lib/tutor/errors.ts)
- **状态**：已恢复，但可观测性未解决。

### 1.4 `next build` 与开发服务器共用 `.next` 导致开发服务异常

- **现象**：在 `npm run dev` 运行期间执行 `npm run build`，开发服务会重新编译或出现页面异常。
- **原因**：开发与生产构建共用 `.next` 目录。
- **处理**：构建完成后停止并重启开发服务器。
- **状态**：已规避；属于本地开发流程问题，不是应用代码缺陷。

### 1.5 `.env.local` 未配置导致模型能力不可用

- **现象**：初始状态下 `/api/health` 返回 `llmConfigured: false`，上传后无法生成概念，S04 无法开始。
- **处理**：创建 `.env.local`，配置 DeepSeek 的 `LLM_BASE_URL`、`LLM_MODEL`、`LLM_API_KEY`。
- **验证**：`/api/health` 返回 `llmConfigured: true`；真实上传可生成概念。
- **安全提醒**：API Key 曾在对话中出现，建议比赛演示结束后在 DeepSeek 控制台轮换密钥。
- **状态**：已解决。

### 1.6 Next 15 依赖链的 PostCSS 高危审计

- **现象**：`npm audit` 报告 Next 15 依赖链中的 PostCSS 高危问题。
- **当前处理**：未升级。自动修复要求升级到 Next 16，与 AGENTS.md 中 Next 15 的技术栈约束冲突。
- **风险**：依赖审计不通过，但不影响当前本地演示。
- **状态**：未解决，已记录为技术债。

### 1.7 浏览器自动化点击链接只聚焦、不跳转

- **现象**：Computer Use 测试中，部分链接/按钮第一次点击只获得焦点，需要补按 Enter 或使用 `invoke` 才触发。
- **判断**：属于浏览器辅助功能/自动化点击的触发方式差异，不是应用本身的鼠标点击缺陷。
- **处理**：测试时使用 Enter 或 `perform_action(invoke)` 完成导航。
- **状态**：测试方法已调整，应用侧无需修改。

### 1.8 `/create` 曾出现一次 `SyntaxError: Unexpected end of JSON input`

- **现象**：开发日志中出现过一次 `/create` 500，错误为 `SyntaxError: Unexpected end of JSON input`。
- **判断**：更像测试过程中某个请求体为空或格式不完整导致，正常页面加载、构建和后续浏览器测试均未复现。
- **当前处理**：保留观察，暂不做代码修改。
- **状态**：待复现；低置信度问题。

### 1.9 测试课程与演示数据清理

- **处理**：真实链路测试创建的临时课程已在测试脚本结束时删除；演示素材仅保留在 `public/demo/`。
- **当前演示素材**：
  - `public/demo/dynamic-programming-demo.pptx`
  - `public/demo/dynamic-programming-notes.txt`
- **状态**：已清理。

---

## 2. 当前存在的问题

### 2.1 高优先级（已修复）

| 问题 | 修复结果 | 位置 |
|---|---|---|
| S05 复习报告仍使用硬编码演示数据 | 报告页按 `courseId` 读取最新 `reports` 记录，解析 `statusJson` / `actionsJson`；无报告时显示空态，动作链接带 `?concept=` | [components/report-screen.tsx](../components/report-screen.tsx)、[report page](../app/course/%5Bid%5D/report/page.tsx)、[lib/tutor/report.ts](../lib/tutor/report.ts) |
| 重点候选未真正实现 | 生成课程时按确定性规则计算并写入 `focus_points`，每课最多 3 个；S03 展示排名、分数与 2—3 条可解释理由 | [lib/focus-points.ts](../lib/focus-points.ts)、[components/knowledge-screen.tsx](../components/knowledge-screen.tsx)、[app/api/courses/process/route.ts](../app/api/courses/process/route.ts) |
| 引用问答未实现 | 新增 `POST /api/courses/{id}/qa`：关键词检索 Top 5、Zod 校验、来源 ID 校验、服务端生成引用、资料外固定拒答，并写入 `qa_messages`；S03 增加「问这门课」面板 | [app/api/courses/%5Bid%5D/qa/route.ts](../app/api/courses/%5Bid%5D/qa/route.ts)、[lib/ai/qa.ts](../lib/ai/qa.ts)、[lib/qa/retrieval.ts](../lib/qa/retrieval.ts)、[components/qa-panel.tsx](../components/qa-panel.tsx) |

### 2.2 中优先级

| 问题 | 状态 | 位置 |
|---|---|---|
| 缺少 Playwright E2E | 已实现 4 条：示例课程五屏闭环、星图/列表一致性、来源抽屉、问答键盘提交、创建课程错误恢复；真实上传链路依赖外部模型，未纳入 E2E | [tests/e2e](../tests/e2e) |
| 7 天数据清理 | 已实现：服务启动时删除超过 7 天未访问的会话，课程与关联数据由外键级联删除 | [lib/security/cleanup.ts](../lib/security/cleanup.ts)、[instrumentation.ts](../instrumentation.ts) |
| 模型错误不可区分、结构化日志 | 已补 `requestId`、阶段、耗时、错误码与模型名日志；`LLM_TIMEOUT` 仍同时覆盖超时与 Schema 失败，后续可拆分 `LLM_OUTPUT_INVALID` | [lib/logging.ts](../lib/logging.ts)、[lib/tutor/errors.ts](../lib/tutor/errors.ts) |
| 新增错误码未回填 AGENTS/技术方案 | 已统一：AGENTS 8.5 与《技术方案》16.1 使用同一张错误码表 | [AGENTS.md](../AGENTS.md)、[技术方案](./课脉-Lite-技术方案.md) |
| 限流只在进程内 | 单实例可接受；多实例前需改为共享存储或网关限流 | [lib/security/rate-limit.ts](../lib/security/rate-limit.ts) |

### 2.3 低优先级与环境风险

| 问题 | 影响 | 证据/位置 | 建议 |
|---|---|---|---|
| Embedding 未配置 | 检索只能走关键词降级，问答的语义召回能力有限 | `.env.local` 中 `EMBEDDING_MODEL` 为空；DeepSeek 当前不提供 Embedding 接口 | 接入可用 Embedding 服务后再实现混合检索 |
| 本地 Node 版本与规划不一致 | 本机为 Node 24，AGENTS 规划 Node 22 LTS；`engines` 仅要求 `>=22` | `package.json` | 部署环境固定 Node 22 LTS，避免运行时差异 |
| 演示数据硬编码在代码中 | S01/S03/S05 的 demo 数据来自 `lib/demo-course.ts`，不是 `public/demo` 下的可替换 JSON | [lib/demo-course.ts](../lib/demo-course.ts) | 后续可抽出 `public/demo/*.json`，便于替换演示课程 |
| API Key 曾在对话中暴露 | 存在密钥泄露风险 | `.env.local` | 演示结束后轮换密钥，并确认 `.env.local` 未被提交 |
| 生产 Cookie 未验证 | `__Host-classpulse_session`、Secure、HTTPS 行为只在开发环境验证过 | [lib/security/session.ts](../lib/security/session.ts) | 部署后做一次 HTTPS Cookie 验证 |

### 2.4 非缺陷，但需要明确

- **扫描版 PDF 被拒绝**：属于需求约束，不做 OCR；返回 `NO_TEXT_LAYER` 是预期行为。
- **S04 空回答是前端待补充状态**：不写数据库、不调用模型，因此没有服务端诊断记录；这符合「空回答不调用模型」的约束。
- **S04 一次只复习一个概念**：符合需求，不做跨概念队列。

---

## 3. 错误码与报错现状

### 3.1 文档已有错误码

| 错误码 | 当前实现 | 说明 |
|---|---|---|
| `FILE_TOO_LARGE` | 已实现 | 文件超过 50 MB |
| `TOO_MANY_PAGES` | 已实现 | 课件超过 30 页 |
| `NO_TEXT_LAYER` | 已实现 | 提取文本不足 200 字符 |
| `NOTES_REQUIRED` | 已实现 | 笔记少于 50 字符 |
| `PARSE_FAILED` | 已实现 | 文件无法解析 |
| `LLM_TIMEOUT` | 已实现，但含义过宽 | 同时覆盖请求超时和模型输出 Schema 失败 |
| `SOURCE_INVALID` | 已实现 | 模型引用了不存在的来源 |
| `SESSION_EXPIRED` | 已实现 | 匿名会话缺失或失效 |

### 3.2 实现中新增、尚未回填文档的错误码

| 错误码 | 使用位置 | 说明 |
|---|---|---|
| `INVALID_REQUEST` | `/api/tutor`、`/api/tutor/[id]/turn` | 请求体格式或参数不完整 |
| `ANSWER_REQUIRED` | `/api/tutor/[id]/turn` | 回答为空 |
| `COURSE_NOT_FOUND` | `/api/tutor` | 课程不存在或未 ready |
| `CONCEPT_NOT_FOUND` | `/api/tutor`、`/api/tutor/[id]/finish` | 概念不存在 |
| `SESSION_NOT_FOUND` | `/api/tutor/[id]/turn`、`finish` | 复习会话不存在或不属于当前匿名会话 |
| `TUTOR_COMPLETED` | `/api/tutor/[id]/turn` | 已进入揭示状态后再次提交 |
| `TUTOR_STATE_INVALID` | `/api/tutor/[id]/turn` | 找不到首题或状态异常 |
| `TUTOR_INCOMPLETE` | `/api/tutor/[id]/finish` | 尚未完成回答就结束 |
| `RATE_LIMITED` | `/api/tutor/[id]/turn` | 超过 10 次/分钟限制 |
| `LLM_NOT_CONFIGURED` | `toTutorApiError` | 未配置模型 |
| `TUTOR_FAILED` | `toTutorApiError` | 未归类的教练服务错误 |

**结论**：错误码契约已经出现漂移。比赛提交前应统一回填 AGENTS.md 与技术方案，避免文档与实现不一致。

---

## 4. 验证记录

### 4.1 工程检查

- `npm run typecheck`：通过
- `npm run lint`：通过
- `npm test`：15 项通过
- `npm run build`：通过
- `/api/health`：`status=ok`、`database=ok`、`llmConfigured=true`

### 4.2 真实链路验证

使用示例 PPTX + 笔记，经真实 DeepSeek：

1. 上传并解析课件
2. 生成 8 个概念与对应来源
3. 进入 S04，生成首题
4. 第一次回答错误：只返回提示，不揭示完整答案
5. 第二次回答：展示解释与证据（如模型识别出误区则一并展示）
6. 完成复习：写入确定性报告，更新概念掌握分数
7. 清理测试课程

### 4.3 浏览器验证

使用 Computer Use 在 Edge 中走通：

- S01 首页 → S03 演示课程
- S03 节点选择、详情更新、PPT 12 证据抽屉
- S03 → S04，概念参数正确传递
- S04 空回答显示「需要补充」诊断
- S04 第一次回答显示诊断与提示
- S04 第二次回答显示解释与「完成本次复习」
- S05 展示掌握状态、关键发现与三个下一轮动作

---

## 5. 下一步顺序

已完成（2026-12-02）：

1. ✅ **S05 接入真实报告**：读取 `reports.statusJson` / `actionsJson`，移除硬编码演示数据。
2. ✅ **补重点候选**：实现 `focus_points` 生成、来源校验和 S03 展示。
3. ✅ **补引用问答**：实现关键词检索、服务端引用、资料外固定拒答。
4. ✅ **合规与可观测性收尾**：实现 7 天会话启动清理；补 `requestId`、阶段、耗时、错误码与模型名日志；统一错误码表。
5. ✅ **补 Playwright E2E**：390px 五屏闭环、文件错误恢复、引用打开、星图/列表一致、问答键盘提交。

后续：

6. **部署与提交**：固定 Node 22 LTS，验证 HTTPS Cookie、持久化 SQLite 数据卷和公开链接。
7. **可选**：拆分 `LLM_OUTPUT_INVALID`、接入 Embedding 混合检索、把真实上传链路纳入 E2E。

---

## 6. 相关文件索引

- [AGENTS.md](../AGENTS.md)
- [需求文档](./课脉-Lite-需求文档.md)
- [技术方案](./课脉-Lite-技术方案.md)
- [UI 设计文档](./课脉-Lite-UI设计文档.md)
- [S04 页面](../components/tutor-screen.tsx)
- [S05 页面](../components/report-screen.tsx)
- [S04 状态机](../lib/tutor/state-machine.ts)
- [S04 LLM 调用](../lib/ai/tutor.ts)
- [S04 数据读取](../lib/tutor/data.ts)
- [S04 错误映射](../lib/tutor/errors.ts)
- [限流实现](../lib/security/rate-limit.ts)
