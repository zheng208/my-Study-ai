//问卷调查首页需要的接口
import Router from '@koa/router';
const router = new Router();
import pool from '../config/db.js';



router.get('/home',async (ctx)=>{
  //从questions表中找出有多少条数据
  const [rows] = await pool.query('SELECT COUNT(*) AS total FROM questions');
  ctx.body ={
    total: rows[0].total,
    question_list_count: 5
  }
})

export default router;