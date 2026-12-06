// 答题页逻辑：创建答卷 -> 逐题取题 -> 每题写入 response_answers -> 答完跳结果页
// 注意：前端不需要保存/传递 response_id，答卷由后端自己维护
const API_BASE = 'http://localhost:3000';
const QUESTION_COUNT = 5; // 每份问卷 5 题

const els = {
  progressLabel: document.getElementById('progressLabel'),
  progressPercent: document.getElementById('progressPercent'),
  progressBar: document.getElementById('progressBar'),
  progressFill: document.getElementById('progressFill'),
  questionText: document.getElementById('questionText'),
  options: document.getElementById('options'),
  nextBtn: document.getElementById('nextBtn'),
  nextLabel: document.getElementById('nextLabel'),
  submitError: document.getElementById('submitError')
};

let current = null; // 当前题目
let index = 0; // 当前第几题（从 0 开始）
let busy = false; // 防止重复点击

// 通知后端开始一份新答卷
async function createResponse() {
  const res = await fetch(`${API_BASE}/response`, { method: 'POST' });
  if (!res.ok) throw new Error('创建答卷失败：' + res.status);
}

// 取下一题（后端自己排除已经出过的题）
async function loadNextQuestion() {
  const res = await fetch(`${API_BASE}/question`);
  if (!res.ok) throw new Error('题目接口返回异常：' + res.status);
  const data = await res.json();
  if (data.done) return false; // 没有可出的题了
  current = data;
  return true;
}

function goResult() {
  window.location.href = '/frontend/result.html';
}

// 渲染当前题目
function render() {
  els.questionText.textContent = current.question;

  els.options.innerHTML = '';
  current.options.forEach((opt) => {
    const label = document.createElement('label');
    label.className = 'option';

    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'answer';
    input.value = String(opt.id);
    input.className = 'sr-only';

    const badge = document.createElement('span');
    badge.className = 'option__badge';
    badge.textContent = opt.label;

    const text = document.createElement('span');
    text.className = 'option__text';
    text.textContent = opt.content;

    const radio = document.createElement('span');
    radio.className = 'option__radio';

    label.append(input, badge, text, radio);
    els.options.appendChild(label);
  });

  els.nextBtn.disabled = true; // 选了才能点
  els.nextLabel.textContent = index === QUESTION_COUNT - 1 ? '提交' : '下一题';
  els.submitError.hidden = true;
  updateProgress();
}

// 更新进度条与文案
function updateProgress() {
  const currentNo = index + 1;
  const percent = Math.round((currentNo / QUESTION_COUNT) * 100);
  els.progressLabel.textContent = `第 ${currentNo} / ${QUESTION_COUNT} 题`;
  els.progressPercent.textContent = `${percent}%`;
  els.progressBar.setAttribute('aria-valuenow', String(currentNo));
  els.progressBar.setAttribute('aria-valuemax', String(QUESTION_COUNT));
  els.progressFill.style.transform = `scaleX(${percent / 100})`;
}

// 选中选项后启用按钮
els.options.addEventListener('change', (e) => {
  if (e.target.name !== 'answer' || busy) return;
  els.nextBtn.disabled = false;
});

// 下一题 / 提交：都先把这一题写进 response_answers
els.nextBtn.addEventListener('click', async () => {
  if (busy || !current) return;
  const selected = els.options.querySelector('input[name="answer"]:checked');
  if (!selected) return;

  busy = true;
  els.nextBtn.classList.add('is-loading');
  els.nextBtn.disabled = true;

  try {
    // 只提交选中的选项，题目信息由后端根据 option 反查
    const res = await fetch(`${API_BASE}/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ option_id: Number(selected.value) })
    });
    if (!res.ok) throw new Error('提交答案失败：' + res.status);

    index++;
    if (index >= QUESTION_COUNT) {
      goResult();
      return;
    }

    const hasNext = await loadNextQuestion();
    if (!hasNext) {
      goResult();
      return;
    }
    render();
  } catch (err) {
    console.error(err);
    els.submitError.hidden = false;
    els.nextBtn.classList.remove('is-loading');
    els.nextBtn.disabled = false;
  } finally {
    busy = false;
  }
});

// 初始化：创建答卷 -> 取第一题
(async () => {
  try {
    await createResponse();
    const hasQuestion = await loadNextQuestion();
    if (!hasQuestion) {
      goResult();
      return;
    }
    render();
  } catch (err) {
    console.error(err);
    els.questionText.textContent = '题目加载失败，请刷新重试';
  }
})();
