#!/usr/bin/env node
/**
 * 课脉 Lite — Docker 里完整功能验证
 * Run: node scripts/docker-smoke-test.mjs
 */

const BASE = "http://localhost:3000";
const cookieJar = new Map(); // name -> value (raw, __Host- prefix preserved)

const req = async (p, opts = {}) => {
  // Build raw Cookie header preserving __Host- prefix exactly
  const rawCookie = [...cookieJar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
  const headers = { ...(rawCookie ? { Cookie: rawCookie } : {}), ...(opts.headers || {}) };

  const res = await fetch(BASE + p, { ...opts, headers });

  // Parse Set-Cookie (handles multiple + __Host- prefix + values with commas)
  const setCookieHeader = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  if (setCookieHeader.length > 0) {
    for (const raw of setCookieHeader) {
      const eq = raw.indexOf("=");
      const name = raw.slice(0, eq).trim();
      const value = raw.slice(eq + 1).split(";")[0].trim();
      // Preserve full name including __Host- prefix
      cookieJar.set(name, value);
    }
  }
  return res;
};

const results = [];
function check(name, cond, detail = "") {
  results.push({ name, cond, detail });
  const icon = cond ? "PASS" : "FAIL";
  console.log(`  [${icon}] ${name}${detail ? "  (" + detail + ")" : ""}`);
}

// ─── S01 首页 ───
console.log("\n[S01] 首页");
{
  const r = await req("/");
  check("首页 200", r.status === 200);
  const html = await r.text();
  check("标题含课脉 Lite", html.includes("课脉 Lite"));
  check("有上传入口", html.includes("上传我的课件"));
}

// ─── Health API ───
console.log("\n[API] 健康检查");
{
  const r = await req("/api/health");
  check("Health 200", r.status === 200);
  const body = await r.json();
  check("status=ok", body.status === "ok");
  check("database=ok", body.database === "ok");
  check("llmConfigured=true", body.llmConfigured === true);
}

// ─── Session ───
console.log("\n[API] 匿名会话");
{
  const r = await req("/api/session", { method: "POST" });
  check("Session 200", r.status === 200);
  check("Cookie 已设置", cookieJar.size > 0);
  check("Cookie 含 __Host-classpulse_session", cookieJar.has("__Host-classpulse_session"));
  const body = await r.json();
  check("返回 ok:true", body.ok === true);
}

// ─── Demo + 详情 ───
console.log("\n[API] Demo 课程 + 详情");
{
  const demo = await req("/api/courses/demo", { method: "POST" });
  check("Demo create 200", demo.status === 200);
  const db = await demo.json();
  const cid = db.courseId;
  check("有 courseId", !!cid);

  const detail = await req(`/api/courses/${cid}`);
  check("课程详情 200", detail.status === 200);
  const body = await detail.json();
  check("有 concepts 数组", Array.isArray(body.concepts));
  check("concepts 有内容", body.concepts?.length > 0, `len=${body.concepts?.length}`);
  check("有 focusPoints", Array.isArray(body.focusPoints));
  check("有 sources", Array.isArray(body.sources));

  const firstConcept = body.concepts?.[0];
  check("concept 有 id", !!firstConcept?.id);
  check("concept 有 name", !!firstConcept?.name);

  // 把 cid 挂到 global 给后续用
  globalThis.testCid = cid;
  globalThis.testConceptId = firstConcept?.id;
  check("conceptId 可用", !!globalThis.testConceptId);
}

// ─── QA 材料内 ───
console.log("\n[API] QA 材料内提问");
{
  const cid = globalThis.testCid;
  const r = await req(`/api/courses/${cid}/qa`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question: "什么是动态规划？" }),
  });
  check("QA 200", r.status === 200);
  const body = await r.json();
  check("有 coverage", !!body.coverage);
  check("有 answer 或 coverage=none", body.answer || body.coverage === "none");
}

// ─── QA 材料外 ───
console.log("\n[API] QA 材料外提问");
{
  const cid = globalThis.testCid;
  const r = await req(`/api/courses/${cid}/qa`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question: "量子计算的基本原理是什么？" }),
  });
  check("QA 材料外 200", r.status === 200);
  const body = await r.json();
  check("coverage=none", body.coverage === "none");
}

// ─── Tutor 完整流程 ───
console.log("\n[API] 学习教练完整流程");
{
  const cid = globalThis.testCid;
  const conceptId = globalThis.testConceptId;

  // Start
  const start = await req("/api/tutor", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ courseId: cid, conceptId }),
  });
  check("Tutor start 200", start.status === 200);
  const sb = await start.json();
  check("有 sessionId", !!sb.sessionId);
  check("state=awaiting_answer", sb.state === "awaiting_answer");
  check("有 question", !!sb.question);

  // Answer 1 (wrong)
  const t1 = await req(`/api/tutor/${sb.sessionId}/turn`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ answer: "动态规划就是把问题拆成小问题" }),
  });
  check("Turn 1 200", t1.status === 200);
  const t1b = await t1.json();
  check("有 verdict", !!t1b.verdict);
  check("state 合理", ["awaiting_answer", "awaiting_retry", "reveal"].includes(t1b.state));

  // Answer 2 (trigger reveal if wrong twice)
  const t2 = await req(`/api/tutor/${sb.sessionId}/turn`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ answer: "不知道" }),
  });
  check("Turn 2 200", t2.status === 200);
  const t2b = await t2.json();
  check("state 是合法值", ["awaiting_answer", "awaiting_retry", "reveal", "done"].includes(t2b.state));

  // Keep sessionId for cleanup
  globalThis.tutorSessionId = sb.sessionId;
}

// ─── 页面路由 ───
console.log("\n[Web] 所有页面路由");
{
  const cid = globalThis.testCid;
  const pages = [
    ["/", "S01 首页"],
    ["/create", "S02 上传"],
    [`/course/${cid}`, "S03 知识地图"],
    [`/course/${cid}/tutor`, "S04 学习教练"],
    [`/course/${cid}/report`, "S05 复习报告"],
  ];
  for (const [p, label] of pages) {
    const r = await req(p);
    check(`${label} ${p}`, r.status === 200, `HTTP ${r.status}`);
  }
}

// ─── Summary ───
console.log("\n" + "=".repeat(50));
const pass = results.filter(r => r.cond).length;
const total = results.length;
const fail = total - pass;
console.log(`RESULTS: ${pass}/${total} PASS`);
if (fail > 0) {
  console.log("FAILURES:");
  for (const r of results.filter(r => !r.cond)) {
    console.log(`  - ${r.name}${r.detail ? " (" + r.detail + ")" : ""}`);
  }
  process.exit(1);
} else {
  console.log("ALL FEATURES WORKING!");
}
