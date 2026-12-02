# AGENTS.md 技术栈补全方案

## 1. 摘要

对照 `docs/` 中的需求文档、技术方案与 UI 设计文档，审查 [AGENTS.md](file:///d:/AI全栈/Trae创造力大赛/AGENTS.md) 第 5.1 节「技术栈」。结论：现有 10 行技术栈基本是技术方案 1.2 节的摘要，方向正确，但缺少**可落地所需的运行时、驱动、文件解析、流式响应、Schema 校验、限流、部署持久化**等实现层选择。

本方案只修改 `AGENTS.md`：补全技术栈表，并新增「实现层落地约束」小节，不修改 `docs/`，不初始化代码。

## 2. 现状分析

### 2.1 AGENTS.md 现有技术栈

[AGENTS.md](file:///d:/AI全栈/Trae创造力大赛/AGENTS.md#L59-L75) 当前包含：

- Web：Next.js 15 App Router、React 19、TypeScript
- 样式：Tailwind CSS 4 + CSS Variables
- 数据：SQLite + Drizzle ORM
- PDF：`pdfjs-dist`
- PPTX：解压 Open XML
- 知识星图：CSS 3D + SVG
- LLM / Embedding：OpenAI-compatible API
- 测试：Vitest + Playwright
- 部署：持久化 Node 容器

### 2.2 需求对技术栈的实际要求

| 需求来源 | 要求 | AGENTS.md 是否覆盖 |
|---|---|---|
| [需求文档 L85-L95](file:///d:/AI全栈/Trae创造力大赛/docs/课脉-Lite-需求文档.md#L85-L95) | PPTX/PDF 上传、30 页/50 MB 限制、文字型校验 | 部分：解析库已列，缺 ZIP/XML 库与 multipart 处理 |
| [需求文档 L108-L165](file:///d:/AI全栈/Trae创造力大赛/docs/课脉-Lite-需求文档.md#L108-L165) | 五屏、星图、问答、教练、报告 | 已覆盖页面框架与星图方案 |
| [技术方案 L89-L120](file:///d:/AI全栈/Trae创造力大赛/docs/课脉-Lite-技术方案.md#L89-L120) | 服务端 magic bytes、页数、文本量校验 | 未列校验/文件处理实现 |
| [技术方案 L145-L217](file:///d:/AI全栈/Trae创造力大赛/docs/课脉-Lite-技术方案.md#L145-L217) | 9 张表、JSON 字段、迁移 | 只写 Drizzle ORM，缺 SQLite 驱动与迁移工具 |
| [技术方案 L219-L250](file:///d:/AI全栈/Trae创造力大赛/docs/课脉-Lite-技术方案.md#L219-L250) | NDJSON 流式进度、120 秒请求 | 未列流式响应方案 |
| [技术方案 L318-L334](file:///d:/AI全栈/Trae创造力大赛/docs/课脉-Lite-技术方案.md#L318-L334) | Embedding + 关键词混合检索、No 向量库 | 只写 Embedding API，缺检索落地方式 |
| [技术方案 L432-L457](file:///d:/AI全栈/Trae创造力大赛/docs/课脉-Lite-技术方案.md#L432-L457) | 掌握分数、报告确定性生成 | 不需要额外库 |
| [技术方案 L473-L515](file:///d:/AI全栈/Trae创造力大赛/docs/课脉-Lite-技术方案.md#L473-L515) | API Key、匿名会话、限流、日志脱敏 | 缺限流与日志实现方式 |
| [技术方案 L517-L528](file:///d:/AI全栈/Trae创造力大赛/docs/课脉-Lite-技术方案.md#L517-L528) | 预解析示例 JSON 离线兜底 | 未写入技术栈 |
| [技术方案 L530-L544](file:///d:/AI全栈/Trae创造力大赛/docs/课脉-Lite-技术方案.md#L530-L544) | 移动浏览器、JS 预算、LCP、Node 容器 | 缺 Node 版本与单实例约束 |

## 3. 审查结论

### 3.1 已覆盖、无需调整

- Next.js 15 + React 19 + TypeScript、Tailwind 4、SQLite + Drizzle、`pdfjs-dist`、PPTX Open XML、CSS 3D + SVG、OpenAI-compatible LLM/Embedding、Vitest + Playwright、持久化 Node 容器。
- 文档明确禁用的技术（PostgreSQL、Redis、Celery、对象存储、独立 Worker、向量数据库、OCR、纯 Serverless）已列入 AGENTS.md。

### 3.2 欠缺项（本次补全）

| 缺口 | 建议补充 | 依据 |
|---|---|---|
| 运行时与版本 | Node.js 22 LTS；Route Handlers 使用 `runtime = "nodejs"`，不用 Edge | `better-sqlite3`、`fs`、`pdfjs-dist` 依赖 Node API |
| SQLite 落地 | `better-sqlite3` 驱动、`drizzle-kit` 迁移、WAL、`foreign_keys=ON` | 技术方案 6 节与 16.2 节 |
| PPTX 解包与 XML | `fflate` 解压、`fast-xml-parser` 读取 `<a:t>` | 技术方案 5.2 节 |
| PDF 运行方式 | `pdfjs-dist` Node legacy 构建，关闭浏览器 Worker | 技术方案 5.1 节 |
| 上传处理 | Web `Request.formData()` 处理 multipart，服务端校验大小/magic bytes | 技术方案 4.2 与 7 节 |
| 流式进度 | `ReadableStream` 输出 `application/x-ndjson` | 技术方案 7 节 |
| 模型输出校验 | `zod` 校验 API 入参、模型 JSON、引用结构 | 技术方案 8、11、16 节 |
| 混合检索 | Node 内关键词评分 + 余弦相似度，Top 5，不引入向量库 | 技术方案 10 节 |
| 限流 | 进程内限流，按匿名会话 6/10/3 次每分钟；单实例部署 | 技术方案 16 节 |
| 会话生成 | Node `crypto` 生成 ≥256 bit 会话 ID | 技术方案 3 节 |
| 7 天清理 | Next.js `instrumentation.ts` 启动时清理，不引入 cron/Worker | 技术方案 16.2 节 |
| 环境变量 | `LLM_BASE_URL`、`LLM_API_KEY`、`LLM_MODEL`、`EMBEDDING_MODEL`、`DATABASE_PATH` | 技术方案 16 节与安全要求 |
| 离线兜底 | `public/demo/dynamic-programming.json` | 技术方案 17 节 |
| 测试环境 | Vitest Node 环境；Playwright 390×844 移动视口 | 技术方案 19 节与 UI 文档 |
| 部署持久化 | Node 容器 + SQLite 持久化卷；单实例 | 技术方案 1.2、16.2、18 节 |

## 4. 具体修改

只修改 `d:\AI全栈\Trae创造力大赛\AGENTS.md`。

### 4.1 替换第 5.1 节技术栈表

将现有 10 行表格替换为：

| 层 | 选择 |
|---|---|
| 运行时 | Node.js 22 LTS；Route Handlers 固定 `runtime = "nodejs"`，不使用 Edge Runtime |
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

「明确不使用」行保留，并补充说明：「独立 Worker」指独立进程或服务，PDF/PPTX 解析在请求进程内完成。

### 4.2 新增 5.3 节「实现层落地约束」

在 5.2 目录结构之后新增：

```text
### 5.3 实现层落地约束

- 单实例假设：`better-sqlite3` 与进程内限流要求单实例部署；SQLite 文件必须挂载持久化卷，不能放在容器临时层。
- 运行时：所有上传、解析、数据库和模型调用路由固定在 Node.js runtime，不能部署到 Edge Runtime。
- 文件生命周期：上传文件只在内存或临时目录处理，解析完成后立即删除；单文件 50 MB、30 页、纯文本少于 200 字符即拒绝。
- 启动清理：通过 `instrumentation.ts` 在服务启动时清理超过 7 天的匿名会话，不引入 cron、独立 Worker 或外部调度。
- 环境变量：`LLM_BASE_URL`、`LLM_API_KEY`、`LLM_MODEL`、`EMBEDDING_MODEL`、`DATABASE_PATH`；仅在服务端读取，`.env.local` 不提交。
- 降级路径：Embedding 失败时降级关键词检索并标记「仅使用关键词检索」；模型失败重试一次，仍失败返回安全拒答。
- 离线兜底：`public/demo/dynamic-programming.json` 保存完整预解析示例，外部模型不可用时仍可演示。
- 日志：每个请求生成 `requestId`，只记录课程 ID、阶段、耗时、错误码和模型名称；不记录课件正文、笔记、学生答案或完整 Prompt。
- 性能预算：首屏 JS ≤350 KB gzip，LCP ≤2.5 秒；不引入阻塞首屏的远程字体、大图或视频。
```

### 4.3 同步修改第 9 节工程约定

在现有「服务端做最终校验」之后补一句：

- 使用 `zod` 对 API 入参和模型输出做运行时校验；校验失败按技术方案重试一次或返回安全拒答。

## 5. 假设与决策

| 项 | 决策 | 理由 |
|---|---|---|
| Node 版本 | Node.js 22 LTS | 当前 LTS，满足 Next.js 15 与原生模块要求 |
| SQLite 驱动 | `better-sqlite3` | 同步 API、单实例场景简单，Drizzle 官方支持 |
| 迁移工具 | `drizzle-kit` | 与 Drizzle ORM 配套，避免手写迁移 |
| ZIP 解压 | `fflate` | 体积小、纯 JS，适合 50 MB 内 PPTX |
| XML 解析 | `fast-xml-parser` | 稳定读取 `slideN.xml` 的 `<a:t>` 节点 |
| 校验库 | `zod` | 同时覆盖 API 入参与模型 JSON，运行时校验 |
| LLM 客户端 | `openai` SDK | 原生支持 OpenAI-compatible `baseURL`，减少手写请求代码 |
| 限流 | 进程内固定窗口 | 文档禁止 Redis，单实例足够 |
| 清理任务 | `instrumentation.ts` 启动清理 | 文档禁止独立 Worker/cron，启动清理最简单 |
| 不在本次范围 | 初始化脚手架、写业务代码、改动 `docs/` | 用户本次只要求审查并补全技术栈 |

## 6. 验证步骤

1. 确认只修改 `AGENTS.md`，`docs/` 与其他文件未变。
2. 检查 5.1 表格覆盖第 3.2 节全部欠缺项，且没有引入文档禁止的技术。
3. 检查 5.3 的每条约束都能在 `docs/课脉-Lite-技术方案.md` 找到对应依据。
4. 检查「明确不使用」仍保留，且「独立 Worker」的解释不与 PDF/PPTX 进程内解析冲突。
5. 检查第 9 节新增的 `zod` 约定与 5.1、5.3 表述一致。
6. 通读全文，确认没有把「规划」误写成「已实现」。
