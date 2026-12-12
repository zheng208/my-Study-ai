import {useState} from 'react'
import './app.css'

function App() {
    let question = '帮我列出当前目录下的所有文件和文件夹'
    const [think,setThink] = useState('思考中')
    const [result,setResult] = useState('')

       const update = async () => { //提交
        const res = await fetch('http://localhost:3000/chat',{
            method:'POST',
            headers:{
                'Content-Type':'application/json'
            },
            body: JSON.stringify({
                question
            })
        })
        const data = await res.json()
        console.log(data)
        setThink(data.reply)

        setResult(data.msg)
    }

  return (
    <div className="app">
        <div>
            <input type ="test" defaultValue={question} onChange={(e) => {
                question = e.target.value
            }}/>
            <button onClick={update}>提交</button>
        </div>
        <div className="output">
            <div className="think">{think}</div>
            <div className="result">{result}</div>
        </div>
    </div>
  )
}

export default App