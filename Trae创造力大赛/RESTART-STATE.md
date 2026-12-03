## 课脉 Lite — 工作状态快照（2026-12-03）

### 刚完成的事
- ✅ 五屏前端完整实现 + 生产构建通过
- ✅ 全量测试：typecheck 0 error / lint 0 error / vitest 26/26 / playwright 8/8 / regression API 29/29 (dev+prod)
- ✅ Docker 部署三件套：Dockerfile / docker-compose.yml / .dockerignore / scripts/deploy.mjs
- ✅ WSL2 + Ubuntu 安装完成（管理员 PowerShell 里 `wsl --install` 全部成功）
- ⚠️ WSL2 需要**重启电脑**才能生效（日志明确说"重启后更改生效"）
- ⏳ 重启后需打开 Docker Desktop，等托盘图标变绿

### 重启回来第一件事
1. 打开 Docker Desktop，等托盘图标**变绿**
2. 打开一个新的 PowerShell，执行：
   ```
   docker version
   docker compose version
   wsl -l -v
   ```
3. 回来告诉 Agent "docker 好了"

### 重启回来第二件事
跑课脉 Lite 的 Docker 部署：
```
cd d:\AI全栈\Trae创造力大赛
node scripts\deploy.mjs docker
```
或手动：
```
docker compose up -d --build
```

### 关键文件清单
- `Dockerfile`                    多阶段构建（Debian bookworm + better-sqlite3 native binding 编译链）
- `docker-compose.yml`           SQLite 数据卷持久化 + 健康检查 + 自动重启
- `.dockerignore`                 排除 .next / data / .env.local / tests
- `scripts/deploy.mjs`           跨平台一键部署（local / linux / docker 三种模式）
- `scripts/regression.mjs`       29 项完整闭环回归脚本（已验证通过）
- `scripts/setup-wsl2.ps1`       WSL2 安装脚本（已成功执行）
- `.env.local`                    LLM 密钥等环境变量（已配置 DeepSeek）

### 当前服务状态
- **localhost:3000** 生产服务会随重启丢失，但重启后可以用以下任一方式重新启动：
  - Docker：`docker compose up -d --build`
  - 传统：`npm run build && npm run start`
- **SQLite 数据库** 在 `data/classpulse.db`，重启不丢

### 已知临时文件（可选清理）
- `debug.log`, `dev-stderr.log`, `dev-stdout.log`, `pw-output.txt` 可以删
- `.git/index.lock` 如果还在可以删（重启大概率自动清了）

### 下一步（Docker 验证完成后）
- 内网穿透（ngrok / cpolar）拿公网 URL
- 或直接上 Linux 云服务器（PM2 + Nginx）
