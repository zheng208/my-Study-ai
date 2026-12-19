import express from 'express'
import * as dotenv from 'dotenv'

// 加载环境变量
dotenv.config({
  path: ['../.env'],
})

const apikey = process.env.VITE_DEEPSEEK_API_KEY
const app = express()
const port = 3000
const endpoint = 'https://api.deepseek.com/chat/completions'

app.get('/chat', async (req, res) => {
  // 跨域处理
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')

  // 设置响应头
  res.setHeader('Content-Type', 'text/event-stream')  // 给前端返回的数据格式为事件流
  res.setHeader('Connection', 'keep-alive')  // 保持连接
  res.setHeader('Cache-Control', 'no-cache')  // 不缓存数据
  res.flushHeaders() // 先发送响应头

  try {
    // 发送请求
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apikey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'deepseek-flash',
        messages: [
          {
            role: 'user',
            content: req.query.msg,
          }
        ],
        stream: true,
      }),
    })
    // 处理流式响应
    const reader = response.body.getReader()  // 获取读取器
    const decoder = new TextDecoder()  // 创建解码器对象
    let done = false
    let buffer = ''
    while (!done) {
      const { done: isDone, value } = await reader.read()  // 读取数据
      done = isDone
      const chunkValue = buffer + decoder.decode(value, { stream: true }) // 解码那滴水
      buffer = ''

      // 按照行分割数据，每行以“data: ”开头，并传递给前端
      const lines = chunkValue.split('\n').filter(line => line.trim() && line.startsWith('data: '))
      for (const line of lines) {
        const incoming = line.slice(6)
        if (incoming === '[DONE]') {
          done = true
          break
        }

        try {
          const data = JSON.parse(incoming)
          const delta = data.choices[0].delta.content
          if (delta) {
            res.write(`data: ${delta}\n\n`) // 传递给前端 往水管里写入数据
          }
        } catch (error) {
          buffer += `data: ${incoming}\n\n`
        }
        
      }
    }
    
    res.write('event: end\n')  // 给前端写入结束事件
    res.write('data: [DONE]\n\n') // 给前端写入结束数据
    res.end() // 关闭连接

    
  } catch (error) {
    console.error('Error:', error)
    res.write('data: [ERROR]\n\n')
    res.end() // 关闭连接
  }

})


app.listen(port, () => {
  console.log(`Server is running on port ${port}`)
})