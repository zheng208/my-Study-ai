// 在页面初次加载时，调用后端接口获取题目数量
fetch('http://localhost:3000/home')
  .then(response => response.json())
  .then(data => {
    // 更新页面上多处题目总数，每道题的分数，需要答题的数量
    const totalEl = document.querySelector('.total');
    if (totalEl) totalEl.textContent = data.total;
    document.querySelectorAll('.questionScore').forEach(span => span.textContent = 100 / data.question_list_count);
    document.querySelectorAll('.questionCount').forEach(span => span.textContent = data.question_list_count);
  });


  // 点击开始按钮，跳转到题目页面
document.getElementById('startBtn').addEventListener('click', () => {
  window.location.href = '/frontend/question.html';
});
