import {createClient} from './client.js'

const client = await createClient()


console.log('server提供的tools:')
console.log(JSON.stringify(await client.listTools(),null,2))//发现工具

const result=await client.callTool({//客户端调用ListFiles工具
    name:'ListFiles',
    arguments:{
        path:'.'
    }
})
console.log('调用ListFiles工具的结果:')
console.log(JSON.stringify(result,null,2))