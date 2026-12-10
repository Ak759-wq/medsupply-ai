import { describe, expect, it } from "vitest";
import { getDataset } from "@/lib/data";
import { buildExampleDataset } from "@/lib/data/example";
import { AS_OF_DATE, buildTumakuruDataset, HISTORY_DAYS } from "@/lib/data/seed";
import { analyzeNetwork, DEFAULT_SCENARIO, scopeToPersona } from "@/lib/engine/analyze";
import { buildRoutes, getRoute } from "@/lib/engine/network";
import { constraintFailure } from "@/lib/engine/redistribution";

describe("seeded Tumakuru dataset", () => {
  const ds = buildTumakuruDataset();
  it("is deterministic and realistically sized", () => {
    expect(buildTumakuruDataset()).toEqual(ds);
    expect(ds.facilities).toHaveLength(6);
    expect(ds.medicines.length).toBeGreaterThanOrEqual(12);
    expect(ds.consumption.every((c) => c.daily.length === HISTORY_DAYS)).toBe(true);
    expect(ds.asOfDate).toBe(AS_OF_DATE);
    expect(ds.batches.every((b) => b.quantity > 0)).toBe(true);
  });
  it("does not stock cold-chain medicines at a facility without cold chain (except the insulin story)", () => {
    const udg = ds.consumption.filter((c) => c.facilityId === "PHC-UDG").map((c) => c.medicineId);
    expect(udg).toContain("INS");
    expect(udg).not.toContain("ARV");
    expect(udg).not.toContain("OXY");
  });
  it("caches datasets", () => {
    expect(getDataset("tumakuru")).toBe(getDataset("tumakuru"));
  });
});

describe("analyzeNetwork on the district", () => {
  const ds = buildTumakuruDataset();
  const a = analyzeNetwork(ds, DEFAULT_SCENARIO);

  it("runs fast enough to recompute on every interaction", () => {
    const t0 = performance.now();
    analyzeNetwork(ds, DEFAULT_SCENARIO);
    expect(performance.now() - t0).toBeLessThan(1500);
  });
  it("flags the oxytocin emergency at PHC Kora and rescues Gubbi's short-dated stock", () => {
    expect(a.items.find((i) => i.key === "PHC-KRA:OXY")!.risk).toBe("critical");
    const t = a.transfers.find((x) => x.medicineId === "OXY" && x.toFacilityId === "PHC-KRA")!;
    expect(t.fromFacilityId).toBe("CHC-GBI");
    expect(t.wasteAvoidedUnits).toBeGreaterThan(0);
  });
  it("blocks insulin to a PHC without cold chain and raises an emergency indent", () => {
    expect(a.blockedTransfers.some((b) => b.medicineId === "INS" && b.toFacilityId === "PHC-UDG")).toBe(true);
    expect(a.procurement.find((p) => p.facilityId === "PHC-UDG" && p.medicineId === "INS")!.urgency).toBe(
      "emergency",
    );
  });
  it("routes rabies vaccine around the cold-box limit (DH too far, Gubbi in range)", () => {
    const t = a.transfers.find((x) => x.medicineId === "ARV" && x.toFacilityId === "CHC-TPT");
    expect(t?.fromFacilityId).toBe("CHC-GBI");
    expect(
      a.transfers.some(
        (x) => x.medicineId === "ARV" && x.fromFacilityId === "DH-TMK" && x.toFacilityId === "CHC-TPT",
      ),
    ).toBe(false);
    const route = getRoute(buildRoutes(ds), "DH-TMK", "CHC-TPT")!;
    const arv = ds.medicines.find((m) => m.id === "ARV")!;
    const fac = (id: string) => ds.facilities.find((f) => f.id === id)!;
    expect(constraintFailure(arv, fac("DH-TMK"), fac("CHC-TPT"), route, DEFAULT_SCENARIO)).toMatch(
      /hold time/,
    );
  });
  it("finds expired stock to dispose and computes KPIs", () => {
    expect(a.expiryActions.some((e) => e.kind === "dispose" && e.batch.medicineId === "AMX")).toBe(true);
    expect(a.kpis.stockouts7d).toBeGreaterThan(0);
    expect(a.kpis.unitsAtExpiryRisk).toBeGreaterThan(0);
    expect(a.kpis.wastageAvoidableInr).toBeGreaterThan(0);
    expect(a.kpis.wastageAvoidableInr).toBeLessThanOrEqual(a.kpis.valueAtExpiryRiskInr);
  });
  it("what-if: a demand surge and supplier delay make things worse", () => {
    const worse = analyzeNetwork(ds, { ...DEFAULT_SCENARIO, demandSurgePct: 50, supplierDelayDays: 10 });
    expect(worse.kpis.stockoutsHorizon).toBeGreaterThan(a.kpis.stockoutsHorizon);
    const ors = analyzeNetwork(ds, { ...DEFAULT_SCENARIO, demandSurgePct: 100, surgeMedicineId: "ORS" });
    const base = a.items.find((i) => i.key === "DH-TMK:ORS")!;
    expect(ors.items.find((i) => i.key === "DH-TMK:ORS")!.meanDaily).toBeCloseTo(base.meanDaily * 2, 6);
    expect(ors.items.find((i) => i.key === "DH-TMK:PCM")!.meanDaily).toBeCloseTo(
      a.items.find((i) => i.key === "DH-TMK:PCM")!.meanDaily,
      6,
    );
  });
  it("scopes everything to the pharmacist's facility", () => {
    const s = scopeToPersona(a, { role: "pharmacist", facilityId: "PHC-KRA" });
    expect(s.items.every((i) => i.facilityId === "PHC-KRA")).toBe(true);
    expect(s.transfers.every((t) => t.toFacilityId === "PHC-KRA" || t.fromFacilityId === "PHC-KRA")).toBe(
      true,
    );
    expect(s.procurement.every((p) => p.facilityId === "PHC-KRA")).toBe(true);
    expect(s.kpis.facilitiesAtRisk).toBeLessThanOrEqual(1);
    expect(scopeToPersona(a, { role: "district", facilityId: "x" })).toBe(a);
  });
});

describe("routes", () => {
  it("uses explicit routes symmetrically and estimates the rest", () => {
    const r = buildRoutes(buildExampleDataset());
    expect(getRoute(r, "B", "A")!.transitHours).toBe(0.9);
    const t = buildRoutes(buildTumakuruDataset());
    const dhTpt = getRoute(t, "DH-TMK", "CHC-TPT")!;
    expect(dhTpt.distanceKm).toBeGreaterThan(80);
    expect(dhTpt.transitHours).toBeGreaterThan(3);
    expect(getRoute(t, "DH-TMK", "DH-TMK")).toBeUndefined();
  });
});
