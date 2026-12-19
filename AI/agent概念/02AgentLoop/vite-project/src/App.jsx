import { useRef, useState } from 'react'

export default function App() {
  const inputRef = useRef(null)
  const [output, setOutput] = useState('思考中...')
  

  const sendMessage = async () => {
    const msg = inputRef.current.value
    if (!msg) {
      return
    }

    const endpoint = 'http://localhost:3000/chat'
    // const response = await fetch(endpoint, {
    //   method: 'GET',
    //   params: {
    //     msg
    //   }
    // })
    // const data = await response.json()
    // console.log(data)
    const eventSource = new EventSource(`${endpoint}?msg=${msg}`)//创建事件源
    eventSource.addEventListener('message', (event) => {
      console.log(event.data)
      setOutput(prev => prev + event.data)//更新output状态
    })//监听message事件
    eventSource.addEventListener('end', (event) => {
      eventSource.close()//关闭事件Source()
    })//监听end事件

    

  }

  return (
    <div>
      <div>
        <input type="text" placeholder="请输入" ref={inputRef} />
        <button onClick={sendMessage}>发送</button>
      </div>

      <div className="output">{output}</div>
    </div>
  )
}