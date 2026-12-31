import {readFileSync, writeFileSync,readdirSync,statSync,unlinkSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {type ToolDefintion} from './tool-registry.ts'



export const readFileTool:ToolDefintion={
    name:'file_read',
    description:'读取指定路径的文件内容',
    parameters:{
        type:'object',
        properties:{
            path:{type:'string',description:'文件路径'},
        },
        required:['path'],
        additionalProperties:false,
    },
    isReadOnly:true,
    maxResultChars:50000, //生产环境50000+
    isConcurrecySafe:true,
    execute:async(path:any)=>{
        const content=readFileSync(resolve(path),'utf-8')
        return content
    },
}

export const writeFileTool:ToolDefintion={
    name:'write_file',
    description:'写入内容到指定文件中',
    parameters:{
        type:'object',
        properties:{
            path:{type:'string',description:'文件路径'},
            content:{type:'string',description:'要写入的内容'},
        },
        required:['path','content'],
        additionalProperties:false,
    },
    isReadOnly:false,
    isConcurrecySafe:false,
    execute:async({path,content}:{path:string,content:string})=>{
        writeFileSync(resolve(path),content,'utf-8')
        return `成功将${content.length}个字符写入文件${path}`
    },
}

export const listDirectoryTool:ToolDefintion={
    name:'list_directory',
    description:'列出指定目录下的所有文件和子目录',
    parameters:{
        type:'object',
        properties:{
            path:{type:'string',description:'目录路径,默认当前目录'},
        },
        required:[],
        additionalProperties:false,
    },
    isReadOnly:true,
    isConcurrecySafe:true,
    execute:async({path='.'}:{path?:string})=>{
        const resolved=resolve(path)
        return readdirSync(resolved,'utf-8').map(name=>{
            const stat=statSync(join(resolved,name))// 获取文件或目录的元数据
            return `${stat.isDirectory()?'[DIR]':'[FILE]'} ${name} `
        }).join('\n')// 将数组按什么拼接为字符串
    },
}

export const allTools :ToolDefintion[]=[
    readFileTool,
    writeFileTool,
    listDirectoryTool,
]