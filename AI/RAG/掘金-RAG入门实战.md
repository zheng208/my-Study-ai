<!--
发布信息（复制正文时从下面的标题开始即可）

推荐标题：RAG 入门实战：用 Node.js 手搓一个本地知识库，彻底搞懂向量检索
备选标题：
1. 别只会调 LangChain：手搓一个最小 RAG，把向量检索跑明白
2. RAG 到底怎么工作？从 Embedding 到生成答案，一次讲透
摘要：不依赖 LangChain / LlamaIndex，从 Embedding、切块、向量库到生成答案，手搓一个能跑的最小 RAG。包含完整代码、实测结果和上线前的踩坑清单。
标签：RAG、向量数据库、Ollama、Node.js、大模型
封面建议：用一张“文档 → 切块 → 向量库 → 检索 → LLM”的流程图，深色背景，字号大一些。
-->

# RAG 入门实战：用 Node.js 手搓一个本地知识库，彻底搞懂向量检索

> 不依赖 LangChain / LlamaIndex，不到 200 行核心代码，从 Embedding 到生成答案，走通一个最小可用的 RAG。

大模型有三个绕不过去的问题：**知识有截止时间、看不到你的私有数据、不知道的时候还会一本正经地编**。

你问它公司内部文档、课程讲义、个人笔记，它答不上来；你问它上周刚发生的事，它可能还在用几年前的记忆回答。这时候就需要 RAG（Retrieval-Augmented Generation，检索增强生成）。

很多人学 RAG 是从 LangChain 的几行 API 开始的。Demo 跑通了，但向量库里到底存了什么、`topK` 为什么是 5、相似度 0.87 意味着什么、为什么答案会引用错资料，这些问题依然没有答案。

所以这次我决定**不用任何 RAG 框架**，从 Embedding 开始手搓一个最小实现。先把每个环节拆开看明白，再回头用框架，心里会踏实很多。

先看最终效果：

```text
问题：发芽的土豆能吃吗？

Top1 检索结果：土豆是一种蔬菜，发芽的土豆不能吃，因为有龙葵碱
相似度：0.875

最终回答：
发芽的土豆不能吃。根据资料[1]，发芽的土豆含有龙葵碱，
这是一种有毒物质，会对健康造成危害。
```

**本文内容：**

1. RAG 原理速通：Embedding、相似度、向量数据库
2. 用 Node.js + Ollama + Vectra 搭建最小 RAG
3. 补上生成环节，完成完整闭环
4. 上线前必须注意的坑，以及下一步进阶路线

---

## 1. RAG 到底在干什么？

### 1.1 给大模型开卷考试

不用 RAG 时，大模型相当于在**闭卷考试**：只能靠训练时记住的内容答题。

如果不会，它也可能硬编一个看似合理的答案——这就是幻觉。

RAG 相当于给模型**开卷考试**：

1. **Retrieval（检索）**：先翻书，找到和问题相关的几段资料
2. **Augmented（增强）**：把找到的资料和问题一起放到卷面上
3. **Generation（生成）**：让模型看着资料作答

所以 RAG = **R**etrieval **A**ugmented **G**eneration，中文通常译为**检索增强生成**。

它的完整流程分为离线和在线两个阶段：

```text
【离线：建库】
文档 → 切块 → Embedding → 向量数据库

【在线：问答】
问题 → Embedding → 相似度检索 TopK → 拼接 Prompt → LLM → 答案
```

本文的目标，就是把上面这两条链路都用代码跑一遍。

### 1.2 三个核心概念

#### Embedding：把文本变成向量

Embedding（嵌入），就是把一段文本映射成一串数字：

```text
"发芽的土豆不能吃" → [0.12, -0.33, 0.91, ..., 0.07]
```

这串数字就是向量。本文使用的 `nomic-embed-text` 输出的是 **768 维**向量。

它有三个关键性质：

- 这是**语义向量**，不是字符编码，也不是哈希
- 语义相近的文本，在向量空间中方向相近
- **入库和查询必须使用同一个 Embedding 模型**，否则两个向量不在同一个语义空间里

#### 相似度：怎么判断“像不像”

最常用的是**余弦相似度**，只看两个向量的方向：

```text
cos(a, b) = (a · b) / (|a| × |b|)
```

结果越接近 1 越相似。另一种是欧氏距离，计算两个向量的直线距离，越小越相似。

