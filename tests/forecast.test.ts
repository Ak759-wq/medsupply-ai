import { describe, expect, it } from "vitest";
import { forecastDemand, weekdayIndices } from "@/lib/engine/forecast";
import { addDays } from "@/lib/engine/util";

const START = "2026-10-01";
const AS_OF = addDays(START, 70);

describe("weekdayIndices", () => {
  it("is flat for constant demand and short histories", () => {
    expect(weekdayIndices(Array(70).fill(10), START).every((s) => Math.abs(s - 1) < 1e-9)).toBe(true);
    expect(weekdayIndices([1, 2, 3], START)).toEqual([1, 1, 1, 1, 1, 1, 1]);
  });
  it("detects a Sunday dip and averages to 1", () => {
    // 2026-10-01 is a Thursday → Sunday is index 3, 10, ...
    const h = Array.from({ length: 84 }, (_, i) => ((i + 4) % 7 === 0 ? 5 : 10));
    const s = weekdayIndices(h, START);
    expect(s[0]).toBeLessThan(0.7);
    expect(s.reduce((a, b) => a + b, 0) / 7).toBeCloseTo(1, 9);
  });
});

describe("forecastDemand (Holt damped trend + weekday seasonality)", () => {
  it("forecasts a constant series exactly with zero volatility", () => {
    const f = forecastDemand(Array(70).fill(12), START, AS_OF, 30);
    expect(f.daily).toHaveLength(30);
    f.daily.forEach((d) => expect(d).toBeCloseTo(12, 6));
    expect(f.sigma).toBeCloseTo(0, 9);
    expect(f.trendPct30d).toBeCloseTo(0, 6);
  });
  it("follows an upward trend", () => {
    const h = Array.from({ length: 70 }, (_, i) => 10 + i * 0.5);
    const f = forecastDemand(h, START, AS_OF, 14);
    expect(f.daily[0]!).toBeGreaterThan(40);
    expect(f.daily[13]!).toBeGreaterThan(f.daily[0]!);
    expect(f.trendPct30d).toBeGreaterThan(15);
  });
  it("applies the what-if multiplier", () => {
    const base = forecastDemand(Array(70).fill(10), START, AS_OF, 7);
    const surge = forecastDemand(Array(70).fill(10), START, AS_OF, 7, { multiplier: 1.3 });
    expect(surge.meanDaily).toBeCloseTo(base.meanDaily * 1.3, 6);
  });
  it("produces a prediction interval that widens with the horizon and never goes negative", () => {
    const h = Array.from({ length: 70 }, (_, i) => 10 + (i % 3) * 4 - 4);
    const f = forecastDemand(h, START, AS_OF, 30);
    const w0 = f.upper[0]! - f.lower[0]!;
    const w29 = f.upper[29]! - f.lower[29]!;
    expect(w29).toBeGreaterThanOrEqual(w0);
    expect(f.lower.every((x) => x >= 0)).toBe(true);
    f.daily.forEach((d, i) => {
      expect(f.lower[i]!).toBeLessThanOrEqual(d);
      expect(f.upper[i]!).toBeGreaterThanOrEqual(d);
    });
  });
  it("handles empty history", () => {
    const f = forecastDemand([], START, AS_OF, 5);
    expect(f.daily).toEqual([0, 0, 0, 0, 0]);
    expect(f.meanDaily).toBe(0);
  });
});
