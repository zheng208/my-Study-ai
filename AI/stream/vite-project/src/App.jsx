import { useRef, useState } from 'react'
import './app.css'

function App() {
  const inputRef = useRef(null)
  const [output, setOutput] = useState('')  // ['', ()=>{}]

  const send = async() => {
    if (!inputRef.current.value) return

    setOutput('思考中...')
    
    // 将用户的输入发送给LLM
    const endPoint = 'https://api.deepseek.com/chat/completions'
    const headers = {
      'Content-Type': 'application/json',
      'Authorization': `Bearer sk-xxx`,
    }
    const response = await fetch(endPoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: 'deepseek-flash',
        messages: [
          {role: 'user', content: inputRef.current.value}
        ],
        stream: true
      })
    })
    // const data = await response.json()
    // console.log(data.choices[0].message.content);
    // setOutput(data.choices[0].message.content)

    // 获取LLM的流式响应
    const reader = response.body.getReader()
    const decoder = new TextDecoder()  // 解码器
    let done = false
    let buffer = ''
    setOutput('')
    
    while(!done) {
      const { done: doneFlag, value } = await reader.read()
      done = doneFlag
      // stream: true 让解码器缓存被切断的多字节字符（如中文）
      const chunkValue = buffer + decoder.decode(value, { stream: true })  // 那一滴水

      const lines = chunkValue.split('\n')
      buffer = lines.pop()  // 最后一行可能不完整，留到下一轮拼接

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim()  // 去掉行尾 \r
        if (!line.startsWith('data: ')) continue
        const incoming = line.slice(6)
        if (incoming == '[DONE]') {
          done = true
          break
        }
        const data = JSON.parse(incoming)
        // console.log(data.choices[0].delta.content);
        const delta = data.choices[0].delta.content || ''
        if (delta) {
          setOutput((prev) => { // prev 是output上一次的值
            return prev + delta
          })
        }
      }
      
    }



  }

  return (
    <div>
      <div className="input">
        <input type="text" placeholder='请输入' ref={inputRef} />
        <button onClick={send}>发送</button>
      </div>

      <div className="output">{output}</div>

    </div>
  )
}

export default App