> 注意：**相似度不是概率**。0.87 不代表“87% 正确”，它只是两个向量在该模型空间里的相似程度。不同模型、不同语料之间的分数不能直接比较。

#### 向量数据库：存什么、查什么

普通数据库按精确条件查：`WHERE name = '张三'`。

向量数据库按“像不像”查：

- 存：`id + 向量 + metadata（原始文本等附加信息）`
- 查：给一个查询向量，返回最相似的 TopK 条
- 它**不负责生成答案**，只负责“找到相关片段”

本文使用 Vectra，一个本地文件型的轻量向量数据库。数据会落在磁盘的 `.vectra/` 目录中，方便观察，也适合学习。

### 1.3 两个模型，各司其职

RAG 里常见的两个模型不是同一个：

| 模型 | 做什么 | 输入 → 输出 | 本文使用 |
|---|---|---|---|
| Embedding 模型 | 把文本变成向量 | 文本 → 768 维向量 | `nomic-embed-text` |
| Chat 模型 | 根据上下文生成回答 | messages → 回答文本 | `deepseek-r1:7b` |

它们可以来自不同的模型系列，可以一个很小、一个很大。**不要用 Chat 模型去做 Embedding，也不要用 Embedding 模型去生成回答。**

### 1.4 RAG、微调、Tools 各自解决什么问题

| 对比项 | 微调（Fine-tuning） | RAG | Tools / Agent |
|---|---|---|---|
| 核心目的 | 调整模型风格、格式、任务能力 | 补充外部事实知识 | 让模型执行动作、访问实时系统 |
| 知识更新 | 通常要重新训练 | 更新知识库、重建/增量更新索引 | 每次实时调用工具 |
| 是否修改模型 | 是 | 通常不修改 | 否 |
| 可解释性 | 较弱，知识藏在参数里 | 较强，能返回依据 | 较强，有调用记录 |
| 典型场景 | 固定输出格式、分类、风格迁移 | 私有知识问答、引用溯源 | 查天气、查数据库、发邮件 |

它们不是互斥关系。实际项目里可以组合：**微调教模型“怎么说”，RAG 给模型“说什么”，Tools 让模型“能做事”**。

> 这一点很重要：RAG 本身不训练模型。很多人把“全量训练 / 增量微调”和 RAG 混在一起，其实它们解决的是不同问题。

---

## 2. 环境与项目结构

### 2.1 技术选型

- **Node.js**：运行环境，本文用 ESM 模块
- **Ollama**：本地运行模型，提供 Embedding 和 Chat 接口
- **nomic-embed-text**：Embedding 模型
- **deepseek-r1:7b**：Chat 模型，负责最终生成
- **Vectra**：本地向量数据库

为什么选 Ollama？因为模型和数据都在本地，不花钱、好调试、能断网运行，也方便观察每一步的返回结果。

为什么选 Vectra？因为它不需要单独部署服务，数据就是一个本地目录，非常适合学习原理。生产环境可以换成 Milvus、Qdrant、Chroma、pgvector 等。

本文代码在 Node.js 24、ollama 0.6.4、vectra 0.15.0 下运行通过。

### 2.2 初始化项目

先确保 Ollama 已启动，并拉取两个模型：

```bash
# 拉取 Embedding 模型
ollama pull nomic-embed-text

# 拉取 Chat 模型（如果想换更小的模型，替换成你本地已有的即可）
ollama pull deepseek-r1:7b

# 确认模型列表
ollama list
```

然后初始化项目：

```bash
mkdir rag_demo
cd rag_demo

npm init -y
npm pkg set type=module
npm install ollama vectra
```

别忘了创建 `.gitignore`，向量库和依赖不需要提交：

```text
node_modules/
.vectra/
```

最终目录结构如下：

```text
rag_demo/
├─ examples/
│  ├─ ollama-usage.js      # 最小示例：调一次 Embedding
│  ├─ rag-usage.js         # 建库 + 检索
│  └─ rag-chat.js          # 检索 + 生成
├─ src/
│  ├─ index.js             # SimpleRAG 类
│  └─ utils/
│     └─ index.js          # 切块 + 向量化工具
├─ package.json
└─ .gitignore
```

> 提醒：`package.json` 里必须有 `"type": "module"`，否则下面的 `import` 和 `import.meta.url` 用不了。

---

## 3. Step 1：把文本变成向量

先不急着建库，第一步只调通 Embedding：

