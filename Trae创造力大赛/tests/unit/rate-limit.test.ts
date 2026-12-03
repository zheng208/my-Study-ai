import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { checkRateLimit, RATE_LIMITS } from "@/lib/security/rate-limit";

describe("rate-limit", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("allows up to limit requests within window", () => {
    for (let i = 0; i < 6; i++) {
      const res = checkRateLimit("s1", RATE_LIMITS.qa);
      expect(res.allowed).toBe(true);
      expect(res.remaining).toBe(5 - i);
    }
  });

  it("blocks when limit exceeded", () => {
    for (let i = 0; i < 6; i++) {
      checkRateLimit("s1", RATE_LIMITS.qa);
    }
    const res = checkRateLimit("s1", RATE_LIMITS.qa);
    expect(res.allowed).toBe(false);
    expect(res.remaining).toBe(0);
    expect(res.retryAfterMs).toBeGreaterThan(0);
    expect(res.retryAfterMs).toBeLessThanOrEqual(60_000);
  });

  it("separates by sessionId", () => {
    for (let i = 0; i < 6; i++) checkRateLimit("s1", RATE_LIMITS.qa);
    const s2 = checkRateLimit("s2", RATE_LIMITS.qa);
    expect(s2.allowed).toBe(true);
  });

  it("separates by action", () => {
    for (let i = 0; i < 6; i++) checkRateLimit("s1", RATE_LIMITS.qa);
    const processRes = checkRateLimit("s1", RATE_LIMITS.process);
    expect(processRes.allowed).toBe(true);
  });

  it("recovers after window expires", () => {
    for (let i = 0; i < 6; i++) checkRateLimit("s1", RATE_LIMITS.qa);
    vi.advanceTimersByTime(60_001);
    const res = checkRateLimit("s1", RATE_LIMITS.qa);
    expect(res.allowed).toBe(true);
  });

  it("different presets have correct limits", () => {
    for (let i = 0; i < 3; i++) {
      expect(checkRateLimit("p1", RATE_LIMITS.process).allowed).toBe(true);
    }
    expect(checkRateLimit("p1", RATE_LIMITS.process).allowed).toBe(false);

    for (let i = 0; i < 10; i++) {
      expect(checkRateLimit("t1", RATE_LIMITS.tutorTurn).allowed).toBe(true);
    }
    expect(checkRateLimit("t1", RATE_LIMITS.tutorTurn).allowed).toBe(false);
  });
});
