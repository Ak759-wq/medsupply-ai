import type { Batch, Dataset, Persona, Scenario } from "@/lib/data/types";
import { recommendExpiryActions, type ExpiryAction } from "./expiry";
import { explainItem, type Insight } from "./explain";
import { RISK_ORDER } from "./inventory";
import { analyzeItem, type ItemAnalysis } from "./item";
import { buildRoutes } from "./network";
import { planProcurementLine, type ProcurementLine } from "./procurement";
import { planRedistribution, type BlockedTransfer, type TransferProposal } from "./redistribution";
import { round, sum } from "./util";

export const DEFAULT_SCENARIO: Scenario = {
  demandSurgePct: 0,
  surgeMedicineId: "all",
  surgeFacilityId: "all",
  supplierDelayDays: 0,
  serviceLevel: 0.95,
  maxTransitHours: 4,
  coldChainMaxHours: 3,
  reviewPeriodDays: 14,
  horizonDays: 60,
};

export interface Kpis {
  facilitiesAtRisk: number;
  stockouts7d: number;
  stockoutsHorizon: number;
  criticalItems: number;
  unitsAtExpiryRisk: number;
  valueAtExpiryRiskInr: number;
  /** ₹ of near-expiry stock the plan keeps from being wasted (transfers + returns/swaps). */
  wastageAvoidableInr: number;
  expiredOnShelfUnits: number;
  procurementCostInr: number;
  pendingTransfers: number;
}

export interface NetworkAnalysis {
  datasetId: string;
  asOfDate: string;
  scenario: Scenario;
  items: ItemAnalysis[];
  transfers: TransferProposal[];
  blockedTransfers: BlockedTransfer[];
  procurement: ProcurementLine[];
  expiryActions: ExpiryAction[];
  insights: Insight[];
  kpis: Kpis;
}

export interface AnalyzeOptions {
  /** Transfer proposals rejected by the district officer are not netted into procurement. */
  rejectedTransferIds?: readonly string[];
}

/**
 * Run the full decision pipeline on a dataset:
 * forecast → FEFO simulation → risk → redistribution → procurement → expiry actions → explanations.
 * Pure and deterministic: same inputs always give the same output.
 */
export function analyzeNetwork(
  dataset: Dataset,
  scenario: Scenario,
  options: AnalyzeOptions = {},
): NetworkAnalysis {
  const rejected = new Set(options.rejectedTransferIds ?? []);
  const medById = new Map(dataset.medicines.map((m) => [m.id, m]));
  const facById = new Map(dataset.facilities.map((f) => [f.id, f]));
  const facilityName = (id: string) => facById.get(id)?.name ?? id;

  const batchesByItem = new Map<string, Batch[]>();
  for (const b of dataset.batches) {
    const k = `${b.facilityId}:${b.medicineId}`;
    const list = batchesByItem.get(k);
    if (list) list.push(b);
    else batchesByItem.set(k, [b]);
  }
  const seriesByItem = new Map(dataset.consumption.map((c) => [`${c.facilityId}:${c.medicineId}`, c]));

  const items: ItemAnalysis[] = [];
  for (const facility of dataset.facilities) {
    for (const medicine of dataset.medicines) {
      const key = `${facility.id}:${medicine.id}`;
      const series = seriesByItem.get(key);
      const batches = batchesByItem.get(key) ?? [];
      const incoming = dataset.incoming.filter(
        (o) => o.facilityId === facility.id && o.medicineId === medicine.id,
      );
      if (!series && batches.length === 0 && incoming.length === 0) continue;
      items.push(
        analyzeItem({ facility, medicine, series, batches, incoming, asOfDate: dataset.asOfDate, scenario }),
      );
    }
  }
  const itemMap = new Map(items.map((i) => [i.key, i]));
  const routes = buildRoutes(dataset);
  const { proposals, blocked } = planRedistribution({
    dataset,
    items: itemMap,
    routes,
    scenario,
    batchesByItem,
  });
  const active = proposals.filter((p) => !rejected.has(p.id));

  const procurement: ProcurementLine[] = items.map((item) => {
    const inbound = active.filter(
      (t) => t.toFacilityId === item.facilityId && t.medicineId === item.medicineId,
    );
    const after = inbound.length > 0 ? inbound.at(-1)!.receiverStockoutAfter : item.stockoutDay;
    return planProcurementLine(item, medById.get(item.medicineId)!, scenario, active, after);
  });
  const procByKey = new Map(procurement.map((p) => [`${p.facilityId}:${p.medicineId}`, p]));

  const expiryActions = recommendExpiryActions(
    items.flatMap((i) => i.batches),
    active,
    facilityName,
  );

  const insights = items
    .filter((i) => i.risk !== "low")
    .sort(
      (a, b) => RISK_ORDER[a.risk] - RISK_ORDER[b.risk] || (a.stockoutDay ?? 999) - (b.stockoutDay ?? 999),
    )
    .map((item) =>
      explainItem({
        item,
        medicine: medById.get(item.medicineId)!,
        facility: facById.get(item.facilityId)!,
        transfersIn: active.filter(
          (t) => t.toFacilityId === item.facilityId && t.medicineId === item.medicineId,
        ),
        blocked,
        procurement: procByKey.get(item.key),
        facilityName,
      }),
    );

  const atRiskFacilities = new Set(
    items.filter((i) => i.risk === "critical" || i.risk === "high").map((i) => i.facilityId),
  );
  const avoidable =
    sum(active.map((t) => t.wasteAvoidedInr)) +
    sum(
      expiryActions
        .filter((a) => a.kind === "return-swap")
        .map((a) => a.unitsSaved * (medById.get(a.batch.medicineId)?.unitCostInr ?? 0)),
    );
  const kpis: Kpis = {
    facilitiesAtRisk: atRiskFacilities.size,
    stockouts7d: items.filter((i) => i.stockoutDay !== null && i.stockoutDay <= 7).length,
    stockoutsHorizon: items.filter((i) => i.stockoutDay !== null).length,
    criticalItems: items.filter((i) => i.risk === "critical").length,
    unitsAtExpiryRisk: sum(items.map((i) => i.expiryAtRisk)),
    valueAtExpiryRiskInr: round(sum(items.map((i) => i.expiryAtRiskInr))),
    wastageAvoidableInr: round(avoidable),
    expiredOnShelfUnits: sum(items.map((i) => i.expiredOnShelf)),
    procurementCostInr: round(sum(procurement.map((p) => p.costInr))),
    pendingTransfers: active.length,
  };

  return {
    datasetId: dataset.id,
    asOfDate: dataset.asOfDate,
    scenario,
    items,
    transfers: proposals,
    blockedTransfers: blocked,
    procurement,
    expiryActions,
    insights,
    kpis,
  };
}

