import {useState,useRef} from 'react'
import './app.css'

function App() {
    let [age, setAge] = useState(18)//[状态变量, 状态更新函数]
    const list=['html','css','js']
    const usernameRef=useRef(null)
    const passwordRef=useRef(null)
    const login=()=>{
      let username=usernameRef.current.value
      let password=passwordRef.current.value
      if(username===''||password===''){
        alert('请输入用户名和密码')
        return
      }
      console.log(username,password)
    }
  return (
    <div>
      <h1>hello world</h1>
      <div>age: {age}</div>
      <button className='btn' onClick={() => setAge(age + 1)}>add</button>
      {
        list.map((item)=>{
          return <div key={item}>{item}</div>
        })
      }
      <div className='login'>
        <input type='text' placeholder='请输入用户名' ref={usernameRef}/>
        <input type='password' placeholder='请输入密码' ref={passwordRef}/>
        <button onClick={login}>登录</button>
      </div>
    </div>
    
  )
}

export default App
