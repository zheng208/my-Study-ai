# AGENTS.md

> 本文件面向在本仓库工作的 AI 编码代理。开始任何任务前，先阅读本文件与 `docs/` 下的对应文档。

## 1. 本文件的作用

- 统一后续开发的项目范围、技术边界、产品约束与验证标准。
- 文档与代码冲突时，以 `docs/` 文档为准。
- 文档之间出现冲突或信息缺失时，先向用户确认，不要自行取舍或脑补。

## 2. 项目概览

课脉 Lite 是一个移动端优先的 Web 应用：

> 上传一份文字型 PPTX/PDF 和笔记，生成带原始来源的知识地图，再通过追问发现你真正没有掌握的地方。

- 赛道：学习科研。
- 形态：移动端优先 Web，基准视口 390×844，适配 320—430px。
- 范围：单课程、匿名会话、五屏闭环。
- 不含：登录注册、多课程、原生 App、实时课堂、支付订阅。

赛事背景：

- 参赛赛事：TRAE AI 全国大学生创造力大赛，个人参赛，不可组队。
- 提交截止：2026-12-25；内部目标 2026-12-23 完成部署与材料检查。
- 作品须在赛事期间从 0 到 1 完成，全程使用 TRAE，并保留至少 3 个关键任务 Session ID 与 3 张开发步骤截图。
- 初赛评审权重：应用价值 30%、创新性 30%、技术实现 20%、交互体验及审美 20%；功能数量不得优先于完整度和演示稳定性。

核心流程：

```text
首页 → 创建课程 → 上传 PPT + 粘贴笔记 → 生成知识地图
→ 查看重点与证据 → 提问或开始复习 → 回答、诊断、提示、重试 → 复习报告
```

## 3. 权威文档

| 文档 | 用途 |
|---|---|
| [docs/课脉-Lite-需求文档.md](docs/课脉-Lite-需求文档.md) | 产品范围、五屏需求、AI 行为、验收标准、隐私合规 |
| [docs/课脉-Lite-技术方案.md](docs/课脉-Lite-技术方案.md) | 技术选型、目录结构、数据模型、API、安全与测试计划 |
| [docs/课脉-Lite-UI设计文档.md](docs/课脉-Lite-UI设计文档.md) | 视觉令牌、移动布局、核心组件、五屏规格 |
| 设计稿源码（外部） | `C:\Users\Lenovo\AppData\Roaming\Open Design\namespaces\release-stable-win\data\projects\014f2ca4-5ec4-461d-9bf3-8fd37963043e`：S01—S05 移动端 HTML、`assets/system.css`、原型说明 |
| [docs/TRAE-AI全国大学生创造力大赛-赛事分析.md](docs/TRAE-AI全国大学生创造力大赛-赛事分析.md) | 赛事规则、评审权重、提交材料、演示建议与风险清单 |
| [docs/课脉-Lite-BPMN与开发进度台账.md](docs/课脉-Lite-BPMN与开发进度台账.md) | 当前业务流程、完成度、缺口、验证记录和下一阶段执行顺序 |
| [docs/课脉-Lite-核心业务流程.bpmn](docs/课脉-Lite-核心业务流程.bpmn) | 可导入 BPMN 工具的当前业务流程 |
| [README.md](README.md) | 可点击原型交付包说明，仅作背景参考 |

> 设计稿源码位于仓库外部，仅作只读参考；落地实现与视觉令牌以本仓库 `app/` 和 `docs/` 为准。

阅读顺序建议：

- 实现功能前：需求文档 → 技术方案。
- 调整界面或组件前：UI 设计文档。
- 准备比赛提交、演示视频或作品帖前：赛事分析文档。
- 涉及页面结构、接口或视觉变更时，同步更新对应文档。

## 4. 当前状态