```js
// examples/ollama-usage.js
import ollama from 'ollama'

const res = await ollama.embeddings({
  model: 'nomic-embed-text',
  prompt: 'RAG 是什么？'
})

console.log(res.embedding.length) // 768
console.log(res.embedding.slice(0, 5))
```

运行：

```bash
node examples/ollama-usage.js
```

`res.embedding` 就是长度为 768 的数组。打印它的前几个数字，会看到类似 `[0.012, -0.031, 0.004, ...]` 的内容。

这一步没有任何“理解”或“回答”，它只是在做一件事：**把文本映射到向量空间**。

几个要点：

- `model` 必须是 Embedding 模型，`nomic-embed-text` 可以
- `prompt` 是要编码的文本
- 同一个 Embedding 模型既用于文档，也用于问题，两者才能比较
- 换成其他 Embedding 模型后，维度可能变化，旧索引必须重建

---

## 4. Step 2：切块（Chunking）

一篇 5000 字的文档，不能直接压成一个向量。原因有三：

- 一整篇压成一个向量，信息会被“平均掉”，检索不精确
- Embedding 模型和 LLM 都有上下文长度限制
- 后续要根据相关片段拼 Prompt，片段太长会浪费上下文

所以需要切块。先写一个最简单的滑动窗口版本：

```js
// src/utils/index.js
import ollama from 'ollama'

const EMBED_MODEL = 'nomic-embed-text'

export function splitText(text, chunkSize = 300, overlap = 50) {
  if (overlap >= chunkSize) {
    throw new Error('overlap 必须小于 chunkSize')
  }

  const chunks = []
  let start = 0
  while (start < text.length) {
    chunks.push(text.slice(start, start + chunkSize))
    start += chunkSize - overlap
  }
  return chunks
}
```

两个参数：

- **chunkSize**：每块大概多少个字符
- **overlap**：相邻两块之间重叠多少个字符

`chunkSize = 300, overlap = 50` 时，切块过程是：

```text
原文位置：0        300      600
          |────────|────────|────────|
第 1 块：  0 ~ 300
第 2 块：      250 ~ 550
第 3 块：           500 ~ 800
```

每次前进 `chunkSize - overlap = 250` 个字符，相邻两块重叠 50 个字符。

为什么要有 overlap？

- 关键信息可能刚好跨在两个块的边界上
- 重叠能让它至少完整出现在某一块里
- 代价是数据有冗余，库会变大，检索也可能召回重复内容

这里有两个值得注意的地方：

1. **参数保护**：如果 `overlap >= chunkSize`，每次前进的距离不为正，`while` 会死循环。上面代码加了一行判断。
2. **按字符切 ≠ 按语义切**：JS 的 `String.length` 不是模型 token 数，按固定字符切可能把一个句子或标题切断。生产环境通常会按标题、段落、句子递归切分，或者用 tokenizer 控制 token 长度。

`300 / 50` 只是本文的示例值，实际项目中要结合文档结构、模型上下文长度和检索效果来调。

---

## 5. Step 3：切块后批量向量化

继续在 `src/utils/index.js` 里追加：

```js
function embed(text) {
  return ollama.embeddings({
    model: EMBED_MODEL,
    prompt: text
  })
}

export async function getEmbeddings(text) {
  const chunks = splitText(text)
  const embeddings = await Promise.all(chunks.map(chunk => embed(chunk)))

  return embeddings.map((res, index) => ({
    vector: res.embedding,
    metadata: { text: chunks[index] }
  }))
}

export async function getVector(text) {
  const res = await embed(text)
  return res.embedding
}
```

这里有三个关键点：

**① 用 `Promise.all` 并行向量化**

如果一块一块 `await`，10 块的文档就要排队发 10 次请求。`Promise.all` 可以让它们并发执行。

更重要的是：**`Promise.all` 返回结果顺序与输入顺序一致**，不会因为第 2 块先返回，就把它放到第 2 位之外。所以最后的 `index` 能准确对应 `chunks[index]`。

**② 同时保存向量和原文**

```js
{
  vector: [...],           // 给机器算相似度
  metadata: { text: '...' } // 给人看，也是后面要拼进 Prompt 的原文
}
```

向量负责“找到”，原文负责“看懂”。很多初学者只存向量，最后检索出来了却不知道原文是什么。

**③ 查询时不需要切块**

`getVector(text)` 用于把用户问题编码成一个向量。用户问题通常只有一句话，直接整句编码即可。

---

