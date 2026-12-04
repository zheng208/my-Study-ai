const http=require('node:http')

//创建一个http服务
const server=http.createServer((req,res)=>{ //req请求对象 res响应对象
    res.end('hello world')
})
server.listen(3000,()=>{
    console.log('http服务器启动成功')
})