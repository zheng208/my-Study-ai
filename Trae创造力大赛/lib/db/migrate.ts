import { resolve } from "node:path";
import { migrate } from "drizzle-orm/sql-js/migrator";
import { db } from "./index";

/**
 * 启动时补齐 SQLite 表结构。
 * 部署环境的应用目录只读，数据库文件位于 DATABASE_PATH 指向的可写目录，
 * 每次容器启动都必须重新建表，因此迁移只能放在运行时执行。
 */
export function runMigrations(): void {
  const migrationsFolder = resolve(process.cwd(), "lib/db/migrations");
  migrate(db, { migrationsFolder });
}
