import express from 'express'
import { DirFiles } from './tools'



const app = express()
// 跨域问题
import cors from 'cors'
import axios from 'axios'

app.use(cors())

// 解析post请求体为JSON格式
app.use(express.json())//解析post请求体为JSON格式

app.post('/chat',async (req,res) => {

    //获取前端传过来的参数
    const {question} = req.body
    
    const messages = [
        {role:'system',content:'你是一个AI助手,如果有需要,你可以调用DirFiles工具来查找当前目录下的文件和文件夹'},
        {role:'user',content:question}
    ]
    //将任务传给模型
    const response = await axios.post('http://localhost:11434/api/chat',{
        headers:{
            'Content-Type':'application/json'
        },
        model:'qwen3.5:0.8b',//我自己还没下 ollama run qwen3.5:0.8b
        messages,
        stream:false,
        tools:[{
                type:'function',
                function:'DirFiles',
                description:'列出当前目录下的文件和文件夹',
                parameters:{} //描述这个工具函数中的参数长什么样，干什么用的
            }]

    })
    // console.log(response.data.messages.tool_calls[0].function.name)
    const reply = response.data.messages.thinking
    if(response.data.messages.tool_calls &&
        response.data.messages.tool_calls.length > 0
    ){
        const toolCall=  response.data.messages.tool_calls[0].function.name
        if(toolCall === 'DirFiles'){
            await DirFiles(res, messages)
            const result=await axios.post('http://localhost:11434/api/chat',{
            headers:{
                'Content-Type':'application/json'
            },
            model:'qwen3.5:0.8b',//我自己还没下 ollama run qwen3.5:0.8b
            messages,
            stream:false,
        })
        console.log(result.data.messages.content)
        res.json({
            reply:reply,
            msg:result.data.message.content
        })
        }   
        return
    }
    res.json({
        reply:reply,
        msg:response.data.message.content
    })
})

app.listen(3000,()=>{
    console.log('server is running at http://localhost:3000')
})
