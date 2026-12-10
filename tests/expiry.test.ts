import { describe, expect, it } from "vitest";
import { recommendExpiryActions } from "@/lib/engine/expiry";
import type { BatchRisk } from "@/lib/engine/item";
import type { TransferProposal } from "@/lib/engine/redistribution";

const batch = (over: Partial<BatchRisk>): BatchRisk => ({
  batchId: "b1",
  batchNo: "N1",
  facilityId: "F",
  medicineId: "M",
  quantity: 100,
  expiryDate: "2027-01-01",
  daysToExpiry: 20,
  projectedExpired: 30,
  valueAtRiskInr: 300,
  status: "at-risk",
  ...over,
});
const name = (id: string) => `Fac ${id}`;

describe("recommendExpiryActions", () => {
  it("disposes expired stock", () => {
    const [a] = recommendExpiryActions([batch({ status: "expired", daysToExpiry: -3 })], [], name);
    expect(a!.kind).toBe("dispose");
    expect(a!.text).toMatch(/BMW Rules/);
  });
  it("links at-risk stock to the transfer that moves it", () => {
    const t = {
      id: "TR-1",
      toFacilityId: "G",
      lots: [{ batchId: "b1", batchNo: "N1", quantity: 30, expiryDate: "2027-01-01" }],
    } as unknown as TransferProposal;
    const [a] = recommendExpiryActions([batch({})], [t], name);
    expect(a!.kind).toBe("transfer");
    expect(a!.transferId).toBe("TR-1");
    expect(a!.unitsSaved).toBe(30);
    expect(a!.text).toContain("Fac G");
  });
  it("returns/swaps when there is time, otherwise use-first", () => {
    expect(recommendExpiryActions([batch({ daysToExpiry: 60 })], [], name)[0]!.kind).toBe("return-swap");
    expect(recommendExpiryActions([batch({ daysToExpiry: 10 })], [], name)[0]!.kind).toBe("use-first");
  });
  it("monitors near-expiry stock that will be used, ignores ok stock, and sorts by priority", () => {
    const out = recommendExpiryActions(
      [
        batch({ batchId: "w", status: "watch", projectedExpired: 0 }),
        batch({ batchId: "ok", status: "ok" }),
        batch({ batchId: "e", status: "expired", daysToExpiry: -1 }),
      ],
      [],
      name,
    );
    expect(out.map((a) => a.kind)).toEqual(["dispose", "monitor"]);
  });
});
