import fs from "node:fs";
import path from "node:path";

const BASE = "http://localhost:3000";
const cookie = { raw: "", jar: new Map() };
const syncCookie = (headers) => {
  const sc = headers.get("set-cookie");
  if (!sc) return;
  for (const part of sc.split(",")) {
    const kv = part.trim().split(";")[0];
    const eq = kv.indexOf("=");
    if (eq > 0) cookie.jar.set(kv.slice(0, eq), kv.slice(eq + 1));
  }
  cookie.raw = [...cookie.jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
};

const req = async (p, opts = {}) => {
  const res = await fetch(BASE + p, {
    ...opts,
    headers: {
      ...(cookie.raw ? { Cookie: cookie.raw } : {}),
      ...(opts.headers || {}),
      Origin: BASE,
    },
  });
  syncCookie(res.headers);
  return res;
};

async function main() {
  console.log("创建演示课程（保留不删除）\n");

  const s = await req("/api/session", { method: "POST" });
  console.log("Session:", s.status);

  const notes = `动态规划笔记

动态规划是一种通过把原问题分解为相对简单的子问题的方式求解复杂问题的方法。动态规划常常适用于有重叠子问题和最优子结构性质的问题。

基本步骤：
1. 定义子问题
2. 写出子问题的递推关系
3. 确定 DP 数组的计算顺序
4. 空间优化（可选）

关键特性：
- 重叠子问题：子问题会被重复计算，DP 通过记忆化或自底向上避免重复
- 最优子结构：原问题的最优解可以由子问题的最优解推导得出

经典应用：
- 斐波那契数列：f(n) = f(n-1) + f(n-2)
- 最长公共子序列（LCS）：两个序列的最长公共子序列长度
- 0/1 背包：每个物品只能选一次，总价值最大
- 最长递增子序列（LIS）：O(n log n) 的优化

和分治的区别：分治的子问题相互独立，动态规划的子问题有重叠。

边界条件很重要，比如 dp[0] = 0 或 dp[0] = 1 取决于题意。`;

  const pptxPath = path.resolve(process.cwd(), "public", "demo", "dynamic-programming-demo.pptx");
  const pptxBuf = fs.readFileSync(pptxPath);
  const fd = new FormData();
  fd.append("courseName", "算法设计与分析——动态规划");
  fd.append("school", "演示课程");
  fd.append("notes", notes);
  fd.append("rightsConfirmed", "true");
  fd.append("file", new File([pptxBuf], "dp.pptx", {
    type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  }));

  const proc = await req("/api/courses/process", { method: "POST", body: fd });
  const text = await proc.text();
  let courseId = null;
  for (const line of text.split("\n").filter(Boolean)) {
    try {
      const j = JSON.parse(line);
      console.log(`  ${j.type} ${j.stage ?? ""}`);
      if (j.type === "complete") courseId = j.courseId;
    } catch {}
  }

  if (!courseId) {
    console.log("失败");
    process.exit(1);
  }

  console.log(`\n✅ 课程创建成功！`);
  console.log(`课程 ID: ${courseId}`);
  console.log(`Cookie: ${cookie.raw.slice(0, 80)}...`);
  console.log(`\n手动浏览: http://localhost:3000/course/${courseId}`);
}

main().catch(e => { console.error(e); process.exit(1); });
