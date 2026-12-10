import type { Batch, Dataset, Facility, Medicine, Route, Scenario } from "@/lib/data/types";
import { RISK_ORDER, simulateFefo, type RiskLevel } from "./inventory";
import { demandOver, toLots, type ItemAnalysis } from "./item";
import { getRoute } from "./network";
import { daysBetween, round } from "./util";

/** Receiver must be able to use transferred stock this many days before it expires. */
export const SHELF_LIFE_MARGIN_DAYS = 3;
/** Never ship stock with less remaining shelf life than this on arrival. */
export const MIN_SHELF_LIFE_ON_ARRIVAL_DAYS = 7;
/**
 * A dedicated vehicle trip is not worth it for low-value stock unless the medicine is
 * Vital, the receiver is critical, or the transfer rescues stock from expiry.
 */
export const MIN_TRANSFER_VALUE_INR = 1000;

export interface TransferLot {
  batchId: string;
  batchNo: string;
  quantity: number;
  expiryDate: string;
}

export interface TransferProposal {
  id: string;
  medicineId: string;
  fromFacilityId: string;
  toFacilityId: string;
  quantity: number;
  lots: TransferLot[];
  distanceKm: number;
  transitHours: number;
  coldChain: boolean;
  /** Units the donor would otherwise have wasted (FEFO expiry risk) that are now used. */
  wasteAvoidedUnits: number;
  wasteAvoidedInr: number;
  valueInr: number;
  priority: RiskLevel;
  receiverStockoutBefore: number | null;
  receiverStockoutAfter: number | null;
  donorStockoutBefore: number | null;
  donorStockoutAfter: number | null;
  /** Constraint checks the proposal passed, in plain language. */
  checks: string[];
}

export interface BlockedTransfer {
  medicineId: string;
  toFacilityId: string;
  fromFacilityId: string | null;
  reason: string;
}

export interface RedistributionResult {
  proposals: TransferProposal[];
  blocked: BlockedTransfer[];
}

interface NeedEntry {
  item: ItemAnalysis;
  qty: number;
}

/** Planning window covered by stock before the next regular order arrives. */
export function coverWindowDays(item: ItemAnalysis, scenario: Scenario): number {
  return item.leadTimeDays + scenario.reviewPeriodDays;
}

/**
 * Units a facility needs to stay covered for the planning window:
 * demand(window) + safety stock − (usable on-hand − own expiry risk) − pending supply in window.
 */
export function shortfall(item: ItemAnalysis, scenario: Scenario): number {
  if (item.meanDaily <= 0 || item.risk === "low") return 0;
  const window = coverWindowDays(item, scenario);
  const usable = item.onHand - item.expiryAtRisk;
  return Math.max(0, Math.ceil(demandOver(item, window) + item.safetyStock - usable - item.incomingQty));
}

/**
 * Usable units above a facility's own window requirement (demand over lead time +
 * review period, plus safety stock). Units it would waste anyway are counted separately.
 */
export function surplusBeyondNeeds(item: ItemAnalysis, scenario: Scenario): number {
  if (item.risk !== "low") return 0;
  const own = demandOver(item, coverWindowDays(item, scenario)) + item.safetyStock;
  return Math.max(0, Math.floor(item.onHand - item.expiryAtRisk - own));
}

/**
 * Units a facility can give away without hurting itself: its surplus beyond its
 * own needs plus every unit it is projected to waste through expiry.
 */
export function transferable(item: ItemAnalysis, scenario: Scenario): number {
  return surplusBeyondNeeds(item, scenario) + item.expiryAtRisk;
}

interface DonorPool {
  /** Non-expiring surplus still available. */
  extraFree: number;
  /** Units per lot that would expire at the donor and can still be rescued. */
  rescueLeft: Map<string, number>;
  /** Physical units left per lot. */
  lotsLeft: Map<string, number>;
}

function poolFree(p: DonorPool | undefined): number {
  if (!p) return 0;
  let s = p.extraFree;
  for (const v of p.rescueLeft.values()) s += Math.max(0, v);
  return s;
}

interface Ctx {
  dataset: Dataset;
  items: Map<string, ItemAnalysis>;
  routes: Map<string, Route>;
  scenario: Scenario;
  batchesByItem: Map<string, Batch[]>;
}

