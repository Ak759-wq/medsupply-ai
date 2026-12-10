import { describe, expect, it } from "vitest";
import { TtlCache } from "@/lib/server/cache";
import { RateLimiter } from "@/lib/server/rateLimit";

describe("RateLimiter", () => {
  it("allows up to the limit per window then returns retry-after", () => {
    let now = 0;
    const rl = new RateLimiter(2, 60_000, () => now);
    expect(rl.check("ip").ok).toBe(true);
    expect(rl.check("ip").ok).toBe(true);
    const third = rl.check("ip");
    expect(third.ok).toBe(false);
    expect(third.retryAfterSec).toBe(60);
    expect(rl.check("other").ok).toBe(true);
    now = 60_000;
    expect(rl.check("ip").ok).toBe(true);
  });
});

describe("TtlCache", () => {
  it("expires entries and evicts least-recently-used", () => {
    let now = 0;
    const c = new TtlCache<number>(2, 100, () => now);
    c.set("a", 1);
    c.set("b", 2);
    expect(c.get("a")).toBe(1); // a is now most recent
    c.set("c", 3); // evicts b
    expect(c.get("b")).toBeUndefined();
    expect(c.size).toBe(2);
    now = 200;
    expect(c.get("a")).toBeUndefined();
  });
});
