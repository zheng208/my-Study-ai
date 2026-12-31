import { jsonSchema } from 'ai'

export interface ToolDefintion {
    name: string,
    description: string,
    parameters: Record<string, unknown>,//json schema
    isConcurrecySafe?: boolean,//是否并发安全
    isReadOnly?: boolean,//是否只读
    maxResultChars?: number,//最大返回字符数
    execute: (input: any) => Promise<unknown>
}

const DEFAULT_MAX_RESULT_CHARS = 3000//默认最大返回字符数

export function truncateResult(text: string, maxChars: number = DEFAULT_MAX_RESULT_CHARS) {
    if (text.length <= maxChars) {
        return text
    }
    const headSize = Math.floor(maxChars * 0.6)
    const tailSize = Math.floor(maxChars * 0.4)
    const head = text.substring(0, headSize)
    const tail = text.substring(-tailSize)
    const dropped = text.length - headSize - tailSize
    return `${head}\n\n...[省略了${dropped}个字符]...\n\n${tail}`
}

export class ToolRegistry {
    private tools = new Map<string, ToolDefintion>()//工具注册表

    // 定义三个状态构成一把读写锁
    private exclusiveLock = false//独占锁持有者
    private concurrentCount = 0//共享锁计数
    private waitQueue: Array<() => void> = []//等待队列，用于存储等待的工具

    register(...tools: ToolDefintion[]) {
        tools.forEach(tool => {
            this.tools.set(tool.name, tool)
        })
    }
    get(name: string) {
        return this.tools.get(name)
    }
    getAll() {
        return [...this.tools.values()]
    }

    // 获取独占锁
    private async acquireExclusive(): Promise<void> {
        while (this.exclusiveLock || this.concurrentCount > 0) {
            await new Promise<void>(r => this.waitQueue.push(r))
        }
        this.exclusiveLock = true
    }

    // 获取共享锁
    private async acquireConcurrent(): Promise<void> {
        while (this.exclusiveLock) {
            await new Promise<void>(r => this.waitQueue.push(r))
        }
        this.concurrentCount++
    }

    // 释放独占锁
    private releaseExclusive() {
        this.exclusiveLock = false
        this.drainQueue()//通知队列里的工具可以继续执行
    }

    // 通知队列里的工具可以继续执行
    private drainQueue() {
        const waiting = this.waitQueue.splice(0)
        for (const resolve of waiting) {
            resolve()
        }
    }
    // 释放共享锁
    private releaseConcurrent() {
        this.concurrentCount--
        if (this.concurrentCount === 0) {
            this.drainQueue()//通知队列里的工具可以继续执行
        }
    }

    toAISDKFormat() {
        const result: Record<string, any> = {}//转换后的工具定义
        for (const [name, tool] of this.tools) {
            const maxChars = tool.maxResultChars
            const executeFn = tool.execute
            const isSafe = tool.isConcurrecySafe === true
            const registry = this
            result[name] = {
                description: tool.description,
                inputSchema: jsonSchema(tool.parameters as any),
                execute: async (input: any) => {
                    if (isSafe) {
                        await registry.acquireConcurrent()
                        console.log(`获取共享锁${name}`)
                    } else {
                        await registry.acquireExclusive()
                        console.log(`获取独占锁${name}`)
                    }
                    try {
                        const raw = await executeFn(input)
                        const text = typeof raw === 'string' ? raw : JSON.stringify(raw, null, 2)
                        return truncateResult(text, maxChars)
                    } finally {
                        if (isSafe) {
                            registry.releaseConcurrent()
                        } else {
                            registry.releaseExclusive()
                        }
                        console.log(`释放锁${name}`)
                    }
                },
            }
        }
        return result
    }
}