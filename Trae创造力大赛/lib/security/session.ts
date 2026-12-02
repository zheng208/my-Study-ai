import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { sessions } from "@/lib/db/schema";

export const SESSION_COOKIE_NAME =
  process.env.NODE_ENV === "production"
    ? "__Host-classpulse_session"
    : "classpulse_session";

const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

export function createSessionId(): string {
  return randomBytes(32).toString("base64url");
}

export async function getSessionId(): Promise<string | null> {
  const cookieStore = await cookies();
  return cookieStore.get(SESSION_COOKIE_NAME)?.value ?? null;
}

export async function ensureSession(): Promise<string> {
  const cookieStore = await cookies();
  const existingId = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  if (existingId) {
    const existing = db
      .select()
      .from(sessions)
      .where(eq(sessions.id, existingId))
      .get();

    if (existing) {
      db.update(sessions)
        .set({ lastSeenAt: new Date() })
        .where(eq(sessions.id, existingId))
        .run();
      return existingId;
    }
  }

  const id = createSessionId();
  const now = new Date();

  db.insert(sessions).values({ id, createdAt: now, lastSeenAt: now }).run();

  cookieStore.set(SESSION_COOKIE_NAME, id, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });

  return id;
}
