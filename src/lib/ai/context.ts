import type { Dataset, Persona } from "@/lib/data/types";
import type { NetworkAnalysis } from "@/lib/engine/analyze";
import { RISK_ORDER } from "@/lib/engine/inventory";
import { round } from "@/lib/engine/util";

export interface Focus {
  facilityId?: string;
  medicineId?: string;
}

/** Compact, id-tagged facts the AI layer is allowed to use. Nothing else reaches the model. */
export interface GroundingContext {
  district: string;
  asOfDate: string;
  persona: { role: string; facility: string | null };
  scenario: Record<string, number | string>;
  kpis: Record<string, number>;
  risks: Array<Record<string, string | number | null>>;
  transfers: Array<Record<string, string | number | null>>;
  blocked: Array<Record<string, string>>;
  procurement: Array<Record<string, string | number>>;
  expiry: Array<Record<string, string | number>>;
}

const LIMITS = { risks: 12, transfers: 10, blocked: 6, procurement: 10, expiry: 8 };

/**
 * Build the grounding context from the engine's computed analysis (already scoped to
 * the persona). Every fact carries an `id` the model must cite, so answers can be
 * checked against what the engine actually computed.
 */
export function buildGroundingContext(
  analysis: NetworkAnalysis,
  dataset: Dataset,
  persona: Persona,
  focus: Focus = {},
): GroundingContext {
  const fac = (id: string) => dataset.facilities.find((f) => f.id === id)?.name ?? id;
  const med = (id: string) => dataset.medicines.find((m) => m.id === id);
  const inFocus = (f: string, m: string) =>
    (!focus.facilityId || focus.facilityId === f) && (!focus.medicineId || focus.medicineId === m);

  const risks = analysis.items
    .filter((i) => i.risk !== "low" && inFocus(i.facilityId, i.medicineId))
    .sort(
      (a, b) => RISK_ORDER[a.risk] - RISK_ORDER[b.risk] || (a.stockoutDay ?? 999) - (b.stockoutDay ?? 999),
    )
    .slice(0, LIMITS.risks)
    .map((i) => {
      const insight = analysis.insights.find(
        (x) => x.facilityId === i.facilityId && x.medicineId === i.medicineId,
      );
      return {
        id: `R:${i.key}`,
        facility: fac(i.facilityId),
        medicine: `${med(i.medicineId)?.name ?? i.medicineId} ${med(i.medicineId)?.strength ?? ""}`.trim(),
        ven: med(i.medicineId)?.ven ?? "E",
        risk: i.risk,
        onHand: i.onHand,
        forecastPerDay: round(i.meanDaily, 1),
        trendPct30d: round(i.forecast.trendPct30d),
        daysOfCover: i.daysOfCover,
        stockoutDate: i.stockoutDate,
        leadTimeDays: i.leadTimeDays,
        incoming: i.incomingQty,
        engineAction: insight?.action ?? null,
        engineImpact: insight?.impact ?? null,
      };
    });

  const transfers = analysis.transfers
    .filter((t) => inFocus(t.toFacilityId, t.medicineId) || inFocus(t.fromFacilityId, t.medicineId))
    .slice(0, LIMITS.transfers)
    .map((t) => ({
      id: t.id,
      medicine: med(t.medicineId)?.name ?? t.medicineId,
      from: fac(t.fromFacilityId),
      to: fac(t.toFacilityId),
      quantity: t.quantity,
      transitHours: t.transitHours,
      wasteAvoidedUnits: t.wasteAvoidedUnits,
      receiverStockoutDayBefore: t.receiverStockoutBefore,
      receiverStockoutDayAfter: t.receiverStockoutAfter,
    }));

  const blocked = analysis.blockedTransfers
    .filter((b) => inFocus(b.toFacilityId, b.medicineId))
    .slice(0, LIMITS.blocked)
    .map((b, n) => ({
      id: `B:${n}`,
      medicine: med(b.medicineId)?.name ?? b.medicineId,
      to: fac(b.toFacilityId),
      reason: b.reason,
    }));

  const procurement = analysis.procurement
    .filter((p) => p.orderQty > 0 && inFocus(p.facilityId, p.medicineId))
    .sort((a, b) => urgencyRank(a.urgency) - urgencyRank(b.urgency) || b.costInr - a.costInr)
    .slice(0, LIMITS.procurement)
    .map((p) => ({
      id: `P:${p.facilityId}:${p.medicineId}`,
      facility: fac(p.facilityId),
      medicine: med(p.medicineId)?.name ?? p.medicineId,
      orderQty: p.orderQty,
      costInr: p.costInr,
      urgency: p.urgency,
    }));

  const expiry = analysis.expiryActions
    .filter((e) => e.kind !== "monitor" && inFocus(e.batch.facilityId, e.batch.medicineId))
    .slice(0, LIMITS.expiry)
    .map((e) => ({
      id: `E:${e.batch.batchId}`,
      facility: fac(e.batch.facilityId),
      medicine: med(e.batch.medicineId)?.name ?? e.batch.medicineId,
      batchNo: e.batch.batchNo,
      daysToExpiry: e.batch.daysToExpiry,
      unitsAtRisk: e.batch.projectedExpired,
      action: e.kind,
      detail: e.text,
    }));

  const s = analysis.scenario;
  return {
    district: dataset.district,
    asOfDate: analysis.asOfDate,
    persona: {
      role: persona.role === "district" ? "District supply officer" : "Facility pharmacist",
      facility: persona.role === "pharmacist" ? fac(persona.facilityId) : null,
    },
    scenario: {
      demandSurgePct: s.demandSurgePct,
      surgeMedicine: s.surgeMedicineId,
      surgeFacility: s.surgeFacilityId,
      supplierDelayDays: s.supplierDelayDays,
      serviceLevel: s.serviceLevel,
      maxTransitHours: s.maxTransitHours,
    },
    kpis: { ...analysis.kpis },
    risks,
    transfers,
    blocked,
    procurement,
    expiry,
  };
}

function urgencyRank(u: string): number {
  return u === "emergency" ? 0 : u === "order-now" ? 1 : u === "planned" ? 2 : 3;
}

/** All fact ids present in a context (used to validate the model's citations). */
export function factIds(ctx: GroundingContext): Set<string> {
  const ids = new Set<string>(["KPI"]);
  for (const list of [ctx.risks, ctx.transfers, ctx.blocked, ctx.procurement, ctx.expiry]) {
    for (const f of list) if (typeof f.id === "string") ids.add(f.id);
  }
  return ids;
}
