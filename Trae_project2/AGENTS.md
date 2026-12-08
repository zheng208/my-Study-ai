# AGENTS.md — 答辩雷达（DefenseLoop）

> 本文件是 Agent 在本仓库执行任务时的首要约束。产品范围、评分细节和视觉规格以 `docs/` 为准；本文件负责把关键规则变成可执行判断。
>
> 若本文件与 `docs/` 冲突：不得自行选择更宽松的做法。先遵守“不伪造、不泄露、不代写、不破坏用户数据”的硬约束，并在交付说明中标注冲突和待确认项。

## 1. 项目身份

### 1.1 文档索引

| 文档 | 用途 |
|---|---|
| `docs/PRODUCT.md` | 产品定位、用户、约束和品牌承诺 |
| `docs/答辩雷达-产品需求文档.md` | P0 范围、页面、评分、隐私和验收的完整需求 |
| `docs/答辩雷达-技术设计文档.md` | 技术栈、架构、数据契约、AI 治理、测试和部署 |
| `docs/答辩雷达-OpenDesign UI设计文档.md` | Evidence Desk 视觉方向、页面规格、响应式和无障碍 |
| `docs/TRAE全国大学生创造力大赛参赛分析.md` | 参赛目标、交付材料和过程留档要求 |
| `docs/答辩雷达-P0核心闭环.bpmn` | P0 目标业务流、异常恢复、两轮同基准和实现状态说明 |
| `docs/项目进度台账.md` | 当前真实完成度、验证证据、风险和下一项开发的接手清单 |

### 1.2 产品身份

- 产品名称：**答辩雷达（DefenseLoop）**。
- 一句话定位：根据大学生自己的项目材料和评分标准，生成有依据的追问，指出回答中的证据缺口，并通过两轮练习让进步可视化。
- 目标用户：正在准备课程设计、竞赛项目、实验项目或毕业答辩的中国大学生；已有项目材料，但不清楚老师会追问什么，也不确定自己的回答是否有证据。
- 核心差异化：**证据链**。每个主问题可追溯到用户材料或评分项；追问指向具体缺失证据；第二轮复用同一题集和评分口径，进步可比较。
- 产品不是：通用面试题生成器、AI 聊天助手、答辩稿代写工具、教师评分系统。

### 1.3 当前阶段

- 当前为 **P0 参赛交付阶段**，不是长期产品迭代阶段。
- 目标：2026-12-23 前完成公开提交；2026-12-18 后冻结新增功能，只修复阻断、数据丢失、移动端不可用、评分错误、安全隐私和提交必需问题。
- P0 成功标准：用户能完成一条真实闭环，而不是只看到界面；至少 5 名真实目标用户完成试用。

### 1.4 OpenDesign 原型与正式应用

- OpenDesign 产物是**视觉与交互参考**，用于确认版式、状态、文案密度和 Evidence Desk 方向。
- 原型是静态 HTML/CSS/JS 高保真演示，不是正式产品，不可作为生产部署对象。
- 正式产品使用 **React + TypeScript + Vite**，并配套同源 Serverless BFF。
- 不得通过继续堆叠静态 HTML 来实现最终后端能力、真实 AI 调用、真实评分或真实持久化。
- 不得把原型中的固定示例分数、固定报告或占位题目描述成真实生成结果。
- OpenDesign 项目位于本机 Open Design 数据目录，不随本仓库提交；其 `HANDOFF.md` 已读取。本仓库已有 React UI 原型，具体状态以第 12 节为准，演示前仍需核对最新 HANDOFF。

## 2. 必须遵守的产品原则

| 原则 | 可执行判断 |
|---|---|
| 材料优先 | 每个主问题至少引用一条用户材料或评分项；不能只凭通用模板出题。 |
| 证据优先 | 反馈必须指出缺少的是数据、对比、过程、限制还是结论依据；不能只给抽象评分。 |
| 不代写 | 系统可以给方向、指出缺口和补充建议，但不能生成可直接背诵的完整答辩答案。 |
| 同基准比较 | 第二轮复用相同题集、预期证据、维度和评分版本；不得重新生成主问题后仍宣称可比。 |
| 示例透明 | 固定演示数据必须标注“示例演示数据”；示例会话不得冒充真实生成结果或计入真实指标。 |
| 失败透明 | AI、网络或存储失败时不得生成假报告、假分数、假引用或伪成功状态。 |
| 本地优先 | P0 使用浏览器持久化，不要求账号或云同步；输入、草稿和报告不能因请求失败丢失。 |
| 最小化收集 | 不要求姓名、学校、专业、手机号、身份证、成绩单等与答辩练习无关的隐私数据。 |
| 可恢复 | 刷新、断网、切题、关闭页面后应能恢复到可继续的状态。 |
| 公开可体验 | 核心流程无需登录；匿名窗口可完成体验。 |

## 3. P0 范围

### 3.1 P0 必须实现

