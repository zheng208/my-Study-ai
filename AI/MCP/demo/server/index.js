import express from 'express'
import cors from 'cors'
import { LLM } from '../lib/llm.js'

const app = express()
const llm = new LLM('qwen3.5:0.8b', 'http://localhost:11434', 'sk-xxxx')


app.use(cors())
app.use(express.json())

app.post('/chat', async (req, res) => {
  const { msg } = req.body

  const messages = [
    { role: 'system', content: '你是一个AI助手，如果有需要你可以调用ListFiles工具来查找指定目录下的文件和文件夹' },
    { role: 'user', content: msg },
  ]

  // 跟Ollama qwen 模型交互
  // axios.post('http://localhost:11434/api/chat', {
  //   headers: {
  //     'Content-Type': 'application/json',
  //   },
  //   model: 'qwen3.5-0.8b',
  //   messages,
  //   stream: false,
  //   tools: [
  //     {
  //       type: 'function',
  //       name: 'ListFiles',
  //       description: '用于查找指定目录下的文件和文件夹',
  //       parameters: {
  //         type: 'object',
  //         properties: {
  //           directory: {
  //             type: 'string',
  //             description: '要查找的目录路径',
  //           },
  //         },
  //       },
  //     }
  //   ]
  // })
  // .then(res => {
  //   res.json({
  //     msg: res.data.choices[0].message.content,
  //   })
  // })

  const reply = await llm.chat(messages)

  res.json({
    msg: reply,
  })

})



app.listen(3000, () => {
  console.log('Server is running on port 3000')
})