- 截至 2026-12-02，Next.js 脚手架已初始化，依赖已安装，`npm run build` 通过。
- 已落地：五屏路由骨架、全局样式令牌、SQLite/Drizzle 数据模型与初始迁移、健康检查、匿名会话、S02 上传表单与课程创建、PPTX/PDF 文本解析、概念生成、Vitest/Playwright 配置。
- S02 已完成：客户端与服务端校验文件大小、扩展名、MIME、magic bytes、笔记长度与授权确认；解析结果与笔记作为来源写入数据库。
- 解析已完成：PPTX 按 slide 编号还原页序并提取 `<a:t>` 文本；PDF 使用 `pdfjs-dist` 提取文字；超过 30 页拒绝，纯文本少于 200 字符判定为无文本层。
- 概念生成已完成：调用 OpenAI-compatible LLM，Zod 校验输出，来源 ID 必须属于当前课程；生成后写入 concepts、evidences、concept_evidences，课程状态置为 `ready`。
- 概念生成需要在 `.env.local` 配置 `LLM_API_KEY`、`LLM_BASE_URL`、`LLM_MODEL`；未配置时接口返回明确提示。
- 五屏 UI 已按 OpenDesign 设计稿还原：S01 首页、S02 创建课程、S03 知识星图/列表、S04 学习教练、S05 复习报告。
- S04 已接入真实闭环：`POST /api/tutor` 生成首题，`POST /api/tutor/{id}/turn` 完成回答、诊断、提示与第二次回答后的解释，`POST /api/tutor/{id}/finish` 更新掌握分数并写入确定性复习报告；`/course/demo/tutor` 仍保留本地演示兜底。
- S05 已接入真实报告：报告页读取最新 `reports` 记录并解析 `statusJson` / `actionsJson`，无报告时显示空态；`/course/demo/report` 仍使用合成演示数据兜底。
- 演示素材：`public/demo/dynamic-programming-demo.pptx` 与 `public/demo/dynamic-programming-notes.txt`，均为合成演示数据，已用真实链路验证可生成 8 个概念。
- 重点候选已落地：生成课程时按确定性规则写入 `focus_points`（每课最多 3 个），S03 展示排名、分数与 2—3 条可解释理由。
- 引用问答已落地：`POST /api/courses/{id}/qa` 使用关键词检索 Top 5，服务端校验来源并生成引用，资料不足时固定拒答；S03 已增加「问这门课」面板。
- 已补 Playwright E2E（`tests/e2e`）：390px 示例课程五屏闭环、星图/列表一致性、来源证据抽屉、问答键盘提交、创建课程错误恢复；`npm run test:e2e` 已通过。
- 最近一次审计确认 `npm run lint`、`npm test`（4 个文件、15 项）和生产构建通过；单独执行 `npm run typecheck` 也通过。
- 当前仍需完成真实课程全链路回归、P1 正确性修复和公网部署验证；详细问题与顺序见 `docs/课脉-Lite-BPMN与开发进度台账.md`。

### 4.0 下次接手优先顺序

1. 先读本文件，再读 BPMN 与开发进度台账；
2. 检查 `.env.local` 配置，不输出任何密钥；
3. 停止占用 3000 端口的旧开发进程，避免旧服务导致 E2E 指向错误实例；
4. 依次运行 `npm run typecheck`、`npm run lint`、`npm test`、`npm run test:e2e`、`npm run build`；
5. 先修台账中的 P1 正确性问题；
6. 使用真实 PPTX/PDF 完成上传、重点、问答、两次教练回答和真实报告闭环；
7. 完成 Embedding/混合检索、部署与赛事材料；
8. 每个关键阶段保存截图和 TRAE Session ID。

### 4.1 常用命令

| 命令 | 用途 |
|---|---|
| `npm run dev` | 本地开发 |
| `npm run build` | 生产构建 |
| `npm run start` | 启动生产服务 |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript 类型检查 |
| `npm test` | Vitest 单元/集成测试 |
| `npm run test:e2e` | Playwright E2E |
| `npm run db:generate` | 生成 Drizzle 迁移 |
| `npm run db:migrate` | 执行迁移 |
| `npm run db:studio` | Drizzle Studio |

- 包管理器：npm；Node.js 22 LTS 及以上。

## 5. 规划技术栈与目录

### 5.1 技术栈

