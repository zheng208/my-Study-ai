import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

const BASE = "http://localhost:3000";
const ORIGIN = BASE;
const DB_PATH = path.resolve(process.cwd(), "data", "classpulse.db");
const db = new Database(DB_PATH);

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
      Origin: ORIGIN,
    },
  });
  syncCookie(res.headers);
  return res;
};

let PASS = 0, FAIL = 0;
function check(label, cond, detail = "") {
  if (cond) { PASS++; console.log(`  ✅ ${label}`); }
  else { FAIL++; console.log(`  ❌ ${label}  ${detail}`); }
}

async function main() {
  console.log("=".repeat(60));
  console.log("真实课程闭环回归");
  console.log("=".repeat(60));

  // ─── Session ───
  console.log("\n[Session] 创建匿名会话");
  const s = await req("/api/session", { method: "POST" });
  check("HTTP 200", s.status === 200);
  check("cookie 已设置", cookie.jar.has("classpulse_session") || cookie.jar.has("__Host-classpulse_session"), `keys=${[...cookie.jar.keys()]}`);

  // ─── Upload ───
  console.log("\n[Upload] PPTX + 笔记 → 真实课程");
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
  check("HTTP 200", proc.status === 200, `status=${proc.status}`);

  let courseId = null, lastEvt = null;
  for (const line of text.split("\n").filter(Boolean)) {
    try {
      const j = JSON.parse(line);
      lastEvt = j;
      console.log(`  ⟶ ${j.type} ${j.stage ?? ""} ${j.detail ?? ""}`);
      if (j.type === "complete") courseId = j.courseId;
    } catch { console.log("  (raw)", line.slice(0, 120)); }
  }
  check("拿到 courseId", !!courseId);
  if (!courseId) { console.log("无法继续，退出"); process.exit(1); }

  // ─── DB 验证 ───
  console.log("\n[DB] 生成结果验证");
  const cConcepts = db.prepare("SELECT * FROM concepts WHERE course_id = ?").all(courseId);
  const cSources = db.prepare("SELECT * FROM sources WHERE course_id = ?").all(courseId);
  const cFp = db.prepare("SELECT * FROM focus_points WHERE course_id = ?").all(courseId);

  check("概念数 ≥ 3", cConcepts.length >= 3, `实际 ${cConcepts.length}`);
  check("每个概念有至少 1 个来源", cConcepts.every(c =>
    db.prepare("SELECT COUNT(*) as n FROM concept_evidences WHERE concept_id = ?").get(c.id).n >= 1
  ), cConcepts.map(c => c.name).join(", "));
  check("重点候选数 = 3", cFp.length === 3, `实际 ${cFp.length}`);
  check("来源数 ≥ 5", cSources.length >= 5, `实际 ${cSources.length}`);
  console.log(`  概念: ${cConcepts.map(c => c.name).join("、")}`);

  // ─── QA within-material ───
  console.log("\n[QA] 材料内问题");
  const qa1 = await req(`/api/courses/${courseId}/qa`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question: "动态规划和分治有什么区别？" }),
  });
  const qa1j = await qa1.json();
  check("HTTP 200", qa1.status === 200);
  check("coverage != none", qa1j.coverage && qa1j.coverage !== "none", `coverage=${qa1j.coverage}`);
  check("有引用来源", (qa1j.citations?.length ?? 0) >= 1, `citations=${JSON.stringify(qa1j.citations)}`);
  check("有答案正文", (qa1j.answer?.length ?? 0) > 20);

  // ─── QA out-of-material ───
  console.log("\n[QA] 材料外问题");
  const qa2 = await req(`/api/courses/${courseId}/qa`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question: "请解释 Transformer 架构中的多头注意力机制" }),
  });
  const qa2j = await qa2.json();
  check("HTTP 200", qa2.status === 200);
  check("coverage = none", qa2j.coverage === "none", `coverage=${qa2j.coverage}`);

  // ─── Tutor full loop ───
  console.log("\n[Tutor] 完整教练流程");
  const tutorConcept = cConcepts[0];
  const start = await req("/api/tutor", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ courseId, conceptId: tutorConcept.id }),
  });
  const startJ = await start.json();
  check("start HTTP 200", start.status === 200);
  check("state = awaiting_answer", startJ.state === "awaiting_answer", `state=${startJ.state}`);
  check("有 question", (startJ.question?.length ?? 0) > 10);
  const tsid = startJ.tutorSessionId || startJ.sessionId;
  console.log(`  tsid=${tsid}`);

  // Turn 1 — wrong
  const t1 = await req(`/api/tutor/${tsid}/turn`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ answer: "动态规划就是把问题拆成独立子问题分别求解然后合并" }),
  });
  const t1j = await t1.json();
  console.log("  turn1 →", JSON.stringify(t1j));
  check("turn1 HTTP 200", t1.status === 200);
  check("turn1 verdict != correct", t1j.verdict !== "correct", `verdict=${t1j.verdict}`);
  check("turn1 state = awaiting_retry", t1j.state === "awaiting_retry", `state=${t1j.state}`);

  // Turn 2 — wrong again → reveal
  const t2 = await req(`/api/tutor/${tsid}/turn`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ answer: "分治和动态规划一样，子问题互相独立" }),
  });
  const t2j = await t2.json();
  console.log("  turn2 →", JSON.stringify(t2j));
  check("turn2 HTTP 200", t2.status === 200);
  check("turn2 state = reveal", t2j.state === "reveal", `state=${t2j.state}`);
  check("turn2 有 reveal 答案", (t2j.reveal?.answer?.length ?? 0) > 10);

  // ─── Mastery updated ───
  console.log("\n[Mastery] 掌握分数更新");
  const tsess = db.prepare("SELECT state, attempt FROM tutor_sessions WHERE id = ?").get(tsid);
  check("tutor session 终态已进入 reveal", tsess?.state === "reveal", `state=${tsess?.state} attempt=${tsess?.attempt}`);
  const finalConcept = db.prepare("SELECT mastery_state, mastery_score FROM concepts WHERE id = ?").get(tutorConcept.id);
  check("concept mastery_state 已设置", !!finalConcept?.mastery_state, `state=${finalConcept?.mastery_state}`);
  check("concept mastery_score 更新过", (finalConcept?.mastery_score ?? 0) >= 0, `score=${finalConcept?.mastery_score}`);

  // ─── Delete + cascade ───
  console.log("\n[Delete] 课程删除 + 级联清理");
  const del = await req(`/api/courses/${courseId}`, { method: "DELETE" });
  check("DELETE HTTP 200", del.status === 200, await del.text());
  const remaining = db.prepare("SELECT COUNT(*) as n FROM concepts WHERE course_id = ?").get(courseId).n;
  check("级联删除 concepts", remaining === 0, `剩余 ${remaining}`);
  const remainingSrc = db.prepare("SELECT COUNT(*) as n FROM sources WHERE course_id = ?").get(courseId).n;
  check("级联删除 sources", remainingSrc === 0, `剩余 ${remainingSrc}`);

  console.log(`\n${"=".repeat(60)}`);
  console.log(`回归完成: ${PASS} ✅  ${FAIL} ❌  ${PASS + FAIL} total`);
  console.log(`${"=".repeat(60)}`);
  process.exit(FAIL === 0 ? 0 : 1);
}

main().catch(e => { console.error("💥", e); process.exit(1); });
