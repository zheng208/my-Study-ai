import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'

export async function createClient() {
    const client = new Client({
        name:'ABC',
        version:'1.0.0'
    }, {
        capabilities: {}
    })
    const transport = new StdioClientTransport({//只要MCP客户端启动，就会自动执行node server.js这个指令
        command:'node',
        args:['../mcp/server.js']
    })
    await client.connect(transport)
    console.log('MCP客户端启动成功')
    return client
}