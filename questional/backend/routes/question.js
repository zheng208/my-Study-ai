// 答题页面需要的接口
// 1. 开始答题：创建一份答卷（responses），后端自己记住当前答卷
// 2. 取下一题：随机取一道没出过的题，把题 id 记进 responses.question_ids 防重复
// 3. 提交单题答案：判分并写入 response_answers
// 4. 查看结果：根据 response_answers 统计得分

import Router from '@koa/router';
const router = new Router();
import pool from '../config/db.js';

const QUESTION_LIMIT = 5; // 每份问卷抽 5 题

// 当前答题会话（本地单用户项目，后端自己记，不需要前端传 response_id）
let currentResponseId = null;

async function createResponse() {
  const [result] = await pool.query(
    'INSERT INTO responses (survey_id, question_ids, total_score) VALUES (?, ?, 0)',
    [1, JSON.stringify([])]
  );
  currentResponseId = result.insertId;
  return currentResponseId;
}

// 确保当前答卷存在（服务重启或数据被清后会重新创建）
async function ensureResponse() {
  if (currentResponseId !== null) {
    const [rows] = await pool.query('SELECT id FROM responses WHERE id = ?', [currentResponseId]);
    if (rows.length) return currentResponseId;
  }
  return createResponse();
}

// question_ids 可能是 JSON 字符串，也可能是已解析的数组
function parseIssued(raw) {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const value = JSON.parse(raw);
      return Array.isArray(value) ? value : [];
    } catch {
      return [];
    }
  }
  return [];
}

// 1. 创建一份答卷
router.post('/response', async (ctx) => {
  await createResponse();
  ctx.body = { ok: true };
});

// 2. 取下一题（排除 responses.question_ids 里已经出过的题）
router.get('/question', async (ctx) => {
  const responseId = await ensureResponse();

  const [responseRows] = await pool.query(
    'SELECT question_ids FROM responses WHERE id = ?',
    [responseId]
  );
  const issued = parseIssued(responseRows[0]?.question_ids);

  if (issued.length >= QUESTION_LIMIT) {
    ctx.body = { done: true, message: '题目已做完' };
    return;
  }

  // 从 questions 表随机取一道没出过的题
  const [questionRows] = issued.length
    ? await pool.query(
        'SELECT * FROM questions WHERE id NOT IN (?) ORDER BY RAND() LIMIT 1',
        [issued]
      )
    : await pool.query('SELECT * FROM questions ORDER BY RAND() LIMIT 1');

  if (!questionRows.length) {
    ctx.body = { done: true, message: '题目已做完' };
    return;
  }
  const q = questionRows[0];

  // 记录这道题已经出过，下次不会再抽到
  issued.push(q.id);
  await pool.query(
    'UPDATE responses SET question_ids = ? WHERE id = ?',
    [JSON.stringify(issued), responseId]
  );

  // 拿着题目 id 到 options 表取选项（不把 is_correct 下发给前端）
  const [options] = await pool.query(
    'SELECT id, label, content FROM options WHERE question_id = ? ORDER BY sort_order',
    [q.id]
  );

  ctx.body = {
    question_id: q.id,
    question: q.title,
    options
  };
});

// 3. 提交单题答案：判分并写入 response_answers
router.post('/answer', async (ctx) => {
  const optionId = Number(ctx.request.body?.option_id);
  if (!Number.isInteger(optionId) || optionId <= 0) {
    ctx.status = 400;
    ctx.body = { message: '参数不完整' };
    return;
  }

  const responseId = await ensureResponse();

  // 通过选项反查它属于哪道题、是否正确答案
  const [optionRows] = await pool.query(
    'SELECT question_id, is_correct FROM options WHERE id = ?',
    [optionId]
  );
  if (!optionRows.length) {
    ctx.status = 400;
    ctx.body = { message: '选项不存在' };
    return;
  }
  const questionId = optionRows[0].question_id;
  const isCorrect = optionRows[0].is_correct === 1;

  // 同一道题只保留一条记录
  const [existRows] = await pool.query(
    'SELECT id FROM response_answers WHERE response_id = ? AND question_id = ?',
    [responseId, questionId]
  );
  if (existRows.length) {
    await pool.query(
      'UPDATE response_answers SET option_id = ?, is_correct = ? WHERE id = ?',
      [optionId, isCorrect ? 1 : 0, existRows[0].id]
    );
  } else {
    await pool.query(
      'INSERT INTO response_answers (response_id, question_id, option_id, is_correct) VALUES (?, ?, ?, ?)',
      [responseId, questionId, optionId, isCorrect ? 1 : 0]
    );
  }

  // 答满题目后，把总分写回 responses
  const [countRows] = await pool.query(
    'SELECT COUNT(*) AS answered FROM response_answers WHERE response_id = ?',
    [responseId]
  );
  if (countRows[0].answered >= QUESTION_LIMIT) {
    const result = await computeResult(responseId);
    await pool.query(
      'UPDATE responses SET total_score = ?, submitted_at = NOW() WHERE id = ?',
      [result.score, responseId]
    );
  }

  ctx.body = { ok: true };
});

// 根据 response_answers 统计算分
async function computeResult(responseId) {
  const [rows] = await pool.query(
    `SELECT COUNT(*) AS total, COALESCE(SUM(is_correct), 0) AS correct
     FROM response_answers WHERE response_id = ?`,
    [responseId]
  );
  const total = Number(rows[0].total);
  const correct = Number(rows[0].correct);
  const score = total ? Math.round((correct / total) * 100) : 0;
  return { score, correct, total };
}

// 4. 查询结果
router.get('/result', async (ctx) => {
  const responseId = await ensureResponse();
  ctx.body = await computeResult(responseId);
});

export default router;
