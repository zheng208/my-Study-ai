const Koa = require('koa')
const app = new Koa()
const userRouter = require('./routes/user')
const homeRouter = require('./routes/home')

app.use(userRouter.routes())
app.use(homeRouter.routes())    

// const Router = require('@koa/router')
// const router = new Router()
// router.get('/login', (ctx) => {
//   ctx.body = 'hello koa'
// })
// app.use(router.routes())

// function main(ctx) {//中间件
//   ctx.body = 'hello koa'
// }
// app.use(main)
app.listen(3000, () => {
  console.log('server is running at http://localhost:3000')
})
