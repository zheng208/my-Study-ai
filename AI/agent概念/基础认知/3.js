while (true) {
    // 循环体
    //准备上下文 压缩，组装
    const res = await llm.chat(msg);
    //是否继续往下走(是否有工具调用，流式输出是否被中断，工具执行是否被中断，hook是阻止了后续执行，超出了最大的执行次数，上下文是否过长，压缩后是否超过最大长度)
    if(Response.tool_calls.length===0){
        break
    }
    for(const tool_call of Response.tool_calls){
        // 调用工具
        const result=await executeTool(tool_call);
        msg.push(result);
    }

}