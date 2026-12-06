// 结果页逻辑：后端直接根据当前答卷的 response_answers 统计得分
const API_BASE = 'http://localhost:3000';

function render({ score, correct, total }) {
  document.getElementById('resultScore').textContent = String(score);
  // 圆环用 stroke-dashoffset 控制进度（pathLength=100）
  document.getElementById('ringValue').style.strokeDashoffset = String(100 - score);
  document.getElementById('resultCorrect').textContent = `你答对了 ${correct} / ${total} 题`;

  const accuracy = total ? Math.round((correct / total) * 100) : 0;
  document.getElementById('resultAccuracy').textContent = `正确率 ${accuracy}%`;

  let feedback = '别灰心，这些常识关键时刻很有用，再来一次吧。';
  if (score >= 90) feedback = '太棒了，生活常识满分选手！';
  else if (score >= 70) feedback = '不错，再细心一点就满分了。';
  else if (score >= 50) feedback = '还有提升空间，多留意日常安全细节。';
  document.getElementById('resultFeedback').textContent = feedback;

  document.getElementById('resultTitle').focus();
}

async function init() {
  try {
    const res = await fetch(`${API_BASE}/result`);
    if (!res.ok) throw new Error('结果接口返回异常：' + res.status);
    render(await res.json());
  } catch (err) {
    console.error(err);
    render({ score: 0, correct: 0, total: 0 });
  }
}

document.getElementById('retestBtn').addEventListener('click', () => {
  window.location.href = '/frontend/question.html';
});
document.getElementById('homeBtn').addEventListener('click', () => {
  window.location.href = '/frontend/index.html';
});

init();
