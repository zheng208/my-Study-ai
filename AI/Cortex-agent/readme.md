# 开发一个智能体
## 初始化
1. pnpm add ai @ai-sdk/openai dotenv
    - ai:是一个vercel的AI SDK，没有它就用fetch发送请求，有了它就不用自己处理SSE流式解析，错误重试，请求格式等基本工作
    - @ai-sdk/openai:是openAI兼容协议适配器
    - dotenv:是一个环境变量管理工具，用于在开发环境中管理环境变量

2. 配置tsconfig.json

## 进程持久化
    1. readline:读取用户输入
    2. 消息历史：把之前的对话传给模型
## 总结
    1. 模型调用：streamText+model
    2. 消息管理：messages
    3. 交互循环：ask递归 readline->streamText->push->readline的循环

# 从能聊天到能干活
    - 差一个循环：模型不只跑一次，而是跑一个循环 ---- 想，做，看结果
    - think ->act ->observer

## 工具组成
1. description
2. inputSchema
3. execute

## streamText+whenstop
导致了ai sdk 会自动创建一个循环，直到stopWhen条件不满足循环结束。但是这个循环是隐藏起来的，我们无法干预。

- 生产级别的Agent，都需要自己能控制循环，每次循环中间做一些其他的操作。比如：token追踪，超时处理，错误处理等。

## 自己手动开发AgentLoop