import {useState} from 'react'

function App() {

    const [input, setInput] = useState('你好，帮我列出目录下的所有文件')
    const [result, setResult] = useState('')

    const send = async () => {
        setResult('思考中ing...')
        const response = await fetch('http://localhost:3000/chat', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                msg: input
            })
        })
        const data = await response.json()
        setResult(data.msg)
        console.log(data)
    }
  return (
    <div className="app">
        <div>
            <input type="text"  defaultValue={input} onChange={(e) => setInput(e.target.value)} />
            <button onClick={send}>发送</button>
        </div>
        <div className="output">
            {result}
        </div>
    </div>
  )
}

export default App