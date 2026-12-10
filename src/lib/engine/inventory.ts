import { normalQuantile } from "./util";

/** A stock lot as the simulator sees it: days are offsets from the as-of date. */
export interface SimLot {
  id: string;
  quantity: number;
  /** Last usable day offset (expiry date − as-of date). Negative = already expired. */
  expiryDay: number;
  /** Day offset the lot becomes available (0 for stock on hand). */
  arrivalDay: number;
}

export interface SimulationResult {
  /** First day offset on which demand could not be fully met, or null if never within the horizon. */
  stockoutDay: number | null;
  /** Demand not met over the horizon (units). */
  unmetDemand: number;
  /** Units of each lot that expire before they are consumed (keyed by lot id). */
  expiredByLot: Record<string, number>;
  /** Units that expire within the horizon. */
  expiredTotal: number;
  /** Usable stock at the end of each day. */
  stockByDay: number[];
}

const EPS = 1e-6;

/**
 * Day-by-day inventory simulation with FEFO (first-expiry-first-out) issuing.
 * Each day: arrivals are received, demand is issued from the earliest-expiring usable
 * lots, then any lot whose expiry day is today expires (its remainder becomes waste).
 * Lots already past expiry at day 0 are counted as expired immediately.
 *
 * @param lots Stock on hand and scheduled arrivals.
 * @param demand Expected demand per day (index = day offset).
 */
export function simulateFefo(lots: readonly SimLot[], demand: readonly number[]): SimulationResult {
  const state = lots
    .map((l) => ({ ...l, remaining: Math.max(0, l.quantity) }))
    .sort((a, b) => a.expiryDay - b.expiryDay || a.arrivalDay - b.arrivalDay);
  const expiredByLot: Record<string, number> = {};
  for (const l of state) expiredByLot[l.id] = 0;

  for (const l of state) {
    if (l.expiryDay < l.arrivalDay) {
      expiredByLot[l.id] = l.remaining;
      l.remaining = 0;
    }
  }

  let stockoutDay: number | null = null;
  let unmetDemand = 0;
  const stockByDay: number[] = [];
  for (let d = 0; d < demand.length; d++) {
    let need = Math.max(0, demand[d] ?? 0);
    for (const l of state) {
      if (need <= EPS) break;
      if (l.remaining <= EPS || l.arrivalDay > d || l.expiryDay < d) continue;
      const take = Math.min(l.remaining, need);
      l.remaining -= take;
      need -= take;
    }
    if (need > EPS) {
      unmetDemand += need;
      if (stockoutDay === null && need > 0.05 * Math.max(demand[d] ?? 0, 1e-9)) stockoutDay = d;
    }
    let left = 0;
    for (const l of state) {
      if (l.arrivalDay > d) continue;
      if (l.expiryDay === d && l.remaining > EPS) {
        expiredByLot[l.id] = (expiredByLot[l.id] ?? 0) + l.remaining;
        l.remaining = 0;
      }
      left += l.remaining;
    }
    stockByDay.push(left);
  }
  const expiredTotal = Object.values(expiredByLot).reduce((a, b) => a + b, 0);
  return { stockoutDay, unmetDemand, expiredByLot, expiredTotal, stockByDay };
}

/** Effective service level: Vital medicines are never planned below 99 %. */
export function effectiveServiceLevel(serviceLevel: number, ven: "V" | "E" | "N"): number {
  return ven === "V" ? Math.max(serviceLevel, 0.99) : serviceLevel;
}

/**
 * Safety stock for demand uncertainty over the lead time: SS = z · σ_daily · √L.
 * @param sigmaDaily Std-dev of daily demand.
 * @param leadTimeDays Replenishment lead time.
 * @param serviceLevel Cycle service level in (0.5, 1).
 */
export function safetyStock(sigmaDaily: number, leadTimeDays: number, serviceLevel: number): number {
  const z = normalQuantile(serviceLevel);
  return Math.max(0, z * sigmaDaily * Math.sqrt(Math.max(leadTimeDays, 0)));
}

/** Reorder point: expected demand over the lead time plus safety stock. */
export function reorderPoint(meanDaily: number, leadTimeDays: number, ss: number): number {
  return meanDaily * leadTimeDays + ss;
}

export type RiskLevel = "critical" | "high" | "medium" | "low";

/**
 * Classify stockout risk from the predicted stockout day.
 * - critical: out within 7 days, or a Vital medicine out before a new order could arrive
 * - high: out before a new order could arrive (stockout < lead time)
 * - medium: out before the next review cycle's order arrives
 * - low: covered for the planning window
 */
export function classifyRisk(
  stockoutDay: number | null,
  leadTimeDays: number,
  reviewPeriodDays: number,
  ven: "V" | "E" | "N",
): RiskLevel {
  if (stockoutDay === null) return "low";
  if (stockoutDay <= 7 || (ven === "V" && stockoutDay < leadTimeDays)) return "critical";
  if (stockoutDay < leadTimeDays) return "high";
  if (stockoutDay < leadTimeDays + reviewPeriodDays) return "medium";
  return "low";
}

export const RISK_ORDER: Record<RiskLevel, number> = { critical: 0, high: 1, medium: 2, low: 3 };
