import { describe, expect, it } from "vitest";
import {
  classifyRisk,
  effectiveServiceLevel,
  reorderPoint,
  safetyStock,
  simulateFefo,
} from "@/lib/engine/inventory";

describe("simulateFefo", () => {
  it("finds the first day demand cannot be met", () => {
    const r = simulateFefo([{ id: "a", quantity: 10, expiryDay: 100, arrivalDay: 0 }], Array(10).fill(3));
    expect(r.stockoutDay).toBe(3); // 3+3+3 = 9 used by day 2, day 3 short
    expect(r.unmetDemand).toBeCloseTo(20, 6);
  });
  it("issues earliest-expiry stock first and counts what expires unused", () => {
    const r = simulateFefo(
      [
        { id: "late", quantity: 50, expiryDay: 300, arrivalDay: 0 },
        { id: "soon", quantity: 30, expiryDay: 4, arrivalDay: 0 },
      ],
      Array(10).fill(5),
    );
    // days 0..4 consume 25 of "soon"; 5 expire at end of day 4
    expect(r.expiredByLot.soon).toBeCloseTo(5, 6);
    expect(r.expiredByLot.late).toBe(0);
    expect(r.stockoutDay).toBeNull();
  });
  it("counts stock already expired on day 0", () => {
    const r = simulateFefo([{ id: "x", quantity: 7, expiryDay: -2, arrivalDay: 0 }], [1, 1]);
    expect(r.expiredByLot.x).toBe(7);
    expect(r.stockoutDay).toBe(0);
  });
  it("receives arrivals on their day", () => {
    const r = simulateFefo(
      [
        { id: "a", quantity: 4, expiryDay: 100, arrivalDay: 0 },
        { id: "po", quantity: 100, expiryDay: 400, arrivalDay: 3 },
      ],
      Array(10).fill(2),
    );
    expect(r.stockoutDay).toBe(2);
    expect(r.stockByDay[9]).toBeCloseTo(100 - 14, 6);
  });
});

describe("safety stock, reorder point and service levels", () => {
  it("SS = z·σ·√L", () => {
    expect(safetyStock(10, 16, 0.95)).toBeCloseTo(1.6449 * 10 * 4, 1);
    expect(safetyStock(0, 16, 0.95)).toBe(0);
  });
  it("ROP = demand over lead time + SS", () => {
    expect(reorderPoint(5, 14, 20)).toBe(90);
  });
  it("Vital medicines get at least 99 %", () => {
    expect(effectiveServiceLevel(0.9, "V")).toBe(0.99);
    expect(effectiveServiceLevel(0.9, "E")).toBe(0.9);
  });
});

describe("classifyRisk", () => {
  it.each([
    [null, 14, 14, "E", "low"],
    [4, 14, 14, "E", "critical"],
    [10, 14, 14, "E", "high"],
    [10, 14, 14, "V", "critical"],
    [20, 14, 14, "E", "medium"],
    [40, 14, 14, "E", "low"],
  ] as const)("stockout %s, LT %s, review %s, %s → %s", (day, lt, rp, ven, expected) => {
    expect(classifyRisk(day, lt, rp, ven)).toBe(expected);
  });
});