/**
 * Greedy redistribution optimiser. Needs are served most-urgent first (risk, Vital
 * class, earliest stockout); each need draws from donors ranked by stock they would
 * waste (rescue first) and then by shortest transit. Constraints enforced:
 * donor keeps its own window requirement + safety stock, transit ≤ max hours,
 * cold-chain items only between facilities with working cold chain and within the
 * carrier hold time, and every shipped lot must be usable by the receiver before expiry.
 */
export function planRedistribution(ctx: Ctx): RedistributionResult {
  const { dataset, items, routes, scenario } = ctx;
  const facById = new Map(dataset.facilities.map((f) => [f.id, f]));
  const proposals: TransferProposal[] = [];
  const blocked: BlockedTransfer[] = [];

  for (const med of dataset.medicines) {
    const medItems = dataset.facilities
      .map((f) => items.get(`${f.id}:${med.id}`))
      .filter((x): x is ItemAnalysis => x !== undefined);
    const needs: NeedEntry[] = medItems
      .map((item) => ({ item, qty: shortfall(item, scenario) }))
      .filter((n) => n.qty > 0 && n.item.risk !== "low")
      .sort(
        (a, b) =>
          RISK_ORDER[a.item.risk] - RISK_ORDER[b.item.risk] ||
          (a.item.stockoutDay ?? 999) - (b.item.stockoutDay ?? 999),
      );
    if (needs.length === 0) continue;
    const pool = new Map<string, DonorPool>();
    for (const item of medItems) {
      const live = (ctx.batchesByItem.get(item.key) ?? []).filter(
        (b) => daysBetween(dataset.asOfDate, b.expiryDate) >= 0,
      );
      const rescueLeft = new Map(
        item.batches.filter((b) => b.status === "at-risk").map((b) => [b.batchId, b.projectedExpired]),
      );
      pool.set(item.facilityId, {
        extraFree: surplusBeyondNeeds(item, scenario),
        rescueLeft,
        lotsLeft: new Map(live.map((b) => [b.id, b.quantity])),
      });
    }

    for (const need of needs) {
      const receiver = facById.get(need.item.facilityId)!;
      if (med.coldChain && !receiver.coldChain) {
        blocked.push({
          medicineId: med.id,
          toFacilityId: receiver.id,
          fromFacilityId: null,
          reason: `${receiver.name} has no working cold chain, so ${med.name} cannot be stored there. Repair the ILR or refer patients to the nearest cold-chain point.`,
        });
        continue;
      }
      let remaining = need.qty;
      const donors = medItems
        .filter((d) => d.facilityId !== receiver.id && poolFree(pool.get(d.facilityId)) > 0)
        .filter((d) => d.risk === "low" || d.expiryAtRisk > 0)
        .map((d) => ({ d, route: getRoute(routes, d.facilityId, receiver.id)! }))
        .sort((a, b) => b.d.expiryAtRisk - a.d.expiryAtRisk || a.route.transitHours - b.route.transitHours);
      if (donors.length === 0) {
        blocked.push({
          medicineId: med.id,
          toFacilityId: receiver.id,
          fromFacilityId: null,
          reason: `No facility in ${dataset.district} holds surplus ${med.name}; covered by procurement instead.`,
        });
        continue;
      }
      for (const { d, route } of donors) {
        if (remaining <= 0) break;
        const donorFac = facById.get(d.facilityId)!;
        const fail = constraintFailure(med, donorFac, receiver, route, scenario);
        if (fail) {
          blocked.push({
            medicineId: med.id,
            toFacilityId: receiver.id,
            fromFacilityId: donorFac.id,
            reason: fail,
          });
          continue;
        }
        const proposal = buildProposal(ctx, med, d, need.item, route, remaining, pool.get(d.facilityId)!);
        if (typeof proposal === "string") {
          blocked.push({
            medicineId: med.id,
            toFacilityId: receiver.id,
            fromFacilityId: null,
            reason: proposal,
          });
          break; // every donor faces the same small need
        } else if (proposal) {
          proposals.push(proposal);
          remaining -= proposal.quantity;
        }
      }
    }
  }
  proposals.sort(
    (a, b) =>
      RISK_ORDER[a.priority] - RISK_ORDER[b.priority] ||
      (a.receiverStockoutBefore ?? 999) - (b.receiverStockoutBefore ?? 999),
  );
  return { proposals, blocked };
}

