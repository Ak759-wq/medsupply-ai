import { describe, expect, it } from "vitest";
import {
  addDays,
  clamp,
  daysBetween,
  formatDate,
  formatInr,
  fromDayNumber,
  haversineKm,
  mean,
  mulberry32,
  normalQuantile,
  round,
  stdDev,
  sum,
  toDayNumber,
  weekday,
} from "@/lib/engine/util";

describe("date helpers", () => {
  it("round-trips ISO dates through day numbers", () => {
    expect(fromDayNumber(toDayNumber("2026-12-09"))).toBe("2026-12-09");
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(daysBetween("2026-12-09", "2026-12-13")).toBe(4);
    expect(daysBetween("2026-12-13", "2026-12-09")).toBe(-4);
  });
  it("computes weekdays (0 = Sunday)", () => {
    expect(weekday("2026-12-09")).toBe(3); // Wednesday
    expect(weekday("2026-12-13")).toBe(0); // Sunday
  });
  it("rejects invalid dates", () => {
    expect(() => toDayNumber("not-a-date")).toThrow();
  });
  it("formats dates and rupees for India", () => {
    expect(formatDate("2026-12-09")).toBe("9 Dec 2026");
    expect(formatInr(123456.4)).toBe("₹1,23,456");
  });
});

describe("stats helpers", () => {
  it("sum/mean/stdDev/clamp/round", () => {
    expect(sum([1, 2, 3])).toBe(6);
    expect(mean([])).toBe(0);
    expect(mean([2, 4])).toBe(3);
    expect(stdDev([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(2.138, 3);
    expect(stdDev([5])).toBe(0);
    expect(clamp(5, 0, 3)).toBe(3);
    expect(round(1.2345, 2)).toBe(1.23);
  });
  it("normalQuantile matches standard z-scores", () => {
    expect(normalQuantile(0.5)).toBeCloseTo(0, 6);
    expect(normalQuantile(0.95)).toBeCloseTo(1.6449, 3);
    expect(normalQuantile(0.99)).toBeCloseTo(2.3263, 3);
    expect(normalQuantile(0.01)).toBeCloseTo(-2.3263, 3);
    expect(() => normalQuantile(1)).toThrow();
  });
  it("mulberry32 is deterministic and in [0,1)", () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const xs = Array.from({ length: 100 }, () => a());
    expect(xs).toEqual(Array.from({ length: 100 }, () => b()));
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
  });
  it("haversine gives plausible distances", () => {
    // Tumakuru DH to CHC Gubbi is ~19 km straight-line
    expect(haversineKm(13.3392, 77.114, 13.3121, 76.9418)).toBeGreaterThan(17);
    expect(haversineKm(13.3392, 77.114, 13.3121, 76.9418)).toBeLessThan(21);
    expect(haversineKm(1, 1, 1, 1)).toBe(0);
  });
});
