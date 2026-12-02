import { cleanupExpiredSessions } from "./lib/security/cleanup";

export async function register(): Promise<void> {
  const removed = cleanupExpiredSessions();

  if (removed > 0) {
    console.log(
      JSON.stringify({
        level: "info",
        event: "session_cleanup",
        removed,
      }),
    );
  }
}