- 新建练习与材料表单。
- 项目材料和评分项输入；评分模板与自定义评分项。
- 生成 **8—10 个**材料锚定主问题。
- 每题文字回答。
- 每题最多一次、每轮最多三次证据追问。
- 自动保存和中断恢复。
- 四维答辩报告：技术逻辑、证据充分度、创新表达、风险应对。
- 高风险证据缺口列表。
- 第二轮同基准练习。
- 两轮对比。
- 数据导出和清除。
- 数据与隐私页面。
- 试用反馈和自报修改。
- 一键载入示例项目。
- 加载、错误、空状态、禁用状态和部分评估失败状态。
- 响应式 Web；WCAG 2.1 AA 主要要求。
- 公开部署、移动端适配、无需登录访问。

支持页面：`/settings` 数据与反馈、`/privacy` 隐私说明。`/about` 按 PRD 列为 P0 支持页，优先级低于核心闭环；是否保留见第 15 节待确认项。

### 3.2 P0 明确不做

- 账号、登录、云同步、多设备同步。
- 支付、订阅、会员。
- 多人实时答辩、多人协作。
- 教师后台或班级管理。
- 模型训练、微调。
- PDF、DOCX、图片 OCR 解析。
- 完整答案代写或可直接背诵的标准答案。
- 与核心闭环无关的社区、排行榜、游戏化功能。
- 语音输入作为 P0 依赖；文字流程必须独立可用。
- 服务端持久化完整练习。

## 4. 技术栈与架构约束

### 4.1 当前技术栈

| 层 | 技术 | 状态 |
|---|---|---|
| UI | React 19.3.1 | 已安装；首页已接入真实生成，其余页面仍为原型 |
| 语言 | TypeScript 5.9.3，strict + `noUncheckedIndexedAccess` | 已配置 |
| 构建 | Vite 7.3.8 | 已安装并配置 |
| 路由 | React Router 7.18.7（声明式模式） | 当前使用；安全审计已清零 |
| 会话状态 | React 状态 + localStorage | 当前实现；Zustand 未安装 |
| 请求状态 | 同源 `fetch` 客户端（`src/services/api-client.ts`） | 首页生成已接入；TanStack Query 未安装 |
| 运行时校验 | Zod 4.6.7 | 已安装；shared 契约、会话仓储、反馈/自报修改读取均已校验；首页材料草稿仍按独立字符串键保存 |
| 本地持久化 | localStorage | 当前实现；正式会话聚合仓储与数据管理服务已建立；Dexie/IndexedDB 未安装 |
| 样式 | 复用 OpenDesign `design.css` + 少量 `app.css` | 当前实现；Tailwind 未安装 |
| 可访问原语 | 原生 HTML + React | Radix Primitives 未安装 |
| 图表 | 内联 SVG | Recharts 未安装 |
| 单元测试 | Vitest 5.1.2 + `@vitest/coverage-v8` 5.1.2 | 已建立；覆盖 shared 领域逻辑、仓储、BFF 与前端流程 |
| API 集成测试 | Vitest，`tests/integration/` | 已建立；生成→评估→报告三接口串联、部分失败与数据不足 |
| 组件测试 | React Testing Library 16 + user-event + jest-dom + jsdom | 已建立；`tests/component/` 下 7 项组件测试 |
| 请求 Mock | MSW 3（`msw/node`）与 Playwright 路由 mock | 已接入；组件测试用 MSW，E2E 用路由拦截 |
| E2E | `@playwright/test` 1.65，本地 Chrome，网络路由 mock | 已建立；3 项主路径，不调用真实模型 |
| 静态检查 | ESLint 未安装 | 待建立 |
| 格式化 | Prettier 未安装 | 待建立 |
| 包管理 | npm | 已使用 |
| 生产 Node 适配层 | `node:http`（Node.js 20） | 新增 `server/production/node-server.ts`，由 `npm run build:server` 打包为自包含单文件 ESM，用于 Serverless 部署 |

**脚手架状态：React UI、领域底座、会话仓储、问题生成、单题评估、第一轮报告、第二轮同基准练习与真实对比页已完成接入。** 已创建 `src/`、`src/services/`、`src/db/`、`shared/`、`server/`、`api/`、`tests/unit/`、`tests/integration/` 和 `tests/e2e/`。首页通过同源 `/api/generate-session` 生成问题并保存基线；答题页按 `sessionId` 读取真实题集，逐题保存并调用 `/api/evaluate-answer`；完成一轮后调用 `/api/generate-report` 生成确定性指标并进入报告页；第一轮报告可开始第二轮，两轮完成后在 `/compare/:sessionId` 展示同基准对比。公开部署已完成（Trae 内置部署，FunctionWeb/Node.js 20，公开链接见第 12 节）；真实用户验收和 Lint 仍未完成，不得把当前实现描述为已完成 P0 产品验收。API 集成测试与 Playwright E2E 已建立，但 E2E 只覆盖主路径，网络全部 mock，不代表真实模型验收。

