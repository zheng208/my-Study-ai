type LimitConfig = {
  action: string;
  limit: number;
  windowMs: number;
};

type Entry = {
  timestamps: number[];
};

const DEFAULT_WINDOW = 60_000;

const stores = new Map<string, Map<string, Entry>>();

function getStore(action: string): Map<string, Entry> {
  let store = stores.get(action);
  if (!store) {
    store = new Map();
    stores.set(action, store);
  }
  return store;
}

export function checkRateLimit(
  sessionId: string,
  config: LimitConfig,
): { allowed: boolean; retryAfterMs: number; remaining: number } {
  const store = getStore(config.action);
  const now = Date.now();
  const cutoff = now - config.windowMs;

  let entry = store.get(sessionId);
  if (!entry) {
    entry = { timestamps: [] };
    store.set(sessionId, entry);
  }

  entry.timestamps = entry.timestamps.filter((t) => t > cutoff);

  if (entry.timestamps.length >= config.limit) {
    const oldest = entry.timestamps[0] ?? now;
    const retryAfterMs = Math.max(0, oldest + config.windowMs - now);
    return { allowed: false, retryAfterMs, remaining: 0 };
  }

  entry.timestamps.push(now);

  return {
    allowed: true,
    retryAfterMs: 0,
    remaining: config.limit - entry.timestamps.length,
  };
}

export const RATE_LIMITS = {
  process: { action: "process", limit: 3, windowMs: DEFAULT_WINDOW },
  qa: { action: "qa", limit: 6, windowMs: DEFAULT_WINDOW },
  tutorTurn: { action: "tutorTurn", limit: 10, windowMs: DEFAULT_WINDOW },
} as const;

export function cleanupRateLimit(): void {
  const now = Date.now();
  for (const store of stores.values()) {
    for (const [key, entry] of store) {
      entry.timestamps = entry.timestamps.filter(
        (t) => now - t <= DEFAULT_WINDOW,
      );
      if (entry.timestamps.length === 0) store.delete(key);
    }
  }
}