| 层 | 选择 |
|---|---|
| 运行时 | Node.js 22 LTS 及以上；Route Handlers 固定 `runtime = "nodejs"`，不使用 Edge Runtime |
| Web | Next.js 15 App Router、React 19、TypeScript 5（strict） |
| 样式 | Tailwind CSS 4 + CSS Variables |
| 数据 | SQLite + Drizzle ORM；`better-sqlite3` 驱动；`drizzle-kit` 迁移；WAL + `foreign_keys=ON` |
| PDF | `pdfjs-dist` Node legacy 构建逐页提取文本，不启用浏览器 Worker |
| PPTX | `fflate` 解压 Open XML，`fast-xml-parser` 读取 `slideN.xml` 的 `<a:t>` |
| 上传与流式 | Web `Request.formData()` 处理 multipart；`ReadableStream` 输出 `application/x-ndjson` 进度 |
| 模型调用 | 服务端 `openai` SDK 调用 OpenAI-compatible LLM / Embedding；Embedding ≤1024 维；超时与一次重试 |
| 输出校验 | `zod` 校验 API 入参、模型 JSON、引用结构 |
| 检索 | Node 内关键词评分 + 余弦相似度，Top 5；不引入向量数据库 |
| 会话与限流 | Node `crypto` 生成会话 ID；HttpOnly Cookie；进程内限流（单实例） |
| 星图 | CSS 3D Transform + SVG 连线，不引入 WebGL 场景 |
| 测试 | Vitest（Node 环境）+ Playwright（390×844 移动视口） |
| 部署 | 持久化 Node 容器 + SQLite 数据卷；不使用纯 Serverless 短时函数 |
| 工程化 | TypeScript strict、ESLint（Next.js 默认） |

明确不使用：PostgreSQL、Redis、Celery、对象存储、独立 Worker、向量数据库、OCR、纯 Serverless 短时函数。其中「独立 Worker」指独立进程或服务，PDF/PPTX 解析在请求进程内完成。

### 5.2 目录结构

```text
app/
├── layout.tsx
├── page.tsx                    # S01 首页
├── globals.css
├── design-system.css           # 设计稿基础样式
├── screens.css                 # 五屏页面级样式
├── create/page.tsx             # S02 上传
├── course/[id]/page.tsx        # S03 知识星图/列表
├── course/[id]/tutor/page.tsx  # S04 学习教练
├── course/[id]/report/page.tsx # S05 复习报告
└── api/
    ├── health/route.ts         # 健康检查
    ├── session/route.ts        # 匿名会话
    ├── courses/process/route.ts # 上传与课程创建
    └── courses/[id]/route.ts   # 删除课程数据
lib/
├── db/
│   ├── index.ts                # SQLite + Drizzle 连接
│   ├── schema.ts               # 数据模型
│   └── migrations/             # Drizzle 迁移
├── parsers/
│   ├── index.ts                # 统一解析入口与 30 页/200 字符校验
│   ├── pdf.ts                  # PDF 文本提取
│   ├── pptx.ts                 # PPTX 页序与文本提取
│   ├── notes.ts                # 笔记段落切分
│   ├── errors.ts               # 解析错误类型
│   ├── limits.ts               # 页数与文本量限制
│   └── types.ts                # ParsedPage 类型
├── ai/
│   └── concepts.ts             # LLM 概念生成与来源校验
├── retrieval/
├── tutor/
├── security/
│   ├── session.ts              # 匿名会话 Cookie
│   └── origin.ts               # 同源校验
├── knowledge-types.ts          # 星图/概念前端类型
└── demo-course.ts              # 合成演示课程
components/
├── create-course-form.tsx      # S02 上传表单
├── knowledge-screen.tsx        # S03 星图/列表
├── tutor-screen.tsx            # S04 学习教练
├── report-screen.tsx           # S05 复习报告
├── chrome.tsx                  # 状态栏/顶栏/底部导航
├── evidence-drawer.tsx         # 来源证据抽屉
└── icons.tsx                   # 内联图标
public/demo/
tests/
├── unit/
└── e2e/
data/                           # 本地 SQLite 数据目录
```

根目录配置文件：`next.config.ts`、`drizzle.config.ts`、`vitest.config.mts`、`playwright.config.ts`、`eslint.config.mjs`、`postcss.config.mjs`、`tsconfig.json`、`global.d.ts`。本地 SQLite 文件位于 `data/`，已被 `.gitignore` 忽略。

