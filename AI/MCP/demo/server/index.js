import express from 'express'
import cors from 'cors'
const app = express()
//解决跨域问题
app.use(cors())
app.use(express.json())

app.post('/chat', (req, res) => {
    const {msg} = req.body
    res.json({
        msg: '你好，我是AI'
    })
})

app.listen(3000, () => {
    console.log('server is running on port 3000')
})
