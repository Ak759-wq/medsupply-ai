import { describe, expect, it } from "vitest";
import { buildExampleDataset } from "@/lib/data/example";
import { analyzeNetwork, DEFAULT_SCENARIO } from "@/lib/engine/analyze";
import { economicOrderQuantity, planProcurementLine } from "@/lib/engine/procurement";

const ds = buildExampleDataset();
const a = analyzeNetwork(ds, DEFAULT_SCENARIO);
const med = (id: string) => ds.medicines.find((m) => m.id === id)!;

describe("planProcurementLine", () => {
  it("orders up to demand over lead time + review plus safety stock", () => {
    const item = a.items.find((i) => i.key === "C:Y")!; // 15 on hand, 1/day, no transfer in
    const line = planProcurementLine(item, med("Y"), DEFAULT_SCENARIO, [], item.stockoutDay);
    expect(line.orderUpTo).toBe(28); // (14 + 14) days × 1/day, σ = 0
    expect(line.inventoryPosition).toBe(15);
    expect(line.orderQty).toBe(13);
    expect(line.urgency).toBe("planned");
  });

  it("rounds up to the pack size", () => {
    const item = a.items.find((i) => i.key === "C:Y")!;
    const line = planProcurementLine(
      item,
      { ...med("Y"), packSize: 10 },
      DEFAULT_SCENARIO,
      [],
      item.stockoutDay,
    );
    expect(line.orderQty).toBe(20);
    expect(line.packs).toBe(2);
  });

  it("nets planned transfers in and flags emergencies that cannot wait for lead time", () => {
    const by = a.items.find((i) => i.key === "B:Y")!;
    const without = planProcurementLine(by, med("Y"), DEFAULT_SCENARIO, [], by.stockoutDay);
    expect(without.urgency).toBe("emergency");
    const withTransfers = a.procurement.find((p) => p.facilityId === "B" && p.medicineId === "Y")!;
    expect(withTransfers.plannedTransferIn).toBeGreaterThan(0);
    expect(withTransfers.orderQty).toBeLessThan(without.orderQty);
  });

  it("orders nothing when covered", () => {
    const item = a.items.find((i) => i.key === "A:Y")!;
    expect(planProcurementLine(item, med("Y"), DEFAULT_SCENARIO, [], item.stockoutDay).orderQty).toBe(0);
  });

  it("re-plans when a transfer is rejected", () => {
    const rejected = analyzeNetwork(ds, DEFAULT_SCENARIO, { rejectedTransferIds: ["TR-X-B-A"] });
    const before = a.procurement.find((p) => p.facilityId === "A" && p.medicineId === "X")!;
    const after = rejected.procurement.find((p) => p.facilityId === "A" && p.medicineId === "X")!;
    expect(after.orderQty).toBeGreaterThan(before.orderQty);
    expect(after.urgency).toBe("emergency");
  });
});

describe("economicOrderQuantity", () => {
  it("√(2DS/H)", () => {
    expect(economicOrderQuantity(1000, 50, 1)).toBeCloseTo(316.23, 1);
    expect(economicOrderQuantity(0, 50, 1)).toBe(0);
  });
});
