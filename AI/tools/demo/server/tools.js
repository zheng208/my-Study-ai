import { exec } from 'child_process'

export function DirFiles(res, messages) {
    return new Promise((resolve, reject) => {
        exec('dir', (error, stdout, stderr) => {
            if (error) {  // 执行失败
                res.json({
                    code: 0,
                    msg: error.message
                })
                return
            }
            if (stderr) { // 执行成功，但是有错误信息
                console.log(`命令出错：${stderr}`);
            }

            // 执行成功，没有错误信息
            messages.push({ role: 'tool', content: `当前目录下的文件列表：\n\`\`\n${stdout}\`\`\n` })
            resolve()
        })
    })
}