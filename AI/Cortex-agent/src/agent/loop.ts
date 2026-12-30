import { streamText, type ModelMessage } from 'ai'
import { detect, recordCall, recordResult, resetHistory } from './loop-detection.ts'
import { sleep, calculateDelay, isRetryable } from './retry.ts'
import { ToolRegistry } from '../tools/tool-registry.ts'

const MAX_STEPS = 50  // 最大循环次数
const MAX_RETRIES = 3  // 最大重试次数

export interface BudgetState {
    used:number
    limit:number
}

export async function agentLoop(
    model: any,
    registry: ToolRegistry,
    messages: ModelMessage[],
    system: string,
    budget: BudgetState
) {
    let step = 0  // 当前循环次数
    resetHistory()

    while (step < MAX_STEPS) {
        step++
        console.log(`\n ----step ${step} ----`);

        let hasToolCall = false
        let fullText = ''
        let shouldBreak = false
        let lastToolCall: { name: string, input: unknown } | null = null
        let stepResponse: Awaited<ReturnType<typeof streamText>['response']>
        let stepUsage:any

        // 步骤重试
        for (let attempt = 1; ; attempt++) {
            try {
                const result = streamText({
                    model: model as any,
                    system,
                    messages,
                    tools: registry.toAISDKFormat(),
                    maxRetries: 0
                })

                for await (const part of result.fullStream) {
                    switch (part.type) {
                        case 'text-delta':    // 模型没有要调用工具，直接输出文本
                            process.stdout.write(part.text)
                            fullText += part.text
                            break;
                        case 'tool-call':     // 模型调用了工具
                            console.log(`\n [调用：${part.toolName}(${JSON.stringify(part.input)})]`)
                            hasToolCall = true
                            lastToolCall = { name: part.toolName, input: part.input }

                            const detection = detect(part.toolName, part.input)
                            if (detection.stuck) {  // 死循环了
                                console.log(`  ${detection.message}`);
                                if (detection.level === 'critical') {
                                    shouldBreak = true
                                } else {
                                    messages.push({
                                        role: 'user',
                                        content: `[系统提醒] ${detection.message}。请换个思路解决问题，不要重复同样的操作。`
                                    })
                                }

                            }

                            recordCall(part.toolName, part.input)   // 记录调用

                            break;
                        case 'tool-result': // 工具返回了结果
                            console.log(`\n [结果：${JSON.stringify(part.output)}]`)
                            if (lastToolCall) {
                                recordResult(lastToolCall.name, lastToolCall.input, part.output)
                            }
                            break;
                    }
                }

                stepResponse = await result.response  // 等待模型返回完整结果
                stepUsage = await result.usage //模型返回内容自带的Token消耗信息
                break
            } catch (error) {
                if (attempt > MAX_RETRIES || !isRetryable(error)) throw error
                const delay = calculateDelay(attempt)
                console.log(`[重试] 第${attempt}次失败，延迟 ${delay}ms后重试执行`);
                await sleep(delay)
                hasToolCall = false
                fullText = ''
                shouldBreak = false
                lastToolCall = null
            }
        }


        if (shouldBreak) {
            console.log(`\n [死循环检测触发，Agent已停止]`);
            break
        }

        // 拿到这一步的完整结果，追加到消息历史
        const stepMessages = stepResponse.messages
        messages.push(...stepMessages)

        //Token预算追踪：budget由调用方持有，每一轮循环要持续累计
        const inp = typeof stepUsage?.inputTokens ==='number'?stepUsage.inputTokens : (stepUsage?.inputTokens?.total ?? 0)
        const out= typeof stepUsage?.outputTokens ==='number'?stepUsage.outputTokens : (stepUsage?.outputTokens?.total ?? 0)
        budget.used += inp + out
        const pct=Math.round((budget.used/budget.limit)*100)
        console.log(`\n [当前Token已经使用：${budget.used}/${budget.limit}，${pct}%]`);
        if(budget.used>=budget.limit){
            console.log(`\n [Token预算已用完，Agent已停止]`);
            break
        }

        // 退出条件：模型没有再需要调用的工具了
        if (!hasToolCall) {
            if (fullText) console.log();
            break
        }

        // 如果还有工具调用
        console.log(' → 模型还在工作，继续下一步... ');

    }

    if (step >= MAX_STEPS) {
        console.log('\n [达到最大步骤限制，强制停止]');
    }

}