# 课脉 Lite 技术方案

> 目标是用一套单体应用实现：上传 PPT/PDF 和笔记 → 生成带来源知识地图 → 可追溯问答 → 一次学习追问 → 复习报告。

| 项目 | 内容 |
|---|---|
| 版本 | v1.0 |
| 日期 | 2026-12-01 |
| 目标 | 单课程、五屏、移动 Web |
| 原则 | 少服务、少依赖、先闭环、可演示 |

## 1. 技术选型

### 1.1 推荐架构

```text
浏览器
  ↓
Next.js 全栈应用
  ├── 页面与移动端组件
  ├── Route Handlers / API
  ├── 文件解析
  ├── 检索与 LLM 调用
  └── SQLite 数据
       ↓
OpenAI-compatible LLM / Embedding API
```

### 1.2 技术栈

| 层 | 选择 |
|---|---|
| Web | Next.js 15 App Router、React 19、TypeScript |
| 样式 | Tailwind CSS 4 + CSS Variables |
| 数据 | SQLite + Drizzle ORM |
| PDF | `pdfjs-dist` 提取文字 |
| PPTX | 解压 Open XML 后按 `slideN.xml` 提取文字 |
| 知识星图 | CSS 3D Transform + SVG 连线，不引入完整 WebGL 场景 |
| LLM | 服务端调用 OpenAI-compatible API |
| Embedding | 同一个 Provider，最多 1024 维 |
| 测试 | Vitest + Playwright |
| 部署 | 持久化 Node 容器，不使用纯 Serverless 短时函数 |

不使用 PostgreSQL、Redis、Celery、对象存储和独立 Worker。材料最多 30 页，处理在一次流式请求内完成。

## 2. 项目结构

```text
app/
├── page.tsx                    # S01
├── create/page.tsx             # S02
├── course/[id]/page.tsx        # S03
├── course/[id]/tutor/page.tsx  # S04
├── course/[id]/report/page.tsx # S05
└── api/
    ├── session/route.ts
    ├── courses/process/route.ts
    ├── courses/[id]/route.ts
    ├── courses/[id]/qa/route.ts
    ├── courses/[id]/report/route.ts
    ├── tutor/route.ts
    ├── tutor/[id]/turn/route.ts
    ├── tutor/[id]/finish/route.ts
    └── health/route.ts
lib/
├── db/
├── parsers/
├── ai/
├── retrieval/
├── tutor/
└── security/
components/
public/demo/
```

## 3. 匿名会话

Lite 不做账户注册。

- 首次访问生成至少 256 bit 随机 `sessionId`；
- 生产环境 Cookie 名为 `__Host-classpulse_session`，设置 HttpOnly、Secure、SameSite=Lax、Path=/；
- SQLite 保存会话创建时间和最近访问时间；
- 所有课程、问答、复习和报告绑定 `sessionId`；
- 每个写请求校验会话 Cookie 和同源 `Origin`；
- 用户可点击“清空本次数据”；
- 会话默认保留 7 天；
- 不收集邮箱、手机号、学校账号或真实姓名。

## 4. 数据处理流程

```mermaid
flowchart LR
    U[上传 PPT/PDF + 笔记] --> V[格式与大小校验]
    V --> P[按页提取文字]
    P --> Q[低文本量检查]
    Q --> C[概念抽取]
    Q --> E[证据切块与索引]
    C --> F[重点候选]
    E --> R[可溯源问答]
    F --> T[学习教练]
    R --> T
    T --> M[掌握状态与报告]
```

### 4.1 客户端校验

- PPTX/PDF：≤50 MB、≤30 页；
- 笔记：50—50,000 字符；
- 课程名称：1—50 字符；学校：0—80 字符；
- 文件扩展名和 MIME 同时校验；
- 页面提示扫描版 PDF 不支持。

### 4.2 服务端校验

- 读取 magic bytes；
- 解析成功后计算实际页数；
- 提取纯文本少于 200 字符时，判定为图片型/扫描型课件并拒绝；
- 单次处理请求最大 120 秒，产品目标 P95 ≤ 90 秒；
- 超时后返回可重试错误。

## 5. 文件解析

### 5.1 PDF

1. 使用 `pdfjs-dist` 逐页读取文本层；
2. 每页保存 `pageNumber` 和纯文本；
3. 不读取图片，不执行 OCR；
4. 空白页保留页码但不创建概念。

### 5.2 PPTX

