
import React from 'react'
import Home from './home.jsx'
import About from './About.jsx'
import {useState} from 'react'

function App2() {
    let [nav,setNav]=useState('home')
  return (
    <div>
        <div className="header" style={{display:'flex',gap:'20px'}}>
            <div onClick={()=>{setNav('home')}}
            style={{cursor:'pointer'}}>首页</div>
            <div onClick={()=>{setNav('about')}}
            style={{cursor:'pointer'}}>关于</div>
        </div>


        <div className="content">
            {
                nav==='home'?<Home/>:<About/>
            }
        </div>
    </div>
  )
}

export default App2