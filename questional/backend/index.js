import Koa from 'koa';
const app = new Koa();
import homeRouter from './routes/home.js';
import cors from '@koa/cors'
import questionRouter from './routes/question.js';
app.use(cors())//允许跨域请求

// 解析 JSON 请求体（项目没装 bodyparser，这里做一个最小实现）
app.use(async (ctx, next) => {
  if (ctx.method === 'POST' && ctx.is('application/json')) {
    const raw = await new Promise((resolve, reject) => {
      let data = '';
      ctx.req.on('data', (chunk) => (data += chunk));
      ctx.req.on('end', () => resolve(data));
      ctx.req.on('error', reject);
    });
    try {
      ctx.request.body = raw ? JSON.parse(raw) : {};
    } catch {
      ctx.request.body = {};
    }
  }
  await next();
});

app.use(homeRouter.routes());
app.use(questionRouter.routes());


// app.use(async (ctx) => {
//   ctx.body = 'Hello Koa!';
// });
app.listen(3000, () => {
  console.log('Server is running on port 3000');
});