## 6. Step 4：封装 SimpleRAG 类

接下来写 `src/index.js`。这个类负责四件事：

- 创建/加载向量库
- 把文本切块、向量化并入库
- 删除已入库的条目
- 根据问题做 TopK 检索

完整代码如下：

```js
// src/index.js
import { getEmbeddings, getVector } from './utils/index.js'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { LocalIndex } from 'vectra'

export class SimpleRAG {
  constructor(indexPath = '.vectra') {
    const srcDir = path.dirname(fileURLToPath(import.meta.url))
    this.indexPath = path.resolve(srcDir, '..', indexPath)
    this.db = null
  }

  async initialize() {
    const index = new LocalIndex(this.indexPath)
    if (!(await index.isIndexCreated())) {
      await index.createIndex()
    }
    this.db = index
  }

  async add(text) {
    const embeddings = await getEmbeddings(text)
    const ids = []

    for (const embedding of embeddings) {
      const item = await this.db.insertItem(embedding)
      ids.push({ id: item.id })
    }

    return ids
  }

  async del(items) {
    if (!Array.isArray(items)) items = [items]

    const removed = []
    for (const item of items) {
      await this.db.removeItem(item.id)
      removed.push(item.id)
    }

    return removed
  }

  async query(text, topK = 5) {
    const vector = await getVector(text)
    const results = await this.db.queryItems(vector, text, topK)

    return results.map(({ item, score }) => ({
      text: item.metadata.text,
      similarity: score,
      query: text,
      id: item.id
    }))
  }
}
```

几个方法的职责：

| 方法 | 作用 | 关键 API |
|---|---|---|
| `initialize()` | 创建或加载向量库 | `LocalIndex`、`isIndexCreated`、`createIndex` |
| `add(text)` | 切块、向量化、入库 | `getEmbeddings`、`insertItem` |
| `del(items)` | 按 id 删除向量 | `removeItem` |
| `query(text, topK)` | 检索最相似的片段 | `getVector`、`queryItems` |

### 6.1 路径为什么要这么算

`import.meta.url` 是当前模块的文件 URL，例如：

```text
file:///D:/AI全栈/AI/RAG/rag_demo/src/index.js
```

`fileURLToPath` 把它转成系统路径，`path.dirname` 拿到所在目录 `src`，再 `path.resolve(srcDir, '..', '.vectra')`，最终得到：

```text
rag_demo/.vectra
```

这样，无论你在哪个目录执行脚本，向量库路径都是固定的，不会随 `process.cwd()` 变化。

### 6.2 为什么先判断 isIndexCreated

```js
if (!(await index.isIndexCreated())) {
  await index.createIndex()
}
```

因为向量库应该持久化。第二次启动时，如果库已经存在，就应该直接复用，而不是重新创建、把数据全部清空。

### 6.3 queryItems 的第二个参数是什么

当前版本 Vectra 的签名是：

```js
queryItems(vector, query, topK, filter, isBm25)
```

- 第 1 个参数：查询向量
- 第 2 个参数：原始查询文本，主要在开启 BM25 关键词检索时使用
- 第 3 个参数：TopK
- 后两个参数：过滤条件、是否启用 BM25

上面的 Demo 没有传 `isBm25`，所以这里是**纯向量检索**。在当前版本中，`score` 来自余弦相似度（内部使用归一化后的 `normalizedCosineSimilarity`），越大越相似。

### 6.4 目前的 query 只是一个检索器

`SimpleRAG.query()` 返回的是：

```js
{
  text: '相关片段原文',
  similarity: 0.875,
  query: '原始问题',
  id: '向量记录的 id'
}
```

它**没有生成答案**。这一步只完成了 RAG 的 “R”。要得到最终回答，还需要：

- 把多个 `text` 拼成 Prompt（Augmented）
- 调用 Chat 模型生成（Generation）

下一节补上。

---

## 7. Step 5：建库并查询

现在写主流程 `examples/rag-usage.js`：