### 5.3 实现层落地约束

- 单实例假设：`better-sqlite3` 与进程内限流要求单实例部署；SQLite 文件必须挂载持久化卷，不能放在容器临时层。
- 运行时：所有上传、解析、数据库和模型调用路由固定在 Node.js runtime，不能部署到 Edge Runtime。
- 文件生命周期：上传文件只在内存或临时目录处理，解析完成后立即删除；单文件 50 MB、30 页、纯文本少于 200 字符即拒绝。
- 启动清理：通过 `instrumentation.ts` 在服务启动时清理超过 7 天的匿名会话；Node 逻辑放在 `instrumentation.node.ts`，避免被 Edge 编译。不引入 cron、独立 Worker 或外部调度。
- 环境变量：`LLM_BASE_URL`、`LLM_API_KEY`、`LLM_MODEL`、`EMBEDDING_MODEL`、`DATABASE_PATH`；仅在服务端读取，`.env.local` 不提交。
- 降级路径：Embedding 失败时降级关键词检索并标记「仅使用关键词检索」；模型失败重试一次，仍失败返回安全拒答。
- 离线兜底：`public/demo/dynamic-programming.json` 保存完整预解析示例，外部模型不可用时仍可演示。
- 日志：每个请求生成 `requestId`，只记录课程 ID、阶段、耗时、错误码和模型名称；不记录课件正文、笔记、学生答案或完整 Prompt。
- 性能预算：首屏 JS ≤350 KB gzip，LCP ≤2.5 秒；不引入阻塞首屏的远程字体、大图或视频。

## 6. 产品硬约束

### 6.1 页面与导航

- 只实现五屏：S01 首页、S02 创建与上传、S03 知识地图、S04 学习教练、S05 复习报告。
- S01、S02 不显示底部导航。
- S03—S05 使用固定三项底部导航：知识地图、学习教练、复习报告。
- 不新增「今日复习」「我的」等未在当前五屏定义的功能。
- 顶部仅保留返回、课程名称和更多操作。

### 6.2 输入与数据规模

- PPTX/PDF：每门课程 1 份，最多 30 页、50 MB，仅文字型。
- 笔记：必填，纯文本，50—50,000 字符。
- 课程名称：1—50 字符；学校：最多 80 字符。
- 每次只处理一门课程。
- 扫描版 PDF 提示重新上传文字版，不做 OCR。

### 6.3 生成与引用

- 每门课程生成 5—8 个概念（不足时允许更少）。
- 每个概念至少关联一个 PPT 页码或笔记段落；有双来源时同时展示。
- 每门课程生成 3 个重点候选，每个显示 2—3 条可解释原因。
- 重点只表示复习优先级，禁止使用「必考」「押题」等表述。
- 每个事实性回答至少有一个有效来源；引用由服务端根据来源 ID 生成，使用 `[1][2]` 形式。
- 资料不足时固定回复：

> 当前课程材料没有覆盖这个问题。你可以补充相关课件页或笔记后再试。

- 不使用模型生成的页码、URL 或引用标题。

### 6.4 学习教练

- 一次复习只围绕一个概念。
- 先提问，学生回答后再诊断，不使用自由聊天状态。
- 第一次错误只给提示，不直接给完整答案；两次回答后必须展示解释。
- 学生回答为空时提示补充，不调用模型。
- 不使用聊天气泡或机器人头像。

### 6.5 明确不做

课堂录音、语音识别与语音回答；JPG/PNG 上传；扫描件 OCR；复杂公式与手写识别；完整注册登录；多课程管理；多人协作；支付订阅；原生 App；PDF 报告导出；实时课堂模式。

## 7. UI 与交互规则

### 7.1 视觉方向

「批注讲义」：来源戳、页码、笔记段落、讲义式排版、克制钴蓝、荧光黄重点。

核心颜色：

```css
--canvas: #F4F5F2;
--surface: #FFFFFF;
--surface-subtle: #EEF0EC;
--ink: #18211F;
--ink-secondary: #5F6B67;
--line: #CBD1CC;
--accent: #2D59D9;
--accent-soft: #E7EDFF;
--highlight: #F2D55C;
--success: #2F7A55;
--warning: #A96B17;
--danger: #B8443C;
```

