// 死循环检测
import { createHash } from 'node:crypto'  // node中自带的crypto模块用于哈希计算

export interface ToolCallRecord {
  toolName: string
  argsHash: string
  resultHash?: string
  timestamp: number
}

export type DetectorKind = 'generic_repeat' | 'ping_pong' | 'global_critical_breaker'

export type DetectionResult = 
  | { stuck: false }
  | { stuck: true; level: 'warning' | 'critical'; detector: DetectorKind; count: number; message: string }

const HISTORY_SIZE = 30  // 滑动窗口大小
const WARNING_THRESHOLD = 10  // 警告阈值 10
const CRITICAL_THRESHOLD = 20  // 严重阈值 20
const BREAKER_THRESHOLD = 30  // 熔断阈值 30


function stableStringify(value: unknown): string {  // 参数序列化  {city: '北京', temp: 25}
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  const keys = Object.keys(value).sort()
  return `{${keys.map(k => `${JSON.stringify(k)}:${stableStringify((value as any)[k])}`).join(',')}}`
}

function hash(input: string) {
  // 创建一个sha256哈希对象，更新输入，计算哈希值，转换为十六进制字符串，返回前16位字符
  return createHash('sha256').update(input).digest('hex').slice(0, 16)
}

function hashToolCall(toolName: string, params: unknown) {  // 工具调用指纹
  return `${toolName}:${hash(stableStringify(params))}`   // 'get_weather: {city: '北京'}'
}

function hashResult(result: unknown) {
  return hash(stableStringify(result))
}

const history: ToolCallRecord[] = []  // 工具调用历史

export function recordCall(toolName: string, params: unknown) { // 往history数组中存入历史调用
  history.push({
    toolName,
    argsHash: hashToolCall(toolName, params),
    timestamp: Date.now(),
  })
  if (history.length > HISTORY_SIZE) history.shift()
}

export function recordResult(toolName: string, params: unknown, result: unknown) { // 将工具函数的结果处理成hash值
  const argsHash = hashToolCall(toolName, params)
  const resultH = hashResult(result)
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].toolName === toolName && history[i].argsHash === argsHash && !history[i].resultHash) {
      history[i].resultHash = resultH
      break
    }
  }
}

export function resetHistory() {
  history.length = 0
}

// 检测器
function getNoProgressStreak(toolName: string, argsHash: string): number {  // 获取无进展的次数
  let streak = 0
  let lastResultHash: string | undefined
  for (let i = history.length - 1; i >= 0; i--) {
    const r = history[i]
    if (r.toolName !== toolName || r.argsHash !== argsHash) continue
    if (!r.resultHash) continue
    if (!lastResultHash) { 
      lastResultHash = r.resultHash
      streak = 1
      continue
    }
    if (r.resultHash !== lastResultHash) break  // 结果有变化，无进展结束
    streak++
  }
  return streak
}

function getPingPongCount(currentHash: string): number {  // 获取乒乓循环的次数
  if (history.length < 3) return 0
  const last = history[history.length - 1]    // ['A', 'B', 'A', 'B']
  let otherHash: string | undefined
  for (let i = history.length - 2; i >= 0; i--) {  // 倒数第一个和倒数第二个不是相同的工具
    if (history[i].argsHash !== last.argsHash) {
      otherHash = history[i].argsHash
      break
    }
  }
  if (!otherHash) return 0

  let count = 0
  for (let i = history.length - 1; i >= 0; i--) {  
    const expected = count % 2 === 0 ? last.argsHash : otherHash
    if (history[i].argsHash !== expected) break
    count++
  }
  if (currentHash === otherHash && count >= 2) return count + 1
  return 0
}

// 主检测函数
export function detect(toolName: string, params: unknown): DetectionResult {
  // 得到工具指纹
  const argsHash = hashToolCall(toolName, params)
  // 相同指纹得到结果是否无进展
  const noProgress = getNoProgressStreak(toolName, argsHash)

  if (noProgress >= CRITICAL_THRESHOLD) { // 通用重复
    return { stuck: true, level: 'critical', detector: 'generic_repeat', count: noProgress, message: `[熔断] ${toolName} 已经重复 ${noProgress} 次且无进展，强制停止` }
  }

  const pingPong = getPingPongCount(argsHash)
  if (pingPong >= CRITICAL_THRESHOLD) {  // 乒乓循环
    return { stuck: true, level: 'critical', detector: 'ping_pong', count: pingPong, message: `[熔断] 检测到乒乓循环 ${pingPong} 次，强制停止` }
  }

  if (pingPong >= WARNING_THRESHOLD) {
    return { stuck: true, level: 'warning', detector: 'ping_pong', count: pingPong, message: `[警告] 检测到乒乓循环 ${pingPong} 次，建议换个思路` }
  }

  const recentCount = history.filter(h => h.toolName === toolName && h.argsHash === argsHash).length
  if (recentCount >= BREAKER_THRESHOLD) {
    return { stuck: true, level: 'critical', detector: 'global_critical_breaker', count: recentCount, message: `[熔断] ${toolName} 相同参数已经调用 ${recentCount} 次，强制停止` }
  }
  if (recentCount >= WARNING_THRESHOLD) {
    return { stuck: true, level: 'warning', detector: 'generic_repeat', count: recentCount, message: `[警告] ${toolName} 相同参数已经调用 ${recentCount} 次，你可能陷入了循环` }
  }

  return { stuck: false }
}