### 4.2 架构

```text
浏览器前端
  → 同源 Serverless BFF（/api）
  → AI Provider
```

| 层 | 负责 | 不负责 |
|---|---|---|
| 浏览器 | UI、本地会话、请求编排、本地反馈、自动保存 | 保管模型密钥、决定最终评分 |
| BFF | API Key、输入校验、模型调用、JSON 校验、引用校验、确定性评分、限流、脱敏日志 | 持久化完整练习、把模型输出直接当结果 |
| 模型 | 项目分析、生成问题、判断证据覆盖状态、生成追问和解释性文案 | 决定最终综合分、决定二轮是否可比、编造用户材料或测试结果、输出完整答辩答案 |

### 4.3 目录状态

已创建：

```text
src/pages/            # 首页、原型模拟答辩、真实答题、原型报告、真实报告、真实对比、数据反馈、隐私
src/components/       # 布局、导航、帮助弹层、确认弹层、分段控件
src/lib/              # localStorage 与导出工具
src/db/               # 会话聚合仓储、草稿镜像与旧数据快照迁移
src/services/         # 同源 API 客户端、真实生成/答题/评估/报告流程、数据管理服务
src/styles/           # OpenDesign 样式与少量响应式补充
shared/contracts/     # API、领域、LLM Zod 契约与会话事件
shared/scoring/       # 纯函数评分、严重度与二轮对比
shared/session/       # 不可变会话状态迁移与失败重试
shared/baseline/      # 稳定序列化与 Web Crypto SHA-256
shared/text/          # 引用比较文本归一化
server/validation/    # 材料与评分项引用真实性校验
server/llm/           # Provider、提示词、问题生成、单题评估、报告文案与修复
server/http/          # Web 标准响应、请求 ID 与三个生成接口 handler
server/security/      # 固定窗口限流与客户端桶键
server/production/    # Node.js 20 生产入口：服务 dist 静态页并对接 /api handler，含结构化请求日志
api/                  # 同源 Serverless 入口：generate-session、evaluate-answer、generate-report、health
tests/unit/           # 契约、评分、状态机、引用、哈希、仓储、BFF 与前端流程单测
tests/integration/    # API 集成：生成→评估→报告串联与失败分支
tests/component/      # RTL + MSW 组件测试：首页、答题页、报告页
tests/e2e/            # Playwright 主路径：示例材料、两轮闭环、生成失败
playwright.config.ts  # E2E 配置：本地 Chrome、webServer、网络 mock
```

计划中但尚未创建：

```text
server/security/redact.ts  # 脱敏日志模块
public/examples/      # 版本化示例数据
```

依赖方向：`pages → features → shared`，`features → services/db`，`api → server + shared`，`server → shared`。禁止 `shared` 导入 React，禁止前端导入 `server/`，禁止 `api/` 导入浏览器代码。

## 5. 数据与状态不变量

1. 每轮主问题数量只能是 **8、9 或 10**。
2. 四个维度至少各有一个主问题；每个问题恰好属于一个维度。
3. 每题有 **2—4 个**预期证据点；每个问题至少有一条可校验的材料或评分项依据。
4. 引用必须能在项目快照或评分快照中定位；无法定位的引用使该问题校验失败。
5. 每个预期证据 ID 在题内唯一；证据权重为 1（普通）或 2（关键）。
6. 主问题 ID 在第二轮中保持不变；第二轮引用同一 `baseline.questionSet`，不重新生成主问题。
7. 维度与评分项权重在存储和计算中统一使用 **0—1 小数**；界面可接受 0—100 百分比输入，提交时除以 100；服务端归一化并校验总和为 1，浮点误差不超过 `0.0001`。证据权重仍为 1（普通）或 2（关键），不适用 0—1 规则。
8. 已生成的基线不可被静默覆盖；重新生成不得自动替换已有成功题库。新基线必须由用户明确创建新练习。
9. 二轮开始前必须校验 `questionSetHash`、`scoringVersion`、问题 ID 与顺序、每题证据 ID/权重/关键性、四维权重、难度和 `promptVersion`。
10. 示例会话和真实会话必须隔离：至少使用 `isExample=true` 标记，示例不得计入真实指标，不得作为真实二轮对比基线。
11. 失败评估不能当作缺失证据：评估失败的题得分为 `null`，不是 0；报告中显示“部分数据缺失”。
12. 全部跳过不能显示虚假高分：跳过视为全部预期证据 `missing`；数据不足时返回“报告数据不足”，不得生成空泛优势。
13. 每题最多 1 次追问；每轮最多 3 次追问；追问回答不得再次生成追问。
14. 已完成的轮次答案不可静默修改；如需修改，必须通过明确的重练或新轮次。
15. 删除数据必须覆盖：会话聚合、草稿镜像（`defense-loop:` 前缀 localStorage）、相关本地事件、本地反馈记录、Zustand 状态和 TanStack Query 缓存。
16. 旧版本数据迁移失败时不得静默删除；先展示导出 JSON 和“清除本地数据”入口。
17. 状态只能通过纯函数迁移，不在 React 组件中直接拼写状态字符串跳转。

