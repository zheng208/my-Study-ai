// const{Buffer}=require('buffer')//引入Buffer类


// // const buf=Buffer.from('hello world')//创建一个Bufffer对象
// // console.log(buf)//<Buffer 68 65 6c 6c 6f 20 77 6f 72 6c 64>

// const buf=Buffer.from('hello world','utf-8')//创建一个Bufffer对象
// console.log(String(buf))//hello world

const{Blob}=require('node:buffer')
const blob=new Blob(['hello world'])
console.log(blob)
