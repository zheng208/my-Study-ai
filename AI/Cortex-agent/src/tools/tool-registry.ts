import {jsonSchema} from 'ai'

export interface ToolDefintion {
    name:string,
    description:string,
    parameters:Record<string,unknown>,//json schema
    isConcurrecySafe?:boolean,//是否并发安全
    isReadOnly?:boolean,//是否只读
    maxResultChars?:number,//最大返回字符数
    execute:(input:any)=>Promise<unknown>
}

const DEFAULT_MAX_RESULT_CHARS=3000//默认最大返回字符数

export function truncateResult(text:string,maxChars:number=DEFAULT_MAX_RESULT_CHARS){
    if(text.length<=maxChars){
        return text
    }
    const headSize=Math.floor(maxChars*0.6)
    const tailSize=Math.floor(maxChars*0.4)
    const head=text.substring(0,headSize)
    const tail=text.substring(-tailSize)
    const dropped=text.length-headSize-tailSize
    return `${head}\n\n...[省略了${dropped}个字符]...\n\n${tail}`
}

export class ToolRegistry {
    private tools = new Map<string,ToolDefintion>()//工具注册表

    register(...tools:ToolDefintion[]) {
        tools.forEach(tool=>{
            this.tools.set(tool.name,tool)
        })
    }
    get(name:string){
        return this.tools.get(name)
    }
    getAll(){
        return [...this.tools.values()]
    }

    toAISDKFormat(){
        const result:Record<string,any>={}//转换后的工具定义
        for(const [name,tool] of this.tools){
            const maxChars=tool.maxResultChars  
            const executeFn=tool.execute
            result[name]={
                description:tool.description,
                inputSchema:jsonSchema(tool.parameters as any),
                execute:async(input:any)=>{
                    const raw=await executeFn(input)
                    const text=typeof raw==='string'?raw:JSON.stringify(raw,null,2)
                    return truncateResult(text,maxChars)
                },
            }
        }
        return result
    }
}