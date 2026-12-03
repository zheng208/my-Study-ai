import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import initSqlJs from "sql.js";
import type { Database as SqlJsDatabaseRaw, Statement } from "sql.js";
import { drizzle } from "drizzle-orm/sql-js";
import type { SQLJsDatabase } from "drizzle-orm/sql-js";
import * as schema from "./schema";

type ClasspulseDb = SQLJsDatabase<typeof schema>;

type DbState = {
  sqlite: SqlJsDatabaseRaw | null;
  db: ClasspulseDb | null;
  preparing: Promise<void> | null;
  flushTimer: ReturnType<typeof setTimeout> | null;
  dirty: boolean;
  listenersBound: boolean;
};

// Next.js 会分别打包 instrumentation 与路由，模块实例不共享，状态必须挂在 globalThis 上。
const STATE_KEY = Symbol.for("classpulse.db.state");
const globalStore = globalThis as typeof globalThis & { [STATE_KEY]?: DbState };
const state: DbState =
  globalStore[STATE_KEY] ??
  (globalStore[STATE_KEY] = {
    sqlite: null,
    db: null,
    preparing: null,
    flushTimer: null,
    dirty: false,
    listenersBound: false,
  });

const databasePath = resolve(process.env.DATABASE_PATH ?? "./data/classpulse.db");

function writeDatabase(): void {
  if (!state.sqlite) return;
  state.dirty = false;
  try {
    mkdirSync(dirname(databasePath), { recursive: true });
    const tempPath = `${databasePath}.tmp`;
    writeFileSync(tempPath, Buffer.from(state.sqlite.export()));
    renameSync(tempPath, databasePath);
  } catch (err) {
    console.error("[classpulse] failed to persist database:", err);
  }
}

function markDirty(): void {
  state.dirty = true;
  if (state.flushTimer) return;
  state.flushTimer = setTimeout(() => {
    state.flushTimer = null;
    if (state.dirty) writeDatabase();
  }, 200);
  state.flushTimer.unref?.();
}

function bindListeners(): void {
  if (state.listenersBound) return;
  state.listenersBound = true;
  process.on("SIGTERM", () => {
    if (state.dirty) writeDatabase();
  });
  process.on("beforeExit", () => {
    if (state.dirty) writeDatabase();
  });
}

function wrapStatement(statement: Statement): Statement {
  return new Proxy(statement, {
    get(target, prop) {
      const value = Reflect.get(target, prop) as unknown;
      if (typeof value !== "function") return value;
      if (prop === "run") {
        return (...args: unknown[]) => {
          const result = (value as (...a: unknown[]) => unknown).apply(target, args);
          markDirty();
          return result;
        };
      }
      return (value as (...a: unknown[]) => unknown).bind(target);
    },
  });
}

/**
 * 使用 WASM 版 SQLite，避免原生模块在不同 Node 版本 / glibc 上的兼容问题。
 * WASM 初始化是异步的，服务启动时调用一次即可。
 */
export async function prepareDatabase(): Promise<void> {
  if (state.sqlite) return;
  if (state.preparing) return state.preparing;

  state.preparing = (async () => {
    const SQL = await initSqlJs({
      locateFile: (file) => join(process.cwd(), "node_modules", "sql.js", "dist", file),
    });

    mkdirSync(dirname(databasePath), { recursive: true });

    const raw = existsSync(databasePath)
      ? new SQL.Database(readFileSync(databasePath))
      : new SQL.Database();

    const proxied = new Proxy(raw, {
      get(target, prop) {
        const value = Reflect.get(target, prop) as unknown;
        if (typeof value !== "function") return value;
        if (prop === "prepare") {
          return (sql: string) =>
            wrapStatement((value as (s: string) => Statement).call(target, sql));
        }
        if (prop === "run" || prop === "exec") {
          return (...args: unknown[]) => {
            const result = (value as (...a: unknown[]) => unknown).apply(target, args);
            markDirty();
            return result;
          };
        }
        return (value as (...a: unknown[]) => unknown).bind(target);
      },
    }) as SqlJsDatabaseRaw;

    state.sqlite = proxied;
    state.db = drizzle(proxied, { schema });
    bindListeners();
  })();

  return state.preparing;
}

function requireDatabase(): ClasspulseDb {
  if (!state.db) {
    throw new Error("DATABASE_NOT_READY: 数据库尚未初始化");
  }
  return state.db;
}

function lazy<T extends object>(getTarget: () => T): T {
  return new Proxy({} as T, {
    get(_target, prop) {
      const target = getTarget();
      const value = Reflect.get(target, prop) as unknown;
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

// 路由模块在构建阶段就会被导入，此时不应连接数据库；首次真实访问时才取值。
export const db: ClasspulseDb = lazy(requireDatabase);

export function getSqlite(): SqlJsDatabaseRaw {
  if (!state.sqlite) {
    throw new Error("DATABASE_NOT_READY: 数据库尚未初始化");
  }
  return state.sqlite;
}
