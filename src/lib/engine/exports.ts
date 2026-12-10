import type { Dataset } from "@/lib/data/types";
import type { NetworkAnalysis } from "./analyze";
import { toCsv } from "./csv";

export const PROCUREMENT_CSV_HEADERS = [
  "facility_id",
  "facility",
  "medicine_id",
  "medicine",
  "strength",
  "order_qty",
  "packs",
  "pack_size",
  "unit_cost_inr",
  "cost_inr",
  "urgency",
  "order_up_to",
  "inventory_position",
  "reorder_point",
  "transfer_in",
  "transfer_out",
  "rationale",
] as const;

/** Procurement plan as CSV (only lines with something to order unless `includeCovered`). */
export function procurementToCsv(
  analysis: NetworkAnalysis,
  dataset: Dataset,
  includeCovered = false,
): string {
  const fac = new Map(dataset.facilities.map((f) => [f.id, f]));
  const med = new Map(dataset.medicines.map((m) => [m.id, m]));
  const rows = analysis.procurement
    .filter((p) => includeCovered || p.orderQty > 0)
    .map((p) => {
      const m = med.get(p.medicineId);
      return [
        p.facilityId,
        fac.get(p.facilityId)?.name ?? p.facilityId,
        p.medicineId,
        m?.name ?? p.medicineId,
        m?.strength ?? "",
        p.orderQty,
        p.packs,
        m?.packSize ?? 1,
        m?.unitCostInr ?? 0,
        p.costInr,
        p.urgency,
        p.orderUpTo,
        p.inventoryPosition,
        p.reorderPoint,
        p.plannedTransferIn,
        p.plannedTransferOut,
        p.rationale,
      ];
    });
  return toCsv(PROCUREMENT_CSV_HEADERS, rows);
}