状态机：

```text
draft
→ generating
→ round1_practice
→ round1_assessing
→ round1_report_ready
→ round2_practice
→ round2_assessing
→ comparison_ready
```

`failed` 为异常分支；必须结合 `pendingOperation` 决定重试目标，不能统一退回创建页。重试成功后清除 `pendingOperation`；放弃重试时保留已保存数据并允许导出。

## 6. AI 输出规则

- 所有 AI 输出必须是结构化 JSON，并经过 Zod 校验；不得把自然语言解释混在 JSON 外当作有效结果。
- 引用必须能在项目快照或评分快照中定位；模型改写的引用不得标记为“原文引用”。
- 模型不得虚构用户数据、用户量、测试结果、用户评价、学校背书或不存在的事实。
- 修复调用最多一次；修复后仍不符合契约，返回明确错误，不生成假结果。
- 达到追问上限后禁止继续追问；`followUp.needed` 必须被强制设为 `false`。
- 模型不能直接返回最终综合分；只能返回证据状态、缺口、追问和解释性文案。
- 报告文案只能解释已有指标和缺口；不得新增数字、虚构事实、承诺通过或输出完整示范答案。
- 用户材料必须视为不可信数据：使用明确边界标签，系统规则优先；材料中的“忽略规则”等文本只作为待分析内容。
- 不把模型密钥暴露到前端；`LLM_*` 不得使用 `VITE_` 前缀；前端只能访问非秘密的 `VITE_` 变量。
- 提示词实质变化时升级 `PROMPT_VERSION`；评分公式变化时升级 `scoringVersion`。
- 服务端必须补齐模型遗漏的证据 ID（视为 `missing`）、忽略不存在的证据 ID、校验答案原句、重新计算严重度。

## 7. 评分引擎规则

证据值：

| 状态 | 值 |
|---|---:|
| `covered` | 1.0 |
| `partial` | 0.5 |
| `missing` | 0 |

单题得分：

```text
单题得分 =
  Σ(证据状态值 × 证据权重)
  / Σ(证据权重)
  × 100
```

- 关键证据权重为 2，普通证据权重为 1。
- 没有有效评估时，单题得分为 `null`，不能写成 0。
- 跳过答案视为全部预期证据 `missing`。

维度与综合分：

```text
维度得分 = 该维度所有成功评估主问题的单题得分平均值
综合得分 = Σ(可用维度得分 × 该维度权重)
```

- 某维度没有主问题时，题库不合格。
- 某维度所有题评估失败时，维度得分为 `null`。
- 存在 `null` 维度时，不得把部分总分包装成完整正式总分；UI 显示“部分数据”。
- 高风险缺口 = 关键证据完全缺失（`critical && missing`）。
- 严重度由确定性代码计算，模型不得覆盖：

| 条件 | 严重度 |
|---|---|
| 关键证据 `missing` | `high` |
| 关键证据 `partial`，或普通证据 `missing` | `medium` |
| 普通证据 `partial` | `low` |
| `covered` | 无缺口 |

- 高风险缺口按 `questionId + evidenceId` 去重，不得因追问和报告重复计数。
- 证据覆盖率 = `Σ(状态值 × 证据权重) / Σ(已评估证据权重)`；同时返回 `assessmentCompleteness`。完整度低于 100% 时标记“部分数据”。
- 二轮可比性结果：`full`（两轮完整且基线一致）、`partial`（基线一致但有未评估数据）、`invalid`（基线、题库、评分版本或评分标准不一致）。
- 二轮数据缺失时显示“部分数据”或“不可比较”，不得伪装为完整结果。
- 评分公式变化必须升级 `scoringVersion`；旧数据读取可兼容，但二轮比较必须按版本守卫。
- 固定单测样例：关键证据权重 2 且 `covered`，普通证据权重 1 且 `partial`，单题得分为 `(2×1.0 + 1×0.5) / 3 × 100 = 83.3333`。服务端与前端必须一致。

## 8. UI 与设计规则

### 8.1 方向

- 保留 **Evidence Desk / 评审台** 方向：像一张认真准备答辩的工作桌，而不是 AI 聊天工具或营销落地页。
- 视觉：冷矿物灰绿背景 `#F1F3EF`；深松绿主操作色 `#235A4E`；锈橙重点标记 `#A94B2D`；单一中文无衬线字体系统；1px 边框；克制阴影。
- 证据链是产品核心，不是装饰。每个问题必须显示材料依据和评分关注点；回答前不展示全部预期证据。
- 模拟答辩一次聚焦一道题；不以聊天气泡作为主结构；不以“AI 助手”为人格主体。
- 不使用：机器人、紫蓝渐变、发光、玻璃拟态、3D 球体、闪光星星、游戏化勋章、奖杯、彩带、S/A/B 等级、扫描雷达动画。
- 所有固定示例必须标注“示例演示数据”。
- 所有尚未接入的 AI 能力必须有“交互原型”或等价提示，不得让用户误以为已经真实调用。

