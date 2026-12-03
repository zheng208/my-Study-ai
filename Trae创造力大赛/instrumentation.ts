export async function register(): Promise<void> {
  // 构建阶段不触碰数据库；生产部署时数据目录是临时的，启动阶段需要初始化并补齐表结构。
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;

  const { prepareDatabase } = await import("./lib/db");
  await prepareDatabase();

  const { runMigrations } = await import("./lib/db/migrate");
  runMigrations();
  console.info("[classpulse] database initialized");
}