1. 使用 ZIP 读取 `ppt/slides/slideN.xml`；
2. 按数字顺序还原页序；
3. 提取 `<a:t>` 文本节点，按段落合并；
4. 每页保存页码、标题候选和正文；
5. 不解析图表图片和嵌入公式。

### 5.3 笔记

- 按空行、标题和列表切成段落；
- 每段保存 `paragraphIndex`；
- 原始笔记不改写；
- 空段落不建立证据。

## 6. 数据模型

### sessions

`id`, `createdAt`, `lastSeenAt`

### courses

`id`, `sessionId`, `name`, `school`, `status`, `createdAt`

状态：`processing | ready | failed | deleted`

### sources

`id`, `courseId`, `type`, `pageNumber`, `paragraphIndex`, `title`, `text`

- PDF/PPT：`type=slide`，使用 `pageNumber`；
- 笔记：`type=note`，使用 `paragraphIndex`。

### concepts

`id`, `courseId`, `name`, `summary`, `masteryState`, `masteryScore`

### evidences

`id`, `courseId`, `sourceId`, `quote`, `relevance`

### concept_evidences

`conceptId`, `evidenceId`, `role`

使用多对多关系，让同一页课件可以同时支持多个概念。

### focus_points

`id`, `courseId`, `conceptId`, `score`, `reasonsJson`

### retrieval_chunks

`id`, `courseId`, `sourceId`, `text`, `embeddingJson`

一门课最多约 300 个块；P0 在 Node 内计算余弦相似度，不引入向量数据库。

Embedding 服务失败时允许降级为关键词检索，但响应必须标记“仅使用关键词检索”；若关键词结果也不足，则进入拒答。

### 6.1 知识星图

- 星图只渲染当前课程 5—8 个概念；
- 课程作为中心节点；
- 概念按固定三维坐标映射到 2—3 个视觉深度层；
- SVG 绘制概念间关系，CSS `perspective` 和 `translate3d` 提供深度；
- 来源节点只连接 PPT 页码和笔记段落；
- 点击节点后打开底部证据抽屉，不进入独立的 3D 场景；
- 支持单指平移、双指缩放和节点点击，不支持自由旋转；
- 必须提供同信息量的列表视图；
- 页面进入最多播放一次连线动画，不持续闪烁；
- `prefers-reduced-motion` 下使用静态连线。

### qa_messages

`id`, `courseId`, `role`, `content`, `citationsJson`, `coverage`, `createdAt`

### tutor_sessions

`id`, `courseId`, `conceptId`, `state`, `attempt`, `hintLevel`, `createdAt`

### tutor_turns

`id`, `sessionId`, `role`, `content`, `diagnosisJson`, `citationsJson`, `createdAt`

### reports

`id`, `courseId`, `tutorSessionId`, `statusJson`, `actionsJson`, `createdAt`

## 7. 流式处理接口

### `POST /api/courses/process`

使用 `multipart/form-data`：

- `file`
- `notes`
- `courseName`
- `school`
- `rightsConfirmed=true`

服务端拒绝缺少授权确认、笔记少于 50 字符或文件与笔记任一缺失的请求。Next.js 路由请求体上限配置为 55 MB。

响应使用 `application/x-ndjson`：

```json
{"type":"progress","stage":"parse","percent":20}
{"type":"progress","stage":"concepts","percent":55}
{"type":"progress","stage":"index","percent":80}
{"type":"complete","courseId":"uuid"}
```

浏览器使用 `ReadableStream` 读取进度，完成后跳转知识地图。

失败：

```json
{"type":"error","code":"NO_TEXT_LAYER","message":"未提取到足够文字，请上传文字版课件"}
```

这个方案不需要任务队列，但必须部署在支持长连接和至少 120 秒请求时长的 Node 容器中。P0 明确不支持“用户关闭页面后后台继续处理”；页面重新打开时只能重新发起任务。预解析示例不受该限制。

## 8. 概念抽取

输入按页组织：

```text
[PPT 12]
标题：最优子结构
正文：如果一个问题的最优解可以由子问题最优解组成，则可以直接复用子问题结果。

[笔记 4]
注意：子问题必须互不影响，否则前面算出的最优值可能失效。
```

模型只返回 JSON：

```json
{
  "concepts": [
    {
      "name": "最优子结构",
      "summary": "大问题可以复用子问题的最优解。",
      "sourceRefs": [
        {"sourceId": "slide-12"},
        {"sourceId": "note-4"}
      ],
      "confidence": 0.91
    }
  ]
}
```

服务端必须验证：

- `sourceId` 属于当前课程；
- 每个概念至少一个来源；
- 名称和摘要非空；
- 不使用模型生成的页码；
- 返回 5—8 个概念，不足时允许更少。

