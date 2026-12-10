import { describe, expect, it } from "vitest";
import { buildExampleDataset } from "@/lib/data/example";
import { analyzeNetwork, DEFAULT_SCENARIO } from "@/lib/engine/analyze";

/**
 * The official worked example from the problem statement:
 *   X: A=5, B=100, C=20 · Y: A=80, B=10, C=15 · Z: A=20, B=15, C=120
 */
describe("problem-statement example (A/B/C)", () => {
  const ds = buildExampleDataset();
  const a = analyzeNetwork(ds, DEFAULT_SCENARIO);
  const item = (k: string) => a.items.find((i) => i.key === k)!;

  it("has the stock levels from the problem statement", () => {
    const onHand = (f: string, m: string) => item(`${f}:${m}`).onHand;
    expect([onHand("A", "X"), onHand("B", "X"), onHand("C", "X")]).toEqual([5, 100, 20]);
    expect([onHand("A", "Y"), onHand("B", "Y"), onHand("C", "Y")]).toEqual([80, 10, 15]);
    expect([onHand("A", "Z"), onHand("B", "Z"), onHand("C", "Z")]).toEqual([20, 15, 120]);
  });

  it("predicts Facility A runs out of Medicine X in 4 days (critical)", () => {
    const ax = item("A:X");
    expect(ax.stockoutDay).toBe(4);
    expect(ax.stockoutDate).toBe("2026-12-13");
    expect(ax.daysOfCover).toBe(4);
    expect(ax.risk).toBe("critical");
  });

  it("finds Facility B holds X that will expire before it can be used", () => {
    const bx = item("B:X");
    expect(bx.risk).toBe("low");
    expect(bx.expiryAtRisk).toBe(18); // 60 units expire in 20 days; B uses 2/day → 42 used, 18 wasted
    expect(bx.batches.some((b) => b.status === "at-risk")).toBe(true);
  });

  it("generates a B → A transfer proposal for X that rescues expiring stock", () => {
    const t = a.transfers.find((x) => x.id === "TR-X-B-A");
    expect(t).toBeDefined();
    expect(t!.fromFacilityId).toBe("B");
    expect(t!.toFacilityId).toBe("A");
    expect(t!.wasteAvoidedUnits).toBeGreaterThan(0);
    expect(t!.receiverStockoutBefore).toBe(4);
    expect(t!.receiverStockoutAfter === null || t!.receiverStockoutAfter > 14).toBe(true);
    // Donor is never pushed into its own shortage
    expect(t!.donorStockoutAfter === null || t!.donorStockoutAfter >= 28).toBe(true);
    expect(t!.checks.length).toBeGreaterThanOrEqual(3);
  });

  it("mirrors the logic for Medicine Y (A surplus → B shortage) and Z (C surplus)", () => {
    expect(item("B:Y").risk).toBe("critical");
    expect(
      a.transfers.some((t) => t.medicineId === "Y" && t.fromFacilityId === "A" && t.toFacilityId === "B"),
    ).toBe(true);
    expect(a.transfers.some((t) => t.medicineId === "Z" && t.fromFacilityId === "C")).toBe(true);
  });

  it("explains the shortage for authorised personnel", () => {
    const ins = a.insights.find((i) => i.facilityId === "A" && i.medicineId === "X")!;
    expect(ins.title).toContain("Facility A");
    expect(ins.action).toContain("Facility B");
    expect(ins.why.join(" ")).toMatch(/lead|order takes/i);
  });

  it("is deterministic", () => {
    expect(analyzeNetwork(buildExampleDataset(), DEFAULT_SCENARIO)).toEqual(a);
  });
});
