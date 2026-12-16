# RAG(Retrieval-Augmented Generation)生成式检索增强
- 大模型维护了一个高维空间，在空间中存放的是向量

- 本地知识库：向量数据库，将自然语言文本转换为向量，存储在数据库中，然后用户的问题也要处理成向量，做向量相似度计算（余弦相似度，欧氏距离等），找到最相似的向量，作为答案

- 模型的上下文窗口限制: 模型只能处理最近的上下文，不能处理远距离的上下文
    messages:[{"role":"user","content":"问题1"}]
    messages:[{"role":"user","content":"问题1"},
    {"role":"assistant","content":"回答1"}]，
    messages:[{"role":"user","content":"问题1"},
    {"role":"assistant","content":"回答1"},
    {"role":"user","content":"问题2"}]，
    messages:[{"role":"user","content":"问题1"},
    {"role":"assistant","content":"回答1"},
    {"role":"user","content":"问题2"},
    {"role":"assistant","content":"回答2"}]，


## 训练
1. 全量训练
2. 增量训练(微调)

# ollama
1. 通过http请求调用ollama模型
2. 要将ollama的各种其他功能发挥出来，需要使用ollama 的sdk

# vectra
- 一个本地的轻量级的向量数据库