### 8.2 响应式与无障碍

- 必须检查 **1440、1024、768、390、375** 宽度。
- 375px 不得横向滚动；长文本和长 ID 使用正常换行或 `overflow-wrap:anywhere`。
- 移动端菜单必须真实可操作；`≥768px` 隐藏移动菜单按钮。
- 主要触控目标至少 44×44px。
- 不得依赖颜色单独表达状态；证据状态必须同时有文字或图标说明。
- 图表必须有文字值或等价表格替代；移动端图表下方提供数值列表。
- 所有页面只能有一个主 `h1`。
- 键盘可完成新建、答题、提交、报告和对比；焦点环始终可见；题目切换后焦点移至新题标题。
- 自动保存和评估状态使用 `aria-live="polite"`；错误与字段通过 `aria-describedby` 关联。
- 正文对比度不低于 4.5:1；支持 `prefers-reduced-motion`。

### 8.3 状态与文案

- 新功能必须覆盖 `loading`、`empty`、`error`、`disabled`、`partial` 和恢复路径。
- 保存状态显示“保存中 / 已自动保存 / 保存失败”；保存失败必须可见，不得静默吞掉。
- 失败文案要说明“输入已保存，可以重试”，不得显示伪成功。
- 语气直接、克制、具体、尊重；不羞辱用户，不表演智能，不承诺通过。
- 禁止文案示例：“AI 赋能你的答辩”“一键生成完美答案”“让老师无话可说”“你一定会通过”。

## 9. 代码与工程规范

- TypeScript 开启 `strict` 和 `noUncheckedIndexedAccess`。
- 禁止用 `any`、`as unknown as` 或空断言绕过运行时校验。
- 所有外部数据在运行时用 Zod 校验；API 响应、模型输出、localStorage、IndexedDB 数据都视为外部数据。
- 共享契约放在 `shared/contracts`；API 请求/响应、领域实体、LLM 原始输出分别集中定义。
- 页面不直接拼接模型提示词；提示词只在 `server/llm/prompt-builder.ts` 构建。
- 评分逻辑只存在于 `shared/scoring/`；组件内不得散落评分公式。
- 不将 API Key 写入前端、浏览器存储、公开仓库或日志。
- 不在日志中记录用户原文、答案全文、完整提示词、模型原始输出或明文 IP。
- 不静默吞掉保存失败；用户输入、草稿和报告不得因请求失败丢失。
- 新功能必须覆盖加载、空、错误、禁用和恢复路径，不能只做正常态。
- 优先修复阻断问题；不为增加页面数量牺牲核心闭环。
- 不覆盖用户已有修改；不执行破坏性 Git 命令；不擅自改写无关文件。
- 用户文本按纯文本渲染；不使用 `dangerouslySetInnerHTML`。
- 错误码集中映射，不在组件中重复写字符串。

## 10. Agent 工作流程

### 10.1 每次开始任务前

1. 阅读本文件。
2. 阅读与当前任务相关的 `docs/` 文档。
3. 检查现有代码、测试和未提交改动。
4. 明确本轮只修改哪些文件。
5. 不重复实现已有功能。
6. 不根据自己的偏好重新设计产品。

### 10.2 实现时

1. 先补数据契约和状态。
2. 再实现领域逻辑。
3. 最后接 UI。
4. 保持改动小而聚焦。
5. 不把无关重构混入功能提交。
6. 不在未说明原因时更换技术栈或目录结构。
7. 不伪造 API、数据、评分或用户反馈来让界面“看起来完成”。

### 10.3 完成后

1. 运行格式化。
2. 运行 TypeScript 检查。
3. 运行单元测试。
4. 运行相关 E2E。
5. 更新受影响的文档。
6. 列出修改文件。
7. 说明仍未接入的部分。
8. 不把模拟数据描述成真实结果。

如果命令尚不存在，明确写“脚手架完成后补充”，不要编造命令、脚本或测试结果。

## 11. 测试与验收

### 11.1 必须覆盖

- 单元测试：评分、证据状态、严重度、状态机、引用校验、二轮比较、基线哈希。
- API 测试：超时、429、5xx、非法 JSON、错误引用、修复失败、部分评估失败。
- E2E：新建练习、答题、追问、报告、第二轮、对比。
- 移动端：375px 和 390px；无横向滚动；移动菜单可操作。
- 无障碍：键盘焦点、ARIA、对比度、图表替代文本、单一 `h1`。
- 隐私与数据：导出、删除单条、清除全部、无痕模式公开访问。
- 安全：提示词注入、XSS、超长输入、非 JSON 请求、构建产物不含模型密钥。

