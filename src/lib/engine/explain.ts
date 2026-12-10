import type { Facility, Medicine } from "@/lib/data/types";
import type { RiskLevel } from "./inventory";
import type { ItemAnalysis } from "./item";
import type { ProcurementLine } from "./procurement";
import type { BlockedTransfer, TransferProposal } from "./redistribution";
import { formatDate, formatInr, round } from "./util";

export interface Insight {
  id: string;
  severity: RiskLevel;
  facilityId: string;
  medicineId: string;
  title: string;
  /** Why the shortage may occur (drivers, in plain language). */
  why: string[];
  /** Facilities affected by the issue or by the fix. */
  affected: string[];
  /** The single action that most reduces the risk. */
  action: string;
  /** Expected effect of that action. */
  impact: string;
  transferIds: string[];
}

interface ExplainCtx {
  item: ItemAnalysis;
  medicine: Medicine;
  facility: Facility;
  transfersIn: TransferProposal[];
  blocked: BlockedTransfer[];
  procurement: ProcurementLine | undefined;
  facilityName: (id: string) => string;
}

/**
 * Deterministic "why + what to do" explanation for one at-risk item. It is the
 * engine's own reasoning trail and the fallback when Gemini is unavailable.
 */
export function explainItem(ctx: ExplainCtx): Insight {
  const { item, medicine, facility, transfersIn, blocked, procurement, facilityName } = ctx;
  const why: string[] = [];
  const daily = round(item.meanDaily, 1);
  why.push(
    `${facility.name} holds ${item.onHand} ${medicine.unit}s and is forecast to use ${daily}/day, so stock lasts about ${item.daysOfCover ?? "∞"} days.`,
  );
  if (Math.abs(item.forecast.trendPct30d) >= 5) {
    why.push(
      `Demand is ${item.forecast.trendPct30d > 0 ? "rising" : "falling"} ${Math.abs(round(item.forecast.trendPct30d))}% per month (last 14 days averaged ${round(item.forecast.recentMean, 1)}/day).`,
    );
  }
  if (item.stockoutDay !== null && item.stockoutDay < item.leadTimeDays) {
    why.push(`A new supplier order takes ${item.leadTimeDays} days, longer than the remaining cover.`);
  }
  if (item.incomingQty > 0 && item.nextIncomingDate) {
    why.push(
      `Pending supply of ${item.incomingQty} arrives ${formatDate(item.nextIncomingDate)}${item.stockoutDay !== null ? ", too late or too little" : ""}.`,
    );
  } else {
    why.push("No supplier delivery is pending.");
  }
  if (item.expiryAtRisk > 0) why.push(`${item.expiryAtRisk} units on the shelf will expire before use.`);

  const affected = [facility.name, ...transfersIn.map((t) => facilityName(t.fromFacilityId))];
  let action: string;
  let impact: string;
  if (transfersIn.length > 0) {
    const qty = transfersIn.reduce((s, t) => s + t.quantity, 0);
    const after = transfersIn.at(-1)!.receiverStockoutAfter;
    action = `Approve transfer of ${qty} ${medicine.unit}s from ${transfersIn.map((t) => facilityName(t.fromFacilityId)).join(" + ")}.`;
    impact =
      after === null
        ? `Covers ${facility.name} for the full planning horizon${transfersIn.some((t) => t.wasteAvoidedUnits > 0) ? ` and rescues ${transfersIn.reduce((s, t) => s + t.wasteAvoidedUnits, 0)} units from expiry` : ""}.`
        : `Pushes the stockout from day ${item.stockoutDay} to day ${after}; ${procurement && procurement.orderQty > 0 ? `order ${procurement.orderQty} to close the gap` : "re-check next review"}.`;
  } else if (procurement && procurement.orderQty > 0) {
    const emergency = procurement.urgency === "emergency";
    action = `${emergency ? "Raise an emergency indent / local purchase" : "Order"} ${procurement.orderQty} ${medicine.unit}s (${formatInr(procurement.costInr)}).`;
    impact = emergency
      ? `Regular supply arrives too late (lead time ${item.leadTimeDays} d); emergency indent is the only way to avoid the gap.`
      : `Restores the position to ${procurement.orderUpTo} units, covering lead time + review with safety stock.`;
  } else {
    action = "Monitor at next review.";
    impact = "Current stock and pending supply cover the window.";
  }
  const block = blocked.find((b) => b.toFacilityId === facility.id && b.medicineId === medicine.id);
  if (block) why.push(`Constraint: ${block.reason}`);

  const when = item.stockoutDate
    ? `on ${formatDate(item.stockoutDate)} (day ${item.stockoutDay})`
    : "beyond the horizon";
  return {
    id: `IN-${item.key}`,
    severity: item.risk,
    facilityId: facility.id,
    medicineId: medicine.id,
    title: `${medicine.name} runs out at ${facility.name} ${when}`,
    why,
    affected: [...new Set(affected)],
    action,
    impact,
    transferIds: transfersIn.map((t) => t.id),
  };
}
