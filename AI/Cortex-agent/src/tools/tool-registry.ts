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

const DEFAULT_MAX_RESULT_CHARS=3000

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
                    return text
                },
            }
        }
    }
}