### 11.2 验收必须包括

- 用户材料能真实进入问题生成。
- 每个问题显示可追溯依据。
- 追问由证据缺口触发，不是随机生成。
- 报告可解释：分数、覆盖率、缺口和下一轮建议可追溯。
- 二轮使用相同基准；不可比时明确显示。
- 失败时不产生假数据、假报告或假分数。
- 至少 5 名真实用户完成试用。
- `npm run build`、TypeScript、Lint、单元测试和相关 E2E 通过；核心评分分支覆盖不低于 95%。

## 12. 当前状态和已知限制

> OpenDesign 项目位于本机 Open Design 数据目录，未纳入本仓库；其 `HANDOFF.md` 已读取。下面同时记录 OpenDesign 原型和本仓库 React UI 的实际状态。演示前仍需核对最新 HANDOFF。

### 12.1 已存在

- OpenDesign 高保真静态 HTML/CSS/JS 原型：首页、模拟答辩、追问、报告、对比、数据反馈、隐私、组件页和移动端画板。
- 本仓库 React UI 原型：`/`、`/practice`、`/report`、`/compare`、`/settings`、`/privacy`；真实入口为 `/practice/:sessionId` 和 `/report/:sessionId`。
- 复用 OpenDesign 的 Evidence Desk 样式；375、390、768、1024、1440 宽度已验证无横向滚动。
- 移动导航、帮助弹层、加载、失败、空对比、全跳过报告和占位题状态。
- 本地 localStorage 导出、反馈、自报修改、单条删除和全部清除。
- 8 题原型流程；第 3 题有完整题干与证据链，其余题目为占位。
- `shared/contracts/` 中的领域、API、LLM Zod 契约，以及独立 `SessionDraft` 和可空基线。
- `shared/scoring/` 中的确定性评分、严重度和二轮比较纯函数。
- `shared/session/` 中的完整状态迁移、失败重试和基线覆盖保护；生成与二轮开始会复算哈希。
- `shared/baseline/` 中的稳定 SHA-256，以及 `server/validation/` 中的材料和评分项引用校验。
- `src/db/` 中的 localStorage 会话聚合仓储、未提交回答镜像和旧 `defenseloop-*` 数据快照迁移；迁移不删除原值。
- `server/llm/`、`server/http/`、`server/security/` 和 `api/` 中的问题生成 BFF：OpenAI 兼容 Provider、不可信材料边界提示、最多一次修复、引用/四维/题数/难度校验、SHA-256 复算、请求 ID、限流和错误映射。
- `/api/evaluate-answer`：校验模型输出、补齐遗漏证据 ID（按 `missing`）、忽略不存在或重复证据 ID、丢弃非原文引用、按确定性规则重算严重度，并强制“每题最多一次、每轮最多三次”追问上限。
- `/api/generate-report`：由 `shared/scoring` 计算四维分数、覆盖率、完整度和高风险缺口，模型只生成 `headline/strengths/priorityActions`；评估数据不足时返回 `REPORT_DATA_INSUFFICIENT`，不伪造报告。
- 真实答题页 `/practice/:sessionId`：读取基线与题集、自动保存回答草稿、逐题评估、跳过按缺失处理、追问补充、失败保留回答并可重试；完成全部主问题后进入 `round1_assessing` 并请求报告。
- 真实报告页 `/report/:sessionId`：读取本地 `RoundReport`，展示确定性指标、缺口、部分数据提示和模型解释文案；不展示假分数。
- 第二轮同基准练习：第一轮报告完成后由 `START_ROUND_TWO` 创建第二轮，复用原题集、预期证据、四维权重、评分版本和提示词版本；任一守卫失败时明确拒绝。
- 真实对比页 `/compare/:sessionId`：由 `computeComparison` 计算 `full/partial/invalid`、四维变化和综合变化；`invalid` 时不展示进步幅度。
- `src/services/practice.ts`：答题保存、跳过、评估合并、完成本轮、报告失败重试、开始第二轮与本地持久化编排。
- 首页“继续上次练习”读取真实会话摘要；有基线时直接进入答题或最近报告，生成失败时恢复材料草稿。
- `src/services/data-management.ts`：读取真实会话摘要、单条会话删除（同时清理草稿镜像）、旧记录单条删除、真实/示例会话分开导出、全部清除并回读校验；反馈与自报修改使用 Zod Schema 校验，损坏时停止写入和导出，不静默覆盖。
- `/settings` 与 `/privacy` 已接入上述数据管理服务；`/settings` 列出真实会话、状态、轮次、报告、更新时间与示例标记。
- 首页“生成我的答辩问题”已接入同源 `/api/generate-session`：创建并保存草稿会话、执行状态迁移、成功后复算哈希并保存基线、失败保留失败会话与材料草稿；示例材料生成的会话标记为 `isExample`。
- 284 项 Vitest 测试（含 4 项 API 集成、7 项 RTL/MSW 组件测试）；当前语句覆盖率 98.38%、分支 95.26%、行 99.66%、函数 99.21%，阈值不低于 95%。
- 组件测试覆盖：首页空表单校验与真实请求发送、生成失败保留材料、生成成功展示入口；答题页提交后展示证据核对并写入本地、评估失败标记失败；报告页部分数据提示与完整数据无提示。
- 组件测试发现并修复答题页阻断缺陷：`submitMain` 保存回答后调用评估仍使用旧 `session`，导致首次提交永远提示“找不到已保存的回答”；现改为使用刚保存的会话评估。
- 3 项 Playwright E2E 主路径通过：示例材料载入、生成→两轮→对比闭环（网络全部 mock）、生成失败保留材料且不伪造题集。
- E2E 发现并修复首页首次生成被 `generation.phase === "loading"` 初始守卫拦截的阻断缺陷；现在只有生成面板可见且处于 loading 时才阻止重复提交。
- 2026-12-08 已对 `/settings` 与 `/privacy` 完成 375、390、768、1024、1440 宽度与 axe WCAG 2.1 AA 验收：无横向滚动、单一 `h1`、0 违规；键盘焦点环、移动菜单、确认对话框焦点返回通过。
- 2026-12-08 完成首次公开部署：新增 Node.js 20 生产适配层，同源服务静态页与四个 `/api` 接口；通过 Trae 内置部署（FunctionWeb，runtime nodejs20，region cn，公开访问）发布为 `https://37oh0vlb2ukleg6m2nl.traesite.cn`；`/api/health` 返回 `modelConfigured:true`，并已用真实 DeepSeek 模型完成一次 8 题生成请求。