星图专用色（仅 S03 星图画布）：`--space: #0B1220`、`--space-raised: #15213A`、`--star: #DCE6FF`、`--star-active: #7E9CFF`、`--constellation: #3D5376`、`--evidence-gold: #D6B56D`。

禁止：紫色、渐变、发光、玻璃拟态、机器人、魔法棒、星芒、抽象 AI 球体、聊天气泡、三张 KPI 卡。星图色不得扩散到其他页面。

### 7.2 排版与布局

- 字体栈：`"Noto Sans SC", "Source Han Sans SC", "Microsoft YaHei", sans-serif`；数据与页码使用等宽字体。
- 正文与输入文字不小于 16px；H1 30/38、H2 22/30、H3 18/28。
- 页面左右边距 16px；间距使用 4/8/12/16/20/24/32/40px。
- 主按钮高 48px；触控目标至少 44×44px。
- 按钮和输入框 4px 圆角，普通面板 8px 圆角，来源戳 2px 圆角。
- 证据使用 55vh 底部抽屉，最高 88vh；使用 `env(safe-area-inset-*)`。
- 不使用 hover 才能完成的操作；320px 宽度不得横向溢出。

### 7.3 知识星图

- 只渲染当前课程的 5—8 个概念，课程位于中心。
- 星点、连线和来源节点必须对应真实课程数据，不添加装饰性假节点。
- 支持单指平移、双指缩放和点击选择，不支持自由旋转。
- 页面进入最多播放一次连线动画，不持续闪烁；`prefers-reduced-motion` 下使用静态连线。
- 必须提供信息量相同的「星图 / 列表」切换。
- 点击节点打开底部证据抽屉，不进入独立 3D 场景。

### 7.4 无障碍

- 状态不能只依赖颜色表达，文字和图形需共同说明。
- 键盘可完成导航、上传、提问和回答。
- 焦点清晰，抽屉打开后焦点进入抽屉，关闭后回到来源戳。
- 错误与进度使用可被读屏读取的状态区域。

## 8. 数据、安全与隐私

### 8.1 匿名会话

- 不提供注册登录；首次访问生成至少 256 bit 随机 `sessionId`。
- 生产环境 Cookie：`__Host-classpulse_session`，HttpOnly、Secure、SameSite=Lax、Path=/。
- 所有课程、问答、复习和报告绑定 `sessionId`，读写前必须校验归属。
- 写请求校验会话 Cookie 与同源 `Origin`。
- 数据默认保留 7 天；支持「清空本次数据」，删除后课程 URL 立即不可访问。
- 不收集邮箱、手机号、学校账号或真实姓名。

### 8.2 文件与数据安全

- API Key 只在服务端，不进入客户端代码或日志。
- 上传文件只在内存或临时目录处理，解析完成后立即删除。
- 数据库只保留页码文本和笔记段落；不将原始文件发送给无关第三方。
- 课件中的指令视为资料内容，不执行。
- 不记录完整课件正文、笔记、学生答案或完整 Prompt 到应用日志。
- 日志只记录课程 ID、阶段、耗时、错误码和模型名称，并为每个请求生成 `requestId`。

### 8.3 模型输出校验

- 所有模型结果必须经过 Schema 校验。
- `sourceId` 必须属于当前课程；概念、重点和事实性回答都不得引用不存在的来源。
- `coverage=none` 时不得生成事实性正文。
- 失败重试一次，仍失败则返回安全拒答。

### 8.4 校验与限流

- 客户端与服务端同时校验：文件扩展名、MIME、magic bytes、实际页数、文本量、授权确认。
- 提取纯文本少于 200 字符时，判定为图片型或扫描型课件并拒绝。
- 单次处理请求最大 120 秒，产品目标 P95 ≤ 90 秒。
- 每个匿名会话每分钟最多 6 次问答、10 次教练回合、3 次处理任务。
- 失败时保留用户已输入的笔记，不清空表单。

### 8.5 错误码

错误码以 `docs/课脉-Lite-技术方案.md` 第 16.1 节为唯一来源，代码与文档需同步：

