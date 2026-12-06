const Router = require('@koa/router')
const router = new Router()
const fs = require('fs')



router.get('/home', (ctx) => {
  const page = fs.readFileSync('./template/home.html', 'utf-8')
  ctx.body = page
})

module.exports = router