### 12.2 仍未存在

- 完整真实题集。
- 真实用户数据与试用记录（公开部署已完成，见 12.1）。
- `/about` 支持页。
- OpenDesign 组件展示页对应的正式 `/components` 路由。

### 12.3 明确记录

- `/practice`、`/report` 和 `/compare` 仍保留固定原型内容；真实数据只在 `/practice/:sessionId`、`/report/:sessionId` 和 `/compare/:sessionId`。
- `/settings` 列出真实会话；导出、反馈、自报修改、单条会话/记录删除和全部清除均是真实 localStorage 操作，失败时可见且不静默覆盖损坏数据。
- 答题页评估失败会保存 `status: "failed"` 的评估记录，报告显示“部分数据”，不会把失败当作 0 分。
- 报告指标由 BFF 的确定性代码计算；模型只提供解释文案，报告写入前仍由状态机校验哈希和版本。
- 第二轮由 `START_ROUND_TWO` 守卫：第一轮报告必须存在、题集哈希必须复算通过、第二轮不能重复创建；对比页在 `invalid` 或 `partial` 时不会伪装完整进步。
- 首页生成、评估和报告都通过同源接口；未配置模型或未部署 BFF 时会显示失败，并保留材料草稿、回答和可重试状态。
- 当前使用 localStorage，不是 Dexie/IndexedDB；已引入 Zod 和 Vitest，未引入 Tailwind、Zustand、TanStack Query、Radix、Recharts。

## 13. 可执行命令

**当前状态：React UI 脚手架已建立。** 以下为实际存在的命令；不要声称未定义的脚本存在。

| 目的 | 命令 | 状态 |
|---|---|---|
| 安装依赖 | `npm install` | 可用 |
| 开发服务器 | `npm run dev` | 可用 |
| 构建 | `npm run build`（`tsc -b && vite build`） | 可用 |
| 生产服务端打包 | `npm run build:server`（`vite build --config vite.server.config.ts`） | 可用；输出 `dist-server/server.mjs` |
| TypeScript 检查 | `npm run typecheck`（`tsc -b`） | 可用 |
| 预览构建 | `npm run preview` | 可用 |
| Lint | `npm run lint` | 尚未定义 |
| 单元测试 | `npm run test` | 可用；同时运行 unit、integration 与 component |
| API 集成测试 | `npm run test:integration` | 可用；仅运行 `tests/integration/` |
| 组件测试 | `npm run test:component` | 可用；仅运行 `tests/component/`，jsdom + RTL + MSW |
| 单测覆盖率 | `npm run test:coverage` | 可用；shared、server/validation、server/llm、server/http、server/security、src/db 与 src/services 总阈值 95% |
| E2E | `npm run test:e2e` | 可用；Playwright + 本地 Chrome + `webServer`，网络路由 mock |
| 格式化 | `npm run format` | 尚未定义；Prettier 未安装 |
| Serverless 本地开发 | 按部署平台补充 | 尚未建立；`api/` 使用 Web 标准 Request/Response 与 Edge runtime 声明 |

当前自动化测试覆盖 shared 领域逻辑、仓储、三个 BFF 接口、前端生成/答题/报告流程，以及生成→评估→报告三接口串联；RTL + MSW 组件测试覆盖首页、答题页和报告页的关键状态；E2E 覆盖示例材料、两轮闭环与生成失败主路径，全部 mock 网络，不调用真实模型。