/**
 * Narrow an analysis to what a persona works with. The district officer sees the whole
 * network; a facility pharmacist sees their facility plus transfers touching it.
 */
export function scopeToPersona(a: NetworkAnalysis, persona: Persona): NetworkAnalysis {
  if (persona.role === "district") return a;
  const f = persona.facilityId;
  const items = a.items.filter((i) => i.facilityId === f);
  return {
    ...a,
    items,
    transfers: a.transfers.filter((t) => t.fromFacilityId === f || t.toFacilityId === f),
    blockedTransfers: a.blockedTransfers.filter((t) => t.toFacilityId === f || t.fromFacilityId === f),
    procurement: a.procurement.filter((p) => p.facilityId === f),
    expiryActions: a.expiryActions.filter((e) => e.batch.facilityId === f),
    insights: a.insights.filter((i) => i.facilityId === f),
    kpis: {
      ...a.kpis,
      facilitiesAtRisk: items.some((i) => i.risk === "critical" || i.risk === "high") ? 1 : 0,
      stockouts7d: items.filter((i) => i.stockoutDay !== null && i.stockoutDay <= 7).length,
      stockoutsHorizon: items.filter((i) => i.stockoutDay !== null).length,
      criticalItems: items.filter((i) => i.risk === "critical").length,
      unitsAtExpiryRisk: sum(items.map((i) => i.expiryAtRisk)),
      valueAtExpiryRiskInr: round(sum(items.map((i) => i.expiryAtRiskInr))),
      expiredOnShelfUnits: sum(items.map((i) => i.expiredOnShelf)),
      procurementCostInr: round(sum(a.procurement.filter((p) => p.facilityId === f).map((p) => p.costInr))),
      pendingTransfers: a.transfers.filter((t) => t.fromFacilityId === f || t.toFacilityId === f).length,
      wastageAvoidableInr: round(
        sum(a.transfers.filter((t) => t.fromFacilityId === f).map((t) => t.wasteAvoidedInr)) +
          sum(
            a.expiryActions
              .filter((e) => e.batch.facilityId === f && e.kind === "return-swap")
              .map((e) => e.batch.valueAtRiskInr),
          ),
      ),
    },
  };
}