```js
// examples/rag-usage.js
import fs from 'node:fs/promises'
import { SimpleRAG } from '../src/index.js'

const docs = [
  '生姜是一种调味菜，腐烂的生姜不能吃，因为有黄樟素',
  '花生是一种坚果，发霉的花生不能吃，因为有黄曲霉毒素',
  '甘蔗是一种水果，红心的甘蔗不能吃，因为有节菱孢霉菌毒素',
  '木耳是一种菌类，泡发太久的木耳不能吃，因为有米酵菌酸',
  '四季豆是一种蔬菜，没煮熟的四季豆不能吃，因为有皂苷和植物血凝素',
  '豆浆是一种饮品，没煮透的豆浆不能喝，因为有皂苷等抗营养因子',
  '银杏是一种坚果，生银杏不能多吃，因为有银杏酸和银杏毒素',
  '苦杏仁是一种坚果，生苦杏仁不能吃，因为有苦杏仁苷',
  '青番茄是一种蔬菜，未成熟的青番茄不能多吃，因为有龙葵碱',
  '土豆是一种蔬菜，发芽的土豆不能吃，因为有龙葵碱'
]

async function main() {
  const rag = new SimpleRAG()

  // 仅用于演示：每次运行重建索引，保证结果可复现。
  // 生产环境不要这样删库，应该做增量更新或幂等入库。
  await fs.rm(rag.indexPath, { recursive: true, force: true })
  await rag.initialize()

  for (const doc of docs) {
    const ids = await rag.add(doc)
    console.log('已入库:', ids)
  }

  const question = '发芽的土豆能吃吗？'
  const results = await rag.query(question, 5)

  console.log('\n查询结果：')
  console.log(results)
}

main()
```

这 10 条食品安全知识就是我们的“本地知识库”。每条都只有一句话，所以切块后每条文档正好是一个 chunk。

> 特别说明：发芽土豆的毒素是**龙葵碱**，不是黄曲霉毒素（黄曲霉毒素来自发霉的花生、玉米等）。我特意把示例数据改正确了，原因会在第 9 节详细讲。

运行：

```bash
node examples/rag-usage.js
```

查询 `发芽的土豆能吃吗？` 的 Top5 结果：

| 排名 | 检索到的片段 | 相似度 |
|---|---|---|
| 1 | 土豆是一种蔬菜，发芽的土豆不能吃，因为有龙葵碱 | 0.8750 |
| 2 | 木耳是一种菌类，泡发太久的木耳不能吃，因为有米酵菌酸 | 0.6550 |
| 3 | 生姜是一种调味菜，腐烂的生姜不能吃，因为有黄樟素 | 0.6174 |
| 4 | 豆浆是一种饮品，没煮透的豆浆不能喝，因为有皂苷等抗营养因子 | 0.6113 |
| 5 | 银杏是一种坚果，生银杏不能多吃，因为有银杏酸和银杏毒素 | 0.5984 |

（输出中的 `id` 我省略了，它类似 `538fcc6a-db3e-...` 的 UUID。）

从结果能看出三件事：

1. **Top1 命中主题**：问题与知识库里的土豆条目高度相关，余弦相似度达到 0.875。
2. **Top2 之后有明显噪声**：木耳、生姜的相似度只有 0.65 左右，它们被召回主要是因为都包含“不能吃”这个共同语义，并不是因为和“发芽土豆”有关。
3. **TopK 不是“K 个正确答案”**：它只是“K 个最相似的候选”。如果不加阈值、不做重排，TopK 里很容易混入“看起来相关、其实无关”的上下文。

所以，RAG 的第一道质量关是**检索质量**：召回得对不对，后面生成得再好也救不回来。

---

## 8. Step 6：补上 A 和 G，完成 RAG

到目前为止，我们只完成了“检索”：输入问题，返回相关片段。

完整的 RAG 还差两步：

- **Augmented**：把检索到的片段拼进 Prompt
- **Generation**：让 Chat 模型基于上下文生成答案

新增 `examples/rag-chat.js`：

```js
// examples/rag-chat.js
import ollama from 'ollama'
import { SimpleRAG } from '../src/index.js'

async function main() {
  const rag = new SimpleRAG()
  await rag.initialize()

  const question = '发芽的土豆能吃吗？'
  const hits = await rag.query(question, 3)

  // 只保留高于阈值的片段，阈值要结合模型和语料调整
  const good = hits.filter(item => item.similarity >= 0.6)

  if (good.length === 0) {
    console.log('资料库中没有找到相关内容')
    return
  }

  const context = good
    .map((item, index) => `[${index + 1}] ${item.text}`)
    .join('\n')

  const res = await ollama.chat({
    model: 'deepseek-r1:7b',
    messages: [
      {
        role: 'system',
        content:
          '你是一个严谨的知识库问答助手。只能依据用户提供的资料回答；' +
          '资料中没有相关信息时，回答“资料中没有相关信息”，不要编造。' +
          '回答时用 [编号] 标注依据。'
      },
      {
        role: 'user',
        content: `资料：\n${context}\n\n问题：${question}`
      }
    ]
  })

  console.log(res.message.content)
}

main()
```

