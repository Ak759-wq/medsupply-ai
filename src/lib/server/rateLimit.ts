/**
 * Fixed-window rate limiter keyed by client id (IP). In-memory per instance — on
 * Cloud Run this bounds each instance; put Cloud Armor in front for global limits.
 */
export interface RateLimitResult {
  ok: boolean;
  remaining: number;
  retryAfterSec: number;
}

export class RateLimiter {
  private hits = new Map<string, { count: number; windowStart: number }>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  check(key: string): RateLimitResult {
    const t = this.now();
    const entry = this.hits.get(key);
    if (!entry || t - entry.windowStart >= this.windowMs) {
      this.hits.set(key, { count: 1, windowStart: t });
      this.prune(t);
      return { ok: true, remaining: this.limit - 1, retryAfterSec: 0 };
    }
    if (entry.count >= this.limit) {
      return {
        ok: false,
        remaining: 0,
        retryAfterSec: Math.ceil((entry.windowStart + this.windowMs - t) / 1000),
      };
    }
    entry.count++;
    return { ok: true, remaining: this.limit - entry.count, retryAfterSec: 0 };
  }

  private prune(t: number): void {
    if (this.hits.size < 5000) return;
    for (const [k, v] of this.hits) if (t - v.windowStart >= this.windowMs) this.hits.delete(k);
  }
}

const perMin = Number(process.env.AI_RATE_LIMIT_PER_MIN ?? "12");
/** Shared limiter for the AI routes. */
export const aiRateLimiter = new RateLimiter(Number.isFinite(perMin) && perMin > 0 ? perMin : 12, 60_000);
