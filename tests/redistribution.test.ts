import { describe, expect, it } from "vitest";
import { buildExampleDataset } from "@/lib/data/example";
import type { Dataset, Facility, Medicine } from "@/lib/data/types";
import { analyzeNetwork, DEFAULT_SCENARIO } from "@/lib/engine/analyze";
import { constraintFailure, MIN_TRANSFER_VALUE_INR } from "@/lib/engine/redistribution";

const fac = (id: string, coldChain = true): Facility => ({
  id,
  name: id,
  type: "PHC",
  block: "b",
  lat: 0,
  lng: 0,
  coldChain,
});
const med = (coldChain: boolean): Medicine => ({
  id: "M",
  name: "M",
  strength: "",
  unit: "unit",
  category: "",
  ven: "V",
  coldChain,
  unitCostInr: 10,
  leadTimeDays: 14,
  packSize: 1,
});

describe("constraintFailure", () => {
  const route = { from: "A", to: "B", distanceKm: 100, transitHours: 3.5 };
  it("blocks transfers above the max transit time", () => {
    expect(
      constraintFailure(med(false), fac("A"), fac("B"), route, { ...DEFAULT_SCENARIO, maxTransitHours: 3 }),
    ).toMatch(/transfer limit/);
    expect(
      constraintFailure(med(false), fac("A"), fac("B"), route, { ...DEFAULT_SCENARIO, maxTransitHours: 4 }),
    ).toBeNull();
  });
  it("enforces cold chain at the donor and the carrier hold time", () => {
    expect(
      constraintFailure(
        med(true),
        fac("A", false),
        fac("B"),
        { ...route, transitHours: 1 },
        DEFAULT_SCENARIO,
      ),
    ).toMatch(/no working cold chain/);
    expect(constraintFailure(med(true), fac("A"), fac("B"), route, DEFAULT_SCENARIO)).toMatch(/hold time/);
  });
});

function variant(mut: (d: Dataset) => void): Dataset {
  const d = structuredClone(buildExampleDataset());
  mut(d);
  return d;
}

describe("planRedistribution via analyzeNetwork", () => {
  it("never ships a lot the receiver cannot use before it expires", () => {
    // B's short-dated X lot expires in 9 days; A uses 1.25/day so at most ~(9-3)*1.25 - 5 units are usable
    const d = variant((ds) => {
      const lot = ds.batches.find((b) => b.facilityId === "B" && b.medicineId === "X" && b.quantity === 60)!;
      lot.expiryDate = "2026-12-18";
    });
    const a = analyzeNetwork(d, DEFAULT_SCENARIO);
    const t = a.transfers.find((x) => x.id === "TR-X-B-A")!;
    const shortLot = t.lots.find((l) => l.expiryDate === "2026-12-18");
    expect(shortLot?.quantity ?? 0).toBeLessThanOrEqual(3);
  });

  it("does not move cold-chain stock to a facility without cold chain", () => {
    const d = variant((ds) => {
      ds.medicines = ds.medicines.map((m) => (m.id === "X" ? { ...m, coldChain: true } : m));
      ds.facilities = ds.facilities.map((f) => (f.id === "A" ? { ...f, coldChain: false } : f));
    });
    const a = analyzeNetwork(d, DEFAULT_SCENARIO);
    expect(a.transfers.some((t) => t.medicineId === "X" && t.toFacilityId === "A")).toBe(false);
    expect(
      a.blockedTransfers.some(
        (b) => b.medicineId === "X" && b.toFacilityId === "A" && /cold chain/.test(b.reason),
      ),
    ).toBe(true);
  });

  it("respects the max transit time", () => {
    const a = analyzeNetwork(buildExampleDataset(), { ...DEFAULT_SCENARIO, maxTransitHours: 0.5 });
    expect(a.transfers).toHaveLength(0);
    expect(a.blockedTransfers.some((b) => /transfer limit/.test(b.reason))).toBe(true);
  });

  it("skips low-value, non-urgent trips below the minimum value", () => {
    const d = variant((ds) => {
      ds.medicines = ds.medicines.map((m) => ({ ...m, unitCostInr: 0.01 }));
    });
    const a = analyzeNetwork(d, DEFAULT_SCENARIO);
    // Critical receivers and rescues still move; nothing else under ₹MIN does
    for (const t of a.transfers) {
      expect(
        t.priority === "critical" || t.wasteAvoidedUnits > 0 || t.valueInr >= MIN_TRANSFER_VALUE_INR,
      ).toBe(true);
    }
  });

  it("keeps each donor's own window requirement", () => {
    const a = analyzeNetwork(buildExampleDataset(), DEFAULT_SCENARIO);
    for (const t of a.transfers) {
      const window = 14 + DEFAULT_SCENARIO.reviewPeriodDays;
      expect(
        t.donorStockoutAfter === null ||
          t.donorStockoutAfter >= Math.min(window, t.donorStockoutBefore ?? Infinity),
      ).toBe(true);
    }
  });
});
