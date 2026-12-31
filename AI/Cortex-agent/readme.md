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
1. 定义了工具（description,inputSchema,execute）
2. streamText 加了tools参数
3. 用fullStream替换了textStream，处理工具调用和结果返回
4. 加了个while循环，每次循环处理一个消息


# 给Agent装保险丝
1. 死循环检测
    - 通用重复：单个工具调用，重复调用，参数相同，结果也相同
    - 乒乓循环：A-B A-B 重复调用这俩个工具，结果无进展
    * 工具指纹：工具名＋参数做一次确定向的JSON序列化，然后哈希加密
    * 同样的输入+同样的输出===无进展
    * 滑动窗口：维护一个窗口，窗口大小为x个消息，如果窗口内有重复的工具指纹，就认为是死循环

- 5次：提醒模型，8次：阻断工具调用，强制结束循环，10次：强制结束循环
2. Token预算
    - 模型的过度生成
    - 用户直接方便查看token消耗情况
    * 输入+输出=总token消耗



3. API容错
    - 做错误分类
    - 值得重试的错误就采用指数退避+随机抖动的方式重试
    - 在每一次循环中都要检查LLM返回的内容，如果存在错误信息，就重试
    
# Tool System
1. ToolRegistry 打造一个工具注册表
2. 打造真实工具
3. 工具的并发问题：同时执行写入和读取操作，会导致数据不一致
    - 解决：打造一个读写锁，允许并发的工具 获取一个“共享锁”，不允许并发的工具获取“独占锁”