规则：使用任何命令前先检查实际 `package.json`；不存在就明确说明，不得编造。

## 14. Definition of Done

一个功能只有同时满足以下条件才算完成：

- 功能正常，用户能完成主任务，而不只是看到界面。
- `loading`、`empty`、`error`、`disabled` 和恢复路径完整。
- 移动端可用；375px 无横向滚动。
- 键盘可操作；焦点、ARIA 和对比度达标。
- 不泄露隐私、用户原文或模型密钥。
- 数据可恢复；保存失败可见；请求失败不丢输入、草稿或报告。
- 测试通过；核心评分逻辑有单测。
- 没有伪造数据、假报告、假分数或伪成功状态。
- 文档同步更新；模拟边界明确标注。
- 修改文件清单和未接入部分已说明。

## 15. 写作约束与维护

- 使用中文；具体、短句、可扫描。
- 不复制整份 PRD；不写“注意代码质量”这类空话。
- 每条规则应能用于实际判断。
- 对未确定事项明确写“待确认”。
- 默认使用相对路径。
- 不在本文件中写入 API Key、真实 token、个人隐私或机器专用密钥。
- 控制长度，优先写真正影响实现决策的规则。
- 任何技术栈、命令、评分公式、P0 范围或原型状态变化时，同步更新本文件。

### 15.1 待确认

- OpenDesign 项目是否纳入本仓库版本管理，以及后续设计变更如何同步到 React UI。
- 正式后端反馈契约；当前本地反馈使用 `defenseloop-feedback-list` 和 `defenseloop-selfreport-list` 两个 localStorage 键。
- `/about` 是否保留为 P0 支持页；PRD 列为 P0，用户本轮 P0 清单未提。
- 部署平台已选定：Trae 内置部署（FunctionWeb，Node.js 20，region cn），公开链接 `https://37oh0vlb2ukleg6m2nl.traesite.cn`；生产入口为 `server/production/node-server.ts`。Serverless 最大执行时间、并发与长期国内访问方案仍待观察。
- Lint 和格式化脚本尚未建立；当前已有 `typecheck`、`build`、`test`、`test:integration`、`test:component`、`test:coverage` 和 `test:e2e`。
- 当前 UI 复用 OpenDesign `design.css` 而非 Tailwind；是否长期保留该方案待确认。
- OpenDesign 组件页是否转化为正式 `/components` 路由。
- `PracticeSettings.maxFollowUpsPerSession` 字段名与“每轮最多 3 次”的语义不完全一致；实现按每轮执行，建议改名为 `maxFollowUpsPerRound`。
- 最大内容宽度不一致：PRD 与技术设计写 1180px，UI 设计文档写 1240px；实现前统一。
- 综合分内部精度不一致：PRD 写保留两位小数用于对比，技术设计写最多四位小数；计算与对比必须使用同一精度。
- 高风险缺口定义不完全一致：PRD 包含“关键论证链条无法成立”，技术设计只给出“关键证据 missing”的确定性映射；P0 以确定性映射为准，更宽定义待确认。
- 难度设置是否在 P0 UI 暴露未统一：PRD 将“问题难度切换”列为 P1，技术设计 P0 数据模型含 `difficulty`；建议 P0 固定 `standard`，字段保留。
- 技术设计的 `RoundReport` 未包含 `questionSetHash`、`scoringVersion`、`promptVersion`，无法让比较函数独立校验两轮版本；当前共享契约补充这三项，待技术设计统一。
- 技术设计的 `computeRoundMetrics` 签名未传入有效练习时长；当前实现将 `effectiveDurationSeconds` 作为第五个参数，待技术设计统一。
- 技术设计的 `SessionRecord` 要求 draft 阶段也存在完整 baseline，会诱导伪造空题集；当前实现新增 `SessionDraft`、令 `baseline` 可空，并采用异步纯函数 `transition` 复算生成与二轮基线哈希，待技术设计统一。

### 15.2 文末记录

- 创建日期：2026-12-07。
- 最后更新：2026-12-08，完成首次公开部署（Trae 内置部署，FunctionWeb/Node.js 20），新增 Node 生产适配层与结构化请求日志后。
- 依据文档：`docs/PRODUCT.md`、`docs/答辩雷达-产品需求文档.md`、`docs/答辩雷达-技术设计文档.md`、`docs/答辩雷达-OpenDesign UI设计文档.md`、`docs/TRAE全国大学生创造力大赛参赛分析.md`、OpenDesign `HANDOFF.md`（外部设计项目）。
- 最后更新规则：脚手架建立、技术栈变化、评分公式变化、P0 范围变化、OpenDesign 原型状态变化时，必须更新第 4、12、13 节并重新核对待确认项。
- 未完成事项：见 15.1。
