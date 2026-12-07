# 可信基线基础实施计划

## Context

答辩雷达已有 React UI 原型、Zod 契约、确定性评分与 36 项单测，但仍缺状态迁移、引用真实性校验和可复算的基线哈希。用户确认本轮只做“可信基线基础”，为后续本地持久化、BFF 和真实 UI 接入提供可独立验收的领域能力。本轮不接 UI、不调用模型、不实现 localStorage/IndexedDB 迁移。

## 实施步骤

### 1. 补齐会话契约

修改 `shared/contracts/domain.ts`：

- 新增 `SessionDraft`，保存项目、评分标准和练习设置；`SessionRecord.baseline` 改为可空，避免在 `draft/generating` 阶段伪造题集。
- 定义 `SessionEvent`、`TransitionResult` 和集中式状态错误码类型。
- 保持既有 `SessionBaseline`、评分函数和 API 契约不变；新契约仍需通过严格 TypeScript 与 Zod 校验。

### 2. 实现纯函数状态机

新增 `shared/session/state-machine.ts`：

- 实现 `createDraftSession` 与 `transition(session, event)`；输入会话不被修改，非法事件返回原会话和明确错误码。
- 覆盖文档状态表：`draft → generating → round1_practice/failed`、两轮完成与报告、失败后的生成/评估/报告重试、同基线第二轮、`comparison_ready → NEW_SESSION`。
- `COMPLETE_ROUND` 校验全部主问题均有正式回答或跳过记录；`RETRY_*` 必须根据 `pendingOperation` 回到正确轮次，成功后清除待处理操作。
- `GENERATED` 与 `START_ROUND_TWO` 重新计算并核对 SHA-256、评分版本和提示词版本；已有成功基线不得被静默覆盖。
- 第二轮复用原 `questionSetId`；二轮报告通过既有 `computeComparison` 判定为 `invalid` 时不得进入正式对比。
- `NEW_SESSION` 通过事件携带的新草稿会话返回新对象，不能清空或覆盖原会话。哈希校验使 `transition` 返回 `Promise<TransitionResult>`；所有时间、ID 和请求 ID 由事件传入，保证测试确定性。

### 3. 实现引用真实性校验

新增 `shared/text/normalize.ts`、`shared/text/quote.ts` 和 `server/validation/grounding.ts`：

- 引用比较前统一 Unicode、换行、连续空白和首尾空白。
- 材料引用必须能定位到 `ProjectSnapshot` 文本；模型改写或无法定位的引用返回校验失败。
- 评分项引用必须同时匹配存在的 `sourceId` 与评分项名称；问题的 `rubricItemIds` 不得引用不存在的评分项。
- 返回结构化问题路径和稳定错误码，不执行材料文本、不包含 HTML，也不记录用户原文。

### 4. 实现同构基线哈希

新增 `shared/baseline/hash.ts`：

- 使用稳定键排序序列化和 Web Crypto SHA-256，浏览器与 Node 运行时共用同一实现。
- 哈希载荷严格限定为项目快照、评分快照、设置、问题数组、`promptVersion`、`scoringVersion`。
- 排除题集 ID、提供方、模型别名和生成时间等非评分字段。
- 提供 `computeQuestionSetHash` 与 `verifyQuestionSetHash`，篡改问题顺序、证据权重、维度权重、难度或版本时必须失败。

### 5. 建立回归测试

新增 `tests/unit/state-machine.test.ts`、`grounding.test.ts`、`baseline-hash.test.ts`，并复用/扩展 `tests/unit/fixtures.ts`：

- 状态机：正常生成、全部完成/跳过、两轮报告、非法转换不变更输入、失败重试目标、基线覆盖拒绝、哈希/版本篡改拒绝、新会话不删除旧数据。
- 引用：材料与评分项正例、Unicode/空白归一化、伪造引用、错误评分项 ID、材料中的指令仅作为文本。
- 哈希：固定测试向量、键顺序稳定、非评分元数据不影响结果、所有关键字段变化均使校验失败。
- 调整 `vite.config.ts` 覆盖率范围，将新增状态机、哈希、文本和引用模块纳入现有 95% 总门槛，不降低阈值。

### 6. 同步仓库状态

更新 `AGENTS.md` 的目录状态、已实现/未实现边界、测试数量与最后更新记录。补充契约待确认项：`SessionDraft`、可空基线及异步状态迁移是对技术设计缺口的实现约定。不修改 PRD、技术设计或 UI 设计文档。

## 验证

依次运行：

- `npm run typecheck`
- `npm test`
- `npm run test:coverage`（总分支、语句、行、函数覆盖率均不低于 95%）
- `npm run build`
- `git diff --check`

本轮没有 UI、BFF、真实模型或 E2E 改动，因此不声称已完成真实生成闭环；API 集成、浏览器恢复和移动端回归留待后续阶段。
