#!/usr/bin/env node
/**
 * 课脉 Lite — 一键部署脚本
 * 用法: node scripts/deploy.mjs [mode]
 *
 * mode:
 *   local     本地 Windows 开发机（默认）→ 启动生产服务
 *   linux     Linux 服务器 → PM2 守护进程 + Nginx 反代提示
 *   docker    已有 Docker 环境 → docker compose up -d --build
 *
 * 前置条件:
 *   local:  Node 22+, npm run build 已执行（会自动重建）
 *   linux:  Node 22+, pm2 -g, curl
 *   docker: docker + docker compose
 */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const MODE = process.argv[2] || "local";
const ROOT = path.resolve(import.meta.dirname, "..");

function run(cmd, args, opts = {}) {
  console.log(`\n$ ${cmd} ${args.join(" ")}`);
  const r = spawnSync(cmd, args, {
    cwd: ROOT,
    stdio: "inherit",
    shell: os.platform() === "win32",
    timeout: opts.timeout ?? 120000,
  });
  if (r.status !== 0) {
    console.error(`\n✗ 命令失败 (exit ${r.status}): ${cmd} ${args.join(" ")}`);
    process.exit(r.status ?? 1);
  }
  return r;
}

function step(title) {
  console.log(`\n${"=".repeat(50)}\n▶ ${title}\n${"=".repeat(50)}`);
}

function checkEnv() {
  const envPath = path.join(ROOT, ".env.local");
  if (!fs.existsSync(envPath)) {
    console.error("✗ .env.local 不存在！请复制 .env.example 并填入 LLM_API_KEY 等配置");
    console.error("  cp .env.example .env.local && vim .env.local");
    process.exit(1);
  }
  const content = fs.readFileSync(envPath, "utf-8");
  const missing = [];
  if (!content.includes("LLM_API_KEY=") || content.includes("LLM_API_KEY=\n")) missing.push("LLM_API_KEY");
  return missing;
}

function checkNode() {
  const [major] = process.versions.node.split(".").map(Number);
  if (major < 22) {
    console.error(`✗ Node.js >= 22 required, got ${process.version}`);
    process.exit(1);
  }
  console.log(`✓ Node.js ${process.version}`);
}

// ─── Local (Windows / macOS) ───────────────────────────────────
function deployLocal() {
  step("检查前置条件");
  checkNode();
  const missing = checkEnv();
  if (missing.length) console.warn(`⚠ .env.local 可能缺少: ${missing.join(", ")}`);

  step("停止占用端口的旧进程");
  if (os.platform() === "win32") {
    const res = spawnSync("netstat", ["-ano"], { encoding: "utf-8" });
    const lines = res.stdout.split("\n").filter(l => l.includes(":3000") && l.includes("LISTENING"));
    for (const line of lines) {
      const pid = line.trim().split(/\s+/).pop();
      if (pid && pid !== "0") {
        console.log(`  → kill PID ${pid}`);
        spawnSync("taskkill", ["/F", "/PID", pid], { shell: true });
      }
    }
  } else {
    spawnSync("bash", ["-c", "lsof -ti:3000 | xargs kill -9 2>/dev/null || true"]);
  }

  step("生产构建");
  run("npm", ["run", "build"]);

  step("启动生产服务");
  console.log("\n✓ 服务已启动（当前进程）");
  console.log("  http://localhost:3000");
  console.log("\n按 Ctrl+C 停止。如需后台运行，改用:");
  console.log("  Windows:  Start-Process npm.cmd -ArgumentList 'run','start' -WindowStyle Hidden");
  console.log("  macOS/Linux:  nohup npm run start > app.log 2>&1 &");
  run("npm", ["run", "start"]);
}

// ─── Linux (PM2) ────────────────────────────────────────────────
function deployLinux() {
  step("检查前置条件");
  checkNode();
  const missing = checkEnv();
  if (missing.length) console.warn(`⚠ .env.local 可能缺少: ${missing.join(", ")}`);

  step("安装编译依赖（better-sqlite3 需要）");
  run("bash", ["-c", "which python3 make g++ || (apt-get update && apt-get install -y python3 make g++)"]);

  step("安装/更新 PM2");
  run("npm", ["install", "-g", "pm2"]);

  step("安装依赖 + 生产构建");
  run("npm", ["ci"]);
  run("npm", ["run", "build"]);

  step("PM2 守护进程");
  run("pm2", ["delete", "classpulse-lite"]);
  run("pm2", ["start", "npm", "--", "--name", "classpulse-lite", "run", "start"]);
  run("pm2", ["save"]);
  run("bash", ["-c", "pm2 startup 2>/dev/null || echo '请手动执行: pm2 startup && pm2 save'"]);

  step("健康检查");
  setTimeout(() => {
    const r = spawnSync("curl", ["-sf", "http://localhost:3000/api/health"], { encoding: "utf-8" });
    if (r.status === 0) {
      console.log("\n✓ 部署成功！http://localhost:3000");
    } else {
      console.log("\n⚠ 健康检查失败，查看日志: pm2 logs classpulse-lite");
    }
  }, 3000);
}

// ─── Docker ─────────────────────────────────────────────────────
function deployDocker() {
  step("检查 Docker");
  const docker = os.platform() === "win32" ? "docker.cmd" : "docker";
  const r = spawnSync(docker, ["version"], { encoding: "utf-8" });
  if (r.status !== 0) {
    console.error("✗ Docker 不可用。请先安装 Docker Desktop 或 docker-ce");
    console.error("  Windows: https://www.docker.com/products/docker-desktop/");
    console.error("  Linux:   curl -fsSL https://get.docker.com | sh");
    process.exit(1);
  }
  console.log("✓ Docker 可用");

  step("检查 .env.local");
  checkEnv();

  step("清理旧容器");
  spawnSync(docker, ["compose", "down"], { cwd: ROOT });

  step("构建 + 启动");
  run(docker, ["compose", "up", "-d", "--build"]);

  step("健康检查");
  setTimeout(() => {
    const h = spawnSync("curl", ["-sf", "http://localhost:3000/api/health"], { encoding: "utf-8" });
    if (h.status === 0) {
      console.log("\n✓ Docker 部署成功！http://localhost:3000");
      console.log("  日志: docker compose logs -f classpulse");
    } else {
      console.log("\n⚠ 健康检查失败，查看日志: docker compose logs");
    }
  }, 8000);
}

// ─── Main ───────────────────────────────────────────────────────
console.log(`
╔══════════════════════════════════════════════════════╗
║          课脉 Lite — 部署脚本                         ║
║          mode: ${MODE.padEnd(12)} platform: ${os.platform().padEnd(8)}  ║
╚══════════════════════════════════════════════════════╝
`);

switch (MODE) {
  case "local":  deployLocal();  break;
  case "linux":  deployLinux();  break;
  case "docker": deployDocker(); break;
  default:
    console.error(`未知 mode: ${MODE}`);
    console.error("用法: node scripts/deploy.mjs [local|linux|docker]");
    process.exit(1);
}