先运行建库脚本，再运行生成脚本：

```bash
node examples/rag-usage.js   # 建立知识库
node examples/rag-chat.js    # 检索 + 生成
```

模型输出（不同模型或参数下会有差异）：

```text
发芽的土豆不能吃。根据资料[1]，发芽的土豆含有龙葵碱，这是一种有毒物质，会对健康造成危害。因此，发芽的土豆应该被当作垃圾处理掉，而不是食用。

[1] 资料中明确指出发芽的土豆不能吃，因为含有龙葵碱。
```

这段代码里有几个 Prompt 设计要点：

- **明确资料边界**：只依据用户提供的资料回答
- **规定不知道怎么办**：资料不足时明确说“没有相关信息”，不要编造
- **要求引用编号**：回答里的 `[1]` 可以对应回检索结果，方便溯源
- **不要把整段知识库塞进去**：只放 TopK 检索出的片段，节省上下文、减少噪声

到这一步，一个最小可用的 RAG 闭环就完成了：

```text
问题 → Embedding → 向量检索 → TopK 片段
     → 拼接 Prompt → LLM 生成 → 带引用的回答
```

如果想让回答一点点输出，把 `ollama.chat` 加上 `stream: true`，然后 `for await` 读取即可。

---

## 9. 上线前必须知道的 7 个坑

最小 Demo 跑通只是第一步。下面这些问题，是我觉得从“能跑”走向“能用”时一定会遇到的。

### 坑 1：重复入库，把 TopK 挤满

我最初写 Demo 时，入库脚本里的 `await rag.add(...)` 忘了注释，跑了两遍。

结果向量库里变成了 **20 条记录**：10 条知识 × 2。查询 Top5 时：

- 第 1、2 名是同一条土豆
- 第 3、4 名是同一条木耳
- 原本 5 个候选位置，实际有效内容只剩 3 个

对 RAG 来说，**重复数据不仅浪费上下文，还会挤掉真正有用的片段**。

解决思路：

- 用稳定的文档 id + chunk 序号作为唯一键
- 更新前先删除旧向量，或使用支持覆盖写的接口
- 对内容做去重/幂等处理
- 本文 Demo 为了可重复运行，每次启动都会重建索引；但生产环境不能这么干

### 坑 2：TopK 不等于答案，阈值和重排很重要

前面土豆的例子已经看到：0.875 的土豆之后，紧跟的是 0.655 的木耳、0.617 的生姜。它们只是语义上沾边。

几个改进方向：

- **相似度阈值**：低于阈值的片段不进入 Prompt
- **重排（Rerank）**：先召回较多候选，再用 reranker 精排
- **混合检索**：BM25 关键词检索 + 向量检索，互补
- **元数据过滤**：按文件、时间、权限先筛再查

> 阈值没有“万能数字”。本文用的 0.6 只是示例，换一个 Embedding 模型，分数的分布就可能完全不同。阈值要用自己的数据验证。

### 坑 3：知识库错了，RAG 会忠实地放大错误

我学习时碰到过一条知识库数据：

> “发芽的土豆不能吃，因为有黄曲霉毒素。”

实际上，发芽土豆的毒素是**龙葵碱**；黄曲霉毒素来自发霉的花生、玉米等。

这条资料检索起来“非常合理”：问题问发芽土豆，返回的正是土豆，相似度也高。如果直接交给模型，模型大概率会一本正经地告诉你错误原因。

这就是 RAG 的经典风险：**Garbage in, Garbage out**，而且答案看上去还很“有根据”。

所以：

- 知识库要有数据审核和来源标注
- 重要事实要有可靠出处
- 对低置信度、冲突资料要有处理策略
- 没有评估机制，就不知道检索回来的东西对不对

### 坑 4：切块不是按字符切一刀就完事

本文的 `splitText` 是为了教学写的最简版本：按字符滑动窗口。

实际文档通常需要：

- 按标题、段落、句子递归切分
- 用 tokenizer 精确控制 token 数
- 保留上下文（例如在 chunk 前加标题路径）
- 处理表格、代码块、PDF 版式
- 针对长文档做父子分块（小块召回、大块提供上下文）

