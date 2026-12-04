const http =require('node:http')
const fs=require('node:fs')

//创建一个http服务
const server=http.createServer((req,res)=>{ //req请求对象 res响应对象
    if(req.url==='/avatar'){
            // fs.readFile('./avatar.png',(err,data)=>{
    //     if(err){
    //         res.end('读取文件失败')
    //     }else{
    //         res.end(data)
    //     }
    // })
    fs.readFileSync('./avatar.png')

    res.end(data)
    }else if(req.url==='/info'){
        res.writeHead(200,{'Content-Type':'text/plain;charset=utf-8'})
        const data=fs.readFileSync('./info.txt','utf-8')
        res.end(data)
    }else{
        res.end(console.log(404))
    }

})
// 监听端口 3000
  
server.listen(3000,()=>{
    console.log('http服务器启动成功')
})