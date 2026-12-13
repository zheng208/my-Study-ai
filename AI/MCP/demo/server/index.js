import express from 'express'
import cors from 'cors'
import {LLM} from '../lib/llm.js'

const app = express()
const llm = new LLM('qwen3.5:0.8b', 'http://localhost:11434', '')
//解决跨域问题
app.use(cors())
app.use(express.json())

app.post('/chat', async (req, res) => {
    const {msg} = req.body
    const message = [
        {role:'system', content:'你是一个AI助手，如果有需要你可以调用ListFiles工具来查找指定目录下的所有文件'},
        {role:'user', content:msg}
    ]
    //跟Ollama qwen模型交互
    const reply = await llm.chat(message)
    res.json({
        msg:reply
    })
    
})

app.listen(3000, () => {
    console.log('server is running on port 3000')
})