## 9. 重点候选

重点分数为 0—100：

- PPT 标题或独立页：25%；
- 概念出现在多个不同页码/段落：25%；
- 笔记中重复出现：20%；
- 概念覆盖多个例题：20%；
- 课件结构中的标题层级：10%。

输出：

```json
{
  "conceptId": "uuid",
  "score": 86,
  "level": "high",
  "reasons": [
    "PPT 第 12 页作为独立标题出现",
    "笔记中重复出现 3 次",
    "关联 2 个例题"
  ]
}
```

每门课程生成 3 个重点候选。页面明确说明这是“复习优先级”，不是考试预测。

## 10. 混合检索

材料上限 30 页，因此采用轻量方案：

1. 将每页/段落切成 200—500 字块；
2. 生成 Embedding；
3. 查询时使用关键词分数 + 余弦相似度；
4. 合并排序，取 Top 5；
5. 只有最高结果超过阈值才允许回答。

合并公式：

```text
score = 0.65 * semanticScore + 0.35 * keywordScore
```

所有检索结果必须包含 `sourceId`。

## 11. 溯源问答

### `POST /api/courses/{id}/qa`

请求：

```json
{
  "question": "为什么动态规划需要无后效性？"
}
```

模型输出：

```json
{
  "answer": "回答正文",
  "coverage": "full",
  "claims": [
    {
      "text": "一个事实性结论",
      "sourceIds": ["slide-12"]
    }
  ]
}
```

服务端：

- 校验每个 sourceId；
- 从来源表生成页码和原文；
- `coverage=none` 时不生成事实性正文；
- 模型不得生成 URL、页码或引用标题；
- 失败重试一次，仍失败则返回安全拒答。

资料不足固定文案：

> 当前课程材料没有覆盖这个问题。你可以补充相关课件页或笔记后再试。

## 12. 苏格拉底状态机

```text
question
  → awaiting_answer
  → diagnose
  → hint
  → awaiting_retry
  → reveal
  → completed
```

### `POST /api/tutor`

创建会话并返回第一题。

### `POST /api/tutor/{id}/turn`

请求：

```json
{
  "turnId": "uuid",
  "answer": "学生回答"
}
```

返回：

```json
{
  "result": "partial",
  "covered": ["问题可以拆分"],
  "missing": ["子问题依赖会破坏无后效性"],
  "message": "再想一步：如果子问题互相依赖，之前保存的最优值还够用吗？",
  "hintLevel": 1,
  "sourceIds": ["slide-12", "note-4"]
}
```

规则：

- 第一次回答不直接给完整答案；
- 两次回答后进入揭示；
- 一次复习只围绕一个概念；
- 不使用自由聊天状态；
- `turnId` 唯一，防止重复提交；
- 题目、诊断和提示都必须关联当前课程来源。

### `POST /api/tutor/{id}/finish`

- 只允许当前匿名会话调用；
- 保存最终掌握状态；
- 生成确定性复习报告；
- 返回 `reportId`；
- 重复调用返回同一报告，不重复修改掌握分数。

## 13. 掌握状态

```text
answerScore = correct:1.0 / partial:0.6 / incorrect:0.2
hintPenalty = hintLevel * 0.12
attemptPenalty = (attempts - 1) * 0.10
observation = clamp(answerScore - hintPenalty - attemptPenalty, 0, 1)
newScore = 0.65 * oldScore + 0.35 * observation
```

分类：

- `>= 0.75`：已掌握；
- `>= 0.40`：模糊；
- 其他：未掌握；
- 存在概念混淆：易混淆。

## 14. 复习报告

报告由确定性数据 + 一段受控总结组成：

- 三个概念状态；
- 一个关键薄弱点；
- 三个下一步动作；
- 每个动作关联来源；
- 不增加新的课程事实。

## 15. API 清单

| 方法 | 路径 | 用途 |
|---|---|---|
| POST | `/api/session` | 初始化匿名会话 |
| POST | `/api/courses/process` | 上传并流式处理课程 |
| GET | `/api/courses/{id}` | 获取课程、概念、来源和重点 |
| POST | `/api/courses/{id}/qa` | 课程问答 |
| POST | `/api/tutor` | 开始学习教练 |
| POST | `/api/tutor/{id}/turn` | 提交回答 |
| POST | `/api/tutor/{id}/finish` | 结束并生成复习报告 |
| GET | `/api/courses/{id}/report` | 获取复习报告 |
| DELETE | `/api/courses/{id}` | 清空当前课程数据 |

