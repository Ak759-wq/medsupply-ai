import type { Medicine, Scenario } from "@/lib/data/types";
import { demandOver, type ItemAnalysis } from "./item";
import type { TransferProposal } from "./redistribution";
import { round } from "./util";

export type ProcurementUrgency = "emergency" | "order-now" | "planned" | "none";

export interface ProcurementLine {
  facilityId: string;
  medicineId: string;
  /** Order quantity rounded up to whole packs. */
  orderQty: number;
  packs: number;
  costInr: number;
  urgency: ProcurementUrgency;
  /** demand over (lead time + review) + safety stock. */
  orderUpTo: number;
  /** usable on-hand + pending supply + inbound transfers − outbound transfers. */
  inventoryPosition: number;
  reorderPoint: number;
  plannedTransferIn: number;
  plannedTransferOut: number;
  rationale: string;
}

/**
 * Periodic-review order-up-to policy, net of planned transfers:
 *
 *   orderUpTo = Σ forecast(lead time + review period) + safety stock
 *   position  = (on-hand − expiry risk) + pending supply + transfers in − transfers out
 *   order     = ceil((orderUpTo − position) / pack) · pack, if position ≤ orderUpTo
 *
 * Urgency is "emergency" when the item still stocks out before a normal order could
 * arrive (local purchase / emergency indent), "order-now" when position ≤ reorder point.
 */
export function planProcurementLine(
  item: ItemAnalysis,
  medicine: Medicine,
  scenario: Scenario,
  transfers: readonly TransferProposal[],
  stockoutAfterTransfers: number | null,
): ProcurementLine {
  const window = item.leadTimeDays + scenario.reviewPeriodDays;
  const transferIn = transfers.filter(
    (t) => t.toFacilityId === item.facilityId && t.medicineId === item.medicineId,
  );
  const transferOut = transfers.filter(
    (t) => t.fromFacilityId === item.facilityId && t.medicineId === item.medicineId,
  );
  const plannedTransferIn = transferIn.reduce((s, t) => s + t.quantity, 0);
  // Rescued units would have expired anyway, so only non-rescue units reduce the donor's position.
  const plannedTransferOut = transferOut.reduce((s, t) => s + t.quantity - t.wasteAvoidedUnits, 0);
  const orderUpTo = Math.ceil(demandOver(item, window) + item.safetyStock);
  const inventoryPosition = Math.round(
    item.onHand - item.expiryAtRisk + item.incomingQty + plannedTransferIn - plannedTransferOut,
  );
  const gap = orderUpTo - inventoryPosition;
  const pack = Math.max(1, medicine.packSize);
  const orderQty = item.meanDaily > 0 && gap > 0 ? Math.ceil(gap / pack) * pack : 0;

  let urgency: ProcurementUrgency = "none";
  if (orderQty > 0) {
    if (stockoutAfterTransfers !== null && stockoutAfterTransfers < item.leadTimeDays) urgency = "emergency";
    else if (inventoryPosition <= item.reorderPoint) urgency = "order-now";
    else urgency = "planned";
  }
  const days = Math.round(window);
  const rationale =
    orderQty === 0
      ? `Position ${inventoryPosition} covers the ${days}-day window (${orderUpTo} incl. safety stock).`
      : `Needs ${orderUpTo} for ${days} days (lead time ${item.leadTimeDays} + review ${scenario.reviewPeriodDays}) incl. safety stock ${item.safetyStock}; position is ${inventoryPosition}${plannedTransferIn ? ` after ${plannedTransferIn} transferred in` : ""}.`;
  return {
    facilityId: item.facilityId,
    medicineId: item.medicineId,
    orderQty,
    packs: orderQty / pack,
    costInr: round(orderQty * medicine.unitCostInr),
    urgency,
    orderUpTo,
    inventoryPosition,
    reorderPoint: item.reorderPoint,
    plannedTransferIn,
    plannedTransferOut,
    rationale,
  };
}

/** Classic economic order quantity √(2DS/H) — reported for reference on annual volumes. */
export function economicOrderQuantity(
  annualDemand: number,
  orderCost: number,
  holdingCostPerUnit: number,
): number {
  if (annualDemand <= 0 || orderCost <= 0 || holdingCostPerUnit <= 0) return 0;
  return Math.sqrt((2 * annualDemand * orderCost) / holdingCostPerUnit);
}
