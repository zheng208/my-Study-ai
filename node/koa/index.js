const Koa = require('koa')
const app = new Koa()

function main(ctx) {//中间件
  ctx.body = 'hello koa'
}

app.use(main)
app.listen(3000, () => {
  console.log('server is running at http://localhost:3000')
})
