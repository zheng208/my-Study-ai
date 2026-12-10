import express from 'express'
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
    //将任务传给模型
    const response = await axios.post('http://localhost:11434/api/chat',{
        question
    })

    res.json({
        question,
        answer:'这是一个回答'
    })
})
