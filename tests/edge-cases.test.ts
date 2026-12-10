import { describe, expect, it } from "vitest";
import { buildExampleDataset } from "@/lib/data/example";
import { analyzeNetwork, DEFAULT_SCENARIO } from "@/lib/engine/analyze";
import { reorderPoint, safetyStock, simulateFefo } from "@/lib/engine/inventory";

describe("engine edge cases", () => {
  it("zero consumption never stocks out and wastes nothing that has not expired", () => {
    const r = simulateFefo([{ id: "a", quantity: 10, expiryDay: 500, arrivalDay: 0 }], Array(30).fill(0));
    expect(r.stockoutDay).toBeNull();
    expect(r.unmetDemand).toBe(0);
    expect(r.expiredByLot.a).toBe(0);
  });

  it("all stock already expired means a stockout on day 0 with full waste", () => {
    const r = simulateFefo(
      [
        { id: "a", quantity: 5, expiryDay: -1, arrivalDay: 0 },
        { id: "b", quantity: 8, expiryDay: -10, arrivalDay: 0 },
      ],
      [2, 2, 2],
    );
    expect(r.stockoutDay).toBe(0);
    expect(r.expiredTotal).toBe(13);
  });

  it("no lots at all is an immediate stockout", () => {
    const r = simulateFefo([], [1, 1]);
    expect(r.stockoutDay).toBe(0);
  });

  it("an arrival beyond the horizon does not prevent the stockout", () => {
    const r = simulateFefo(
      [
        { id: "a", quantity: 3, expiryDay: 100, arrivalDay: 0 },
        { id: "po", quantity: 100, expiryDay: 400, arrivalDay: 50 },
      ],
      Array(14).fill(1),
    );
    expect(r.stockoutDay).toBe(3);
  });

  it("safety stock and reorder point are zero with zero demand and variability", () => {
    expect(safetyStock(0, 14, 0.95)).toBe(0);
    expect(reorderPoint(0, 14, 0)).toBe(0);
  });

  it("safety stock grows with lead time", () => {
    expect(safetyStock(2, 30, 0.95)).toBeGreaterThan(safetyStock(2, 7, 0.95));
  });

  it("no transfer is proposed when no facility has surplus", () => {
    const ds = buildExampleDataset();
    // Leave only Facility A's tiny X stock: nobody can donate X.
    const lean = { ...ds, batches: ds.batches.filter((b) => b.medicineId !== "X" || b.facilityId === "A") };
    const a = analyzeNetwork(lean, DEFAULT_SCENARIO);
    expect(a.items.find((i) => i.key === "A:X")!.stockoutDay).toBe(4);
    expect(a.transfers.some((t) => t.medicineId === "X")).toBe(false);
  });

  it("cold-chain medicine is never sent to a facility without cold chain", () => {
    const ds = buildExampleDataset();
    const cold = {
      ...ds,
      medicines: ds.medicines.map((m) => (m.id === "X" ? { ...m, coldChain: true } : m)),
      facilities: ds.facilities.map((f) => (f.id === "A" ? { ...f, coldChain: false } : f)),
    };
    const a = analyzeNetwork(cold, DEFAULT_SCENARIO);
    expect(a.transfers.some((t) => t.medicineId === "X" && t.toFacilityId === "A")).toBe(false);
  });

  it("a lead time longer than the horizon still flags the shortage for ordering", () => {
    const ds = buildExampleDataset();
    const slow = { ...ds, medicines: ds.medicines.map((m) => ({ ...m, leadTimeDays: 120 })) };
    const a = analyzeNetwork(slow, DEFAULT_SCENARIO);
    expect(a.items.find((i) => i.key === "A:X")!.risk).toBe("critical");
    expect(() => JSON.stringify(a)).not.toThrow();
  });

  it("is order-independent: shuffled batches give the same analysis", () => {
    const ds = buildExampleDataset();
    const a = analyzeNetwork(ds, DEFAULT_SCENARIO);
    const b = analyzeNetwork({ ...ds, batches: [...ds.batches].reverse() }, DEFAULT_SCENARIO);
    expect(b.items.map((i) => [i.key, i.stockoutDay, i.risk])).toEqual(
      a.items.map((i) => [i.key, i.stockoutDay, i.risk]),
    );
  });
});
