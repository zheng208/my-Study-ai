import { lt } from "drizzle-orm";
import { db } from "@/lib/db";
import { sessions } from "@/lib/db/schema";

export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function getSessionCutoff(now: Date = new Date()): Date {
  return new Date(now.getTime() - SESSION_TTL_MS);
}

/**
 * 删除超过 7 天未访问的匿名会话；课程与关联数据由外键级联删除。
 */
export function cleanupExpiredSessions(now: Date = new Date()): number {
  const result = db
    .delete(sessions)
    .where(lt(sessions.lastSeenAt, getSessionCutoff(now)))
    .run();

  return result.changes;
}
