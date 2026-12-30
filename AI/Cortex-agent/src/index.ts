import 'dotenv/config'
import { type ModelMessage } from 'ai'
import { createOpenAI } from '@ai-sdk/openai'
import { createMockModel } from './mock-model.ts'
import { createInterface } from 'node:readline'
import { weatherTool } from './tools/utility-tools.ts'
import { agentLoop, type BudgetState } from './agent/loop.ts'
import {ToolRegistry} from './tools/tool-registry.ts'
import { allTools } from './tools/file-tools.ts'

const qwen = createOpenAI({
  baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  apiKey: process.env.DASHSCOPE_API_KEY,
})

const model = process.env.DASHSCOPE_API_KEY ? qwen.chat('kimi-k3.1-pro') : createMockModel()

const rl = createInterface({
  input: process.stdin,  // 从标准输入读取
  output: process.stdout, // 输出到标准输出
})

const messages: ModelMessage[] = []

const SYSTEM = `你是一个Super Agent，一个专注于软件开发的AI助手。
需要查询信息的时候，主动使用工具，不要编造数据。
回答要简洁直接。`

const budget:BudgetState={used:0,limit:10000}

const registry = new ToolRegistry()
registry.register(...allTools)
console.log(`已注册 ${registry.getAll().length} 个工具`);
for (const tool of registry.getAll()) {
  const flags = [
    tool.isConcurrecySafe ? '并行' : '串行',
    tool.isReadOnly ? '只读' : '可写',
  ].join(', ')
  console.log(` - ${tool.name} (${flags})`);
}

function ask() {
  rl.question('\nYou:', async (input) => {
    const trimmed = input.trim()
    if (!trimmed || trimmed === 'exit') {
      rl.close()
      return
    }

    messages.push({ role: 'user', content: trimmed })

    await agentLoop(model, registry, messages, SYSTEM,budget)  // 自己定义的agent循环

    ask()
  })
}
ask()