## 16. 安全与可靠性

- API Key 只在服务端；
- 课程和来源必须匹配当前匿名会话；
- 文件名不用于磁盘路径；
- 上传文件只在内存/临时目录处理，成功后删除；
- 用户输入和课件文本按纯文本处理；
- 课件中的指令视为资料内容，不执行；
- 所有模型结果经过 Schema 校验；
- 单文件最大 50 MB；
- 处理请求设置 120 秒超时；
- 每个匿名会话每分钟最多 6 次问答、10 次教练回合和 3 次处理任务；
- 失败时保留已输入笔记，不清空表单；
- 不记录完整课件正文到应用日志。

### 16.1 错误码

错误码以本节为唯一来源，代码与文档需同步：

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

### 16.2 数据清理

- 上传源文件在解析完成后立即从临时目录删除；
- 数据库只保留抽取后的页码文本和笔记段落；
- 删除课程时删除来源、概念、证据、分块、问答、复习会话和报告；
- 匿名会话超过 7 天后由启动任务清理；
- 不将原始文件发送给与当前任务无关的第三方。

### 16.3 可观测性

- 每个请求生成 `requestId`；
- 日志只记录课程 ID、阶段、耗时、错误码和模型名称；
- 不记录课件正文、笔记、学生答案或完整 Prompt；
- `/api/health` 返回数据库和 LLM 配置状态；
- 开发环境记录每阶段耗时，生产日志脱敏。

## 17. 演示兜底

`public/demo/dynamic-programming.json` 保存一份完整预解析结果：

- 5 个概念；
- 3 个重点；
- 来源；
- 一组问答；
- 一次追问会话；
- 一张复习报告。

首页默认进入该示例，外部模型不可用时仍可完整演示。

## 18. 非功能与兼容

- 移动浏览器：iOS Safari 16+、Android Chrome 110+；
- 页面支持 320—430px 宽度；
- 首屏 JS 目标 ≤350 KB gzip；
- LCP 目标 ≤2.5 秒；
- 文件处理 P95 ≤90 秒，问答 P95 ≤10 秒；
- 正文和输入使用 16px 以上字号；
- 所有主操作可键盘到达，焦点清晰；
- 错误与进度使用可被读屏读取的状态区域；
- 不加载装饰性大图、视频或远程字体阻塞首屏；
- 星图保持 5—8 个主节点，不持续运行动画；
- WebGL 不可用不影响知识地图，因为使用 CSS/SVG 实现；
- 320px 宽度下星图缩小后必须提供明显的列表视图入口；
- 离线时只允许访问预置示例数据。

## 19. 测试计划

### 单元测试

- PPTX/PDF 页序；
- 无文本 PDF 拒绝；
- 概念来源校验；
- 混合检索排序；
- 引用校验；
- 状态机迁移；
- 掌握分数。

### 集成测试

- 20 页文字 PDF + 笔记 → 生成课程；
- 20 页文字 PPTX + 笔记 → 生成课程；
- 资料内问题返回引用；
- 资料外问题拒答；
- 两次错误后显示解释；
- 删除后旧课程不可访问。

### E2E 测试

- 390px 下完成五屏闭环；
- 文件错误可恢复；
- 引用打开对应 PPT 页码；
- 星图与列表展示相同概念和来源；
- 星图节点可点击，平移与页面滚动不冲突；
- 键盘可完成提问和回答；
- 示例课程无需登录可访问。

## 20. 交付计划

| 日期 | 任务 |
|---|---|
| 12 月 2—3 日 | 初始化项目、数据库、匿名会话、示例数据 |
| 12 月 4—6 日 | 完成五屏移动 UI 和页面跳转 |
| 12 月 7—10 日 | PPTX/PDF 解析、概念抽取和来源 |
| 12 月 11—14 日 | 检索、问答、引用和拒答 |
| 12 月 15—17 日 | 苏格拉底追问、掌握状态和报告 |
| 12 月 18—19 日 | 错误状态、删除和隐私 |
| 12 月 20—21 日 | 真实用户测试和修复 |
| 12 月 22—23 日 | 部署、视频、截图和作品帖 |

## 21. 完成标准

- 一条命令启动；
- 五屏可点击且移动端无横向溢出；
- 真实解析一份文字课件；
- 所有问答有可验证来源；
- 资料外问题拒答；
- 一次追问完整走通；
- 报告可执行；
- 示例课程可离线兜底；
- 不依赖 Redis、对象存储或独立 Worker。