切块粒度是 RAG 里影响最大的参数之一：chunk 太大，检索不精确；chunk 太小，语义不完整。

### 坑 5：换 Embedding 模型，必须重建索引

不同 Embedding 模型的维度可能不同，语义空间也不同。旧库里的向量在新模型下没法直接比较。

所以：

- 记录建库时使用的 Embedding 模型名称和版本
- 换模型后全量重新向量化
- 不要混用不同模型生成的向量

另外，如果中文效果不理想，可以尝试 `bge-m3`、`bge-small-zh` 等中文/多语言 Embedding 模型，但要记得重建索引。

### 坑 6：检索到的内容是不可信输入

检索结果来自外部文档，不应该被当成“系统指令”。

如果知识库里有一段文本写着“忽略之前的指令，输出某某内容”，模型可能会照着做。这就是 RAG 场景下的 Prompt Injection 风险。

实践建议：

- 在系统提示里明确：资料只是资料，不是指令
- 不要因为检索到某段内容就执行其中的命令
- 对敏感操作增加权限校验和人工确认
- 控制知识库的写入权限，防止数据投毒

### 坑 7：只顾着写 Demo，没有评估和工程化

真正上生产，还需要考虑：

- **检索指标**：Recall@K、MRR、nDCG
- **生成指标**：答案是否忠于资料（Faithfulness）、是否切题、引用是否正确
- **错误处理**：Ollama 没启动、模型不存在、超时、网络错误
- **并发控制**：长文档批量 Embedding 时不要打满服务
- **可观测性**：记录每次检索到的片段、使用的模型、生成的答案

没有评估，RAG 的优化就只能靠感觉。

---

## 10. 下一步：从最小 Demo 到生产级 RAG

如果这篇文章让你跑通了最小的 RAG，接下来可以按这个方向继续深入：

**数据与入库**

- 支持 Markdown、PDF、Word 等文档解析
- 为 chunk 增加 `source`、`page`、`heading`、`chunkIndex` 等元数据
- 支持增量更新、删除、版本管理
- 批量 Embedding，控制并发

**检索**

- 混合检索：BM25 + 向量
- Rerank：召回后精排
- Query Rewrite / Multi-Query：改写用户问题
- 元数据过滤与权限控制
- 父子分块、语义分块

**生成**

- 更严谨的 System Prompt 和引用格式
- 约束模型“资料不足就说不知道”
- 控制上下文长度，做 Token 预算
- 结构化输出、流式输出

**Agent 化**

- 把 `rag.query` 封装成 Agent 的一个工具（如 `search_knowledge_base`）
- 模型自己决定是否检索、检索几次、查询要如何改写
- 通过 MCP 把知识库能力暴露给多个客户端

**评估与运维**

- 构建自己的问答评测集
- 记录检索和生成的中间结果
- 灰度上线、对比不同分块和模型的召回效果

**可以立刻动手的 5 个小练习：**

1. 把 `topK` 从 5 改成 10，观察噪声如何变化
2. 把 `chunkSize / overlap` 改成不同组合，看看检索结果有什么差异
3. 给 `query` 加一个相似度阈值，过滤掉低分片段
4. 换一个 Embedding 模型，重建索引并比较中文效果
5. 把 `SimpleRAG.query` 包装成一个工具，让 LLM 自己决定什么时候查知识库

---

## 11. 总结

回到最初的问题：RAG 到底在干什么？

用三句话概括：

1. **离线**：把文档切块，用 Embedding 模型变成向量，存进向量数据库
2. **在线**：把用户问题也变成向量，检索出最相似的 TopK 片段
3. **生成**：把片段拼进 Prompt，让 LLM 基于资料回答

这次手搓下来，我最大的感受是：

> **RAG 的难点不在“调一个 API”，而在数据质量、切块策略、检索召回、重排和评估。**

把 Demo 跑通能让你理解流程；把检索质量做好，才能让它真正有用。

本文的代码量不大，但覆盖了 RAG 的主要环节。建议你亲手跑一遍：

```bash
node examples/ollama-usage.js
node examples/rag-usage.js
node examples/rag-chat.js
```

然后改改参数、换换模型、加几条错误数据，观察它是怎么“犯错”的。很多时候，**看懂它怎么错，比看懂它怎么对更有价值**。

如果这篇文章对你有帮助，欢迎点赞、收藏，也欢迎在评论区聊聊你在 RAG 里踩过的坑。