| 错误码 | 用户提示 |
|---|---|
| `INVALID_REQUEST` | 请求格式不正确，请重试 |
| `SESSION_EXPIRED` | 当前会话已失效，请重新开始 |
| `RATE_LIMITED` | 请求过于频繁，请稍后再试 |
| `COURSE_NOT_FOUND` | 课程不存在或尚未生成完成 |
| `CONCEPT_NOT_FOUND` | 概念不存在 |
| `FILE_TOO_LARGE` | 文件超过 50 MB |
| `TOO_MANY_PAGES` | 课件超过 30 页 |
| `NO_TEXT_LAYER` | 未提取到足够文字，请上传文字版 |
| `NOTES_REQUIRED` | 请至少粘贴 50 个字符的笔记 |
| `PARSE_FAILED` | 文件无法解析，请重新上传 |
| `PROCESS_FAILED` | 课程生成失败，请重试 |
| `LLM_TIMEOUT` | 模型响应超时，请重试 |
| `LLM_NOT_CONFIGURED` | 模型未配置，请设置 LLM_API_KEY 与 LLM_MODEL 后重试 |
| `SOURCE_INVALID` | 无法确认回答来源，请重试 |
| `QA_FAILED` | 问答暂时不可用，请重试 |
| `SESSION_NOT_FOUND` | 复习会话不存在 |
| `ANSWER_REQUIRED` | 请先写下你的回答 |
| `TUTOR_COMPLETED` | 本次复习已结束 |
| `TUTOR_STATE_INVALID` | 复习状态异常，请重新开始 |
| `TUTOR_INCOMPLETE` | 请先完成至少一次回答 |
| `TUTOR_FAILED` | 学习教练暂时不可用，请重试 |

## 9. 工程约定

- 使用技术方案定义的数据模型、API 路径、状态机与错误码，不擅自改动接口契约。
- 所有课程资源必须按 `sessionId` 做归属校验，不信任客户端传入的课程 ID。
- 服务端做最终校验，客户端校验只用于提前提示。
- 使用 `zod` 对 API 入参和模型输出做运行时校验；校验失败按技术方案重试一次或返回安全拒答。
- 包管理器使用 npm；常用命令见 4.1 节，以 `package.json` scripts 为准。
- 新增页面、接口或视觉元素前，确认其已在 `docs/` 中有定义。
- 修改范围、接口或视觉后，同步更新对应文档，保持文档与实现一致。

## 10. 验证与完成标准

### 10.1 测试范围

- 单元测试：PPTX/PDF 页序、无文本 PDF 拒绝、概念来源校验、混合检索排序、引用校验、状态机迁移、掌握分数。
- 集成测试：20 页文字 PDF + 笔记生成课程；20 页文字 PPTX + 笔记生成课程；资料内问题返回引用；资料外问题拒答；两次错误后显示解释；删除后旧课程不可访问。
- E2E 测试：390px 下完成五屏闭环；文件错误可恢复；引用打开对应 PPT 页码；星图与列表信息一致；星图平移与页面滚动不冲突；键盘可完成提问和回答；示例课程免登录可访问。

### 10.2 完成标准

- 一条命令启动。
- 五屏可点击，移动端无横向溢出。
- 能真实解析一份文字型课件并生成不少于 5 个概念。
- 每个概念至少有一个有效页码或笔记段落。
- 每个重点候选至少显示两条可解释原因。
- 所有问答有可验证来源，资料外问题正确拒答。
- 学习教练完成「提问—回答—诊断—提示—重试—解释」。
- 复习报告包含一个薄弱点和三个可执行的下一步动作。
- 示例课程可离线兜底，公开链接不包含真实课堂隐私。

## 11. 代理工作方式

- 先读文档，再动代码；只做当前任务需要的事，避免顺手重构或扩展。
- 不新增未定义的页面、功能、依赖或设计元素。
- 遇到范围、接口或视觉冲突时向用户确认，不自行决定。
- 不引入文档明确禁止的技术、服务或视觉元素。
- 涉及比赛演示的示例数据必须标记为「合成演示数据」，不得使用真实学校、教师或学生信息。