/** Returns a human-readable reason if a donor → receiver transfer is not allowed. */
export function constraintFailure(
  med: Medicine,
  donor: Facility,
  receiver: Facility,
  route: Route,
  scenario: Scenario,
): string | null {
  if (route.transitHours > scenario.maxTransitHours) {
    return `${donor.name} → ${receiver.name} is ${route.transitHours} h by road, above the ${scenario.maxTransitHours} h transfer limit.`;
  }
  if (med.coldChain) {
    if (!donor.coldChain) return `${donor.name} has no working cold chain for ${med.name}.`;
    if (route.transitHours > scenario.coldChainMaxHours) {
      return `${med.name} needs 2–8 °C; ${route.transitHours} h transit exceeds the ${scenario.coldChainMaxHours} h vaccine-carrier hold time.`;
    }
  }
  return null;
}

function buildProposal(
  ctx: Ctx,
  med: Medicine,
  donor: ItemAnalysis,
  receiver: ItemAnalysis,
  route: Route,
  wanted: number,
  pool: DonorPool,
): TransferProposal | string | null {
  const { dataset, scenario } = ctx;
  const transitDays = Math.ceil(route.transitHours / 24);
  const receiverDaily = Math.max(receiver.meanDaily, 1e-9);
  // Donor lots: first the units it would waste (earliest expiry), then longest-dated stock.
  const donorBatches = (ctx.batchesByItem.get(donor.key) ?? []).filter(
    (b) => (pool.lotsLeft.get(b.id) ?? 0) > 0,
  );
  const riskByBatch = new Map(donor.batches.map((b) => [b.batchId, b.projectedExpired]));
  const atRiskFirst = [...donorBatches]
    .filter((b) => (riskByBatch.get(b.id) ?? 0) > 0)
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
  const longest = [...donorBatches].sort((a, b) => b.expiryDate.localeCompare(a.expiryDate));

  const snapshot = { extraFree: pool.extraFree, rescueLeft: new Map(pool.rescueLeft) };
  let budget = wanted;
  let receiverLoad = Math.max(0, receiver.onHand - receiver.expiryAtRisk);
  const picked = new Map<string, TransferLot>();
  let wasteAvoided = 0;

  /** Move up to `cap` units of lot `b`, limited by what the receiver can use before expiry. */
  const take = (b: Batch, cap: number): number => {
    if (budget <= 0 || cap <= 0) return 0;
    const usableDays = daysBetween(dataset.asOfDate, b.expiryDate) - transitDays;
    if (usableDays < MIN_SHELF_LIFE_ON_ARRIVAL_DAYS) return 0;
    const receiverCanUse = Math.floor(receiverDaily * (usableDays - SHELF_LIFE_MARGIN_DAYS) - receiverLoad);
    const left = pool.lotsLeft.get(b.id) ?? 0;
    const q = Math.max(0, Math.min(budget, cap, left, receiverCanUse));
    if (q <= 0) return 0;
    const prev = picked.get(b.id);
    picked.set(b.id, {
      batchId: b.id,
      batchNo: b.batchNo,
      expiryDate: b.expiryDate,
      quantity: (prev?.quantity ?? 0) + q,
    });
    pool.lotsLeft.set(b.id, left - q);
    budget -= q;
    receiverLoad += q;
    return q;
  };
  for (const b of atRiskFirst) {
    const q = take(b, pool.rescueLeft.get(b.id) ?? 0);
    pool.rescueLeft.set(b.id, (pool.rescueLeft.get(b.id) ?? 0) - q);
    wasteAvoided += q;
  }
  for (const b of longest) {
    if (pool.extraFree <= 0 || budget <= 0) break;
    pool.extraFree -= take(b, pool.extraFree);
  }
  const restore = () => {
    for (const l of lots) pool.lotsLeft.set(l.batchId, (pool.lotsLeft.get(l.batchId) ?? 0) + l.quantity);
    pool.extraFree = snapshot.extraFree;
    pool.rescueLeft = snapshot.rescueLeft;
  };
  const lots = [...picked.values()].sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
  const quantity = lots.reduce((s, l) => s + l.quantity, 0);
  const minUseful = Math.max(5, Math.ceil(receiverDaily * 2));
  if (quantity < minUseful) {
    restore();
    return null;
  }
  const value = quantity * med.unitCostInr;
  if (
    value < MIN_TRANSFER_VALUE_INR &&
    med.ven !== "V" &&
    receiver.risk !== "critical" &&
    wasteAvoided === 0
  ) {
    restore();
    return `Only ₹${Math.round(value)} of ${med.name} would move — below the ₹${MIN_TRANSFER_VALUE_INR} minimum for a dedicated trip; covered by procurement instead.`;
  }

  // Verify impact by re-simulating both sides.
  const recvBatches = ctx.batchesByItem.get(receiver.key) ?? [];
  const recvIncoming = dataset.incoming.filter(
    (o) => o.facilityId === receiver.facilityId && o.medicineId === receiver.medicineId,
  );
  const recvLots = [
    ...toLots(recvBatches, recvIncoming, dataset.asOfDate, scenario.supplierDelayDays),
    ...lots.map((l) => ({
      id: `in-${l.batchId}`,
      quantity: l.quantity,
      expiryDay: daysBetween(dataset.asOfDate, l.expiryDate),
      arrivalDay: transitDays,
    })),
  ];
  const recvAfter = simulateFefo(recvLots, receiver.forecast.daily);
  const donorBatchesAll = ctx.batchesByItem.get(donor.key) ?? [];
  const donorIncoming = dataset.incoming.filter(
    (o) => o.facilityId === donor.facilityId && o.medicineId === donor.medicineId,
  );
  const sent = new Map(lots.map((l) => [l.batchId, l.quantity]));
  const donorLots = toLots(
    donorBatchesAll.map((b) => ({ ...b, quantity: b.quantity - (sent.get(b.id) ?? 0) })),
    donorIncoming,
    dataset.asOfDate,
    scenario.supplierDelayDays,
  );
  const donorAfter = simulateFefo(donorLots, donor.forecast.daily);
  const window = coverWindowDays(donor, scenario);
  if (
    donorAfter.stockoutDay !== null &&
    donorAfter.stockoutDay < Math.min(window, donor.stockoutDay ?? Infinity)
  ) {
    restore();
    return null;
  }

  const facName = (id: string) => dataset.facilities.find((f) => f.id === id)?.name ?? id;
  const shortestShelf = Math.min(...lots.map((l) => daysBetween(dataset.asOfDate, l.expiryDate)));
  const checks = [
    `${facName(donor.facilityId)} keeps ${Math.round(donor.onHand - quantity)} units, enough for its own ${window}-day window plus safety stock.`,
    `Road transit ${route.transitHours} h (${route.distanceKm} km) is within the ${scenario.maxTransitHours} h limit.`,
    `Shortest-dated lot has ${shortestShelf} days of shelf life; ${facName(receiver.facilityId)} uses ${round(receiver.meanDaily, 1)}/day so it is consumed before expiry.`,
  ];
  if (med.coldChain)
    checks.push(
      `Cold chain: both facilities have working 2–8 °C storage; transit within ${scenario.coldChainMaxHours} h carrier hold time.`,
    );

  return {
    id: `TR-${med.id}-${donor.facilityId}-${receiver.facilityId}`,
    medicineId: med.id,
    fromFacilityId: donor.facilityId,
    toFacilityId: receiver.facilityId,
    quantity,
    lots,
    distanceKm: route.distanceKm,
    transitHours: route.transitHours,
    coldChain: med.coldChain,
    wasteAvoidedUnits: Math.round(wasteAvoided),
    wasteAvoidedInr: round(wasteAvoided * med.unitCostInr),
    valueInr: round(quantity * med.unitCostInr),
    priority: receiver.risk,
    receiverStockoutBefore: receiver.stockoutDay,
    receiverStockoutAfter: recvAfter.stockoutDay,
    donorStockoutBefore: donor.stockoutDay,
    donorStockoutAfter: donorAfter.stockoutDay,
    checks,
  };
}
