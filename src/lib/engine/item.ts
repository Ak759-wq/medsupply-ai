import type { Batch, ConsumptionSeries, Facility, IncomingOrder, Medicine, Scenario } from "@/lib/data/types";
import { forecastDemand, type ForecastResult } from "./forecast";
import {
  classifyRisk,
  effectiveServiceLevel,
  reorderPoint,
  safetyStock,
  simulateFefo,
  type RiskLevel,
  type SimLot,
} from "./inventory";
import { addDays, daysBetween, round, sum } from "./util";

/** Look-ahead for expiry-risk simulation (days). */
export const EXPIRY_HORIZON_DAYS = 180;

export type BatchStatus = "expired" | "at-risk" | "watch" | "ok";

export interface BatchRisk {
  batchId: string;
  batchNo: string;
  facilityId: string;
  medicineId: string;
  quantity: number;
  expiryDate: string;
  daysToExpiry: number;
  /** Units expected to expire before this facility can use them (FEFO simulation). */
  projectedExpired: number;
  valueAtRiskInr: number;
  status: BatchStatus;
}

export interface ItemAnalysis {
  key: string;
  facilityId: string;
  medicineId: string;
  /** Unexpired units on the shelf today. */
  onHand: number;
  /** Units already past expiry still on the shelf (need disposal). */
  expiredOnShelf: number;
  /** Units arriving within the horizon from pending supplier orders. */
  incomingQty: number;
  nextIncomingDate: string | null;
  forecast: ForecastResult;
  meanDaily: number;
  /** Days today's usable stock lasts with no new supply (null = no demand). */
  daysOfCover: number | null;
  /** First day (offset) demand cannot be met, including pending deliveries. */
  stockoutDay: number | null;
  stockoutDate: string | null;
  risk: RiskLevel;
  leadTimeDays: number;
  serviceLevel: number;
  safetyStock: number;
  reorderPoint: number;
  /** Units projected to expire unused within the horizon. */
  expiryAtRisk: number;
  expiryAtRiskInr: number;
  batches: BatchRisk[];
  /** Projected usable stock at the end of each day (for charts). */
  stockByDay: number[];
}

export interface ItemInputs {
  facility: Facility;
  medicine: Medicine;
  series: ConsumptionSeries | undefined;
  batches: Batch[];
  incoming: IncomingOrder[];
  asOfDate: string;
  scenario: Scenario;
}

/** Demand multiplier the what-if scenario applies to this facility × medicine. */
export function surgeMultiplier(scenario: Scenario, facilityId: string, medicineId: string): number {
  const facOk = scenario.surgeFacilityId === "all" || scenario.surgeFacilityId === facilityId;
  const medOk = scenario.surgeMedicineId === "all" || scenario.surgeMedicineId === medicineId;
  return facOk && medOk ? 1 + scenario.demandSurgePct / 100 : 1;
}

/** Convert batches and pending orders into simulator lots (supplier delay applied to ETAs). */
export function toLots(
  batches: Batch[],
  incoming: IncomingOrder[],
  asOfDate: string,
  delayDays: number,
): SimLot[] {
  return [
    ...batches.map((b) => ({
      id: b.id,
      quantity: b.quantity,
      expiryDay: daysBetween(asOfDate, b.expiryDate),
      arrivalDay: 0,
    })),
    ...incoming.map((o) => ({
      id: o.id,
      quantity: o.quantity,
      expiryDay: daysBetween(asOfDate, o.expiryDate),
      arrivalDay: Math.max(0, daysBetween(asOfDate, o.etaDate) + delayDays),
    })),
  ];
}

/**
 * Full analysis of one medicine at one facility: forecast, days of cover, predicted
 * stockout date and risk, safety stock / reorder point and FEFO expiry risk per batch.
 */
export function analyzeItem(input: ItemInputs): ItemAnalysis {
  const { facility, medicine, series, batches, incoming, asOfDate, scenario } = input;
  const horizon = scenario.horizonDays;
  const long = forecastDemand(
    series?.daily ?? [],
    series?.startDate ?? asOfDate,
    asOfDate,
    Math.max(horizon, EXPIRY_HORIZON_DAYS),
    { multiplier: surgeMultiplier(scenario, facility.id, medicine.id) },
  );
  const forecast: ForecastResult = {
    ...long,
    daily: long.daily.slice(0, horizon),
    lower: long.lower.slice(0, horizon),
    upper: long.upper.slice(0, horizon),
    meanDaily: long.daily.slice(0, horizon).reduce((a, b) => a + b, 0) / Math.max(1, horizon),
  };
  const leadTimeDays = medicine.leadTimeDays + scenario.supplierDelayDays;
  const lots = toLots(batches, incoming, asOfDate, scenario.supplierDelayDays);
  const shelfLots = lots.filter((l) => l.arrivalDay === 0 && !incoming.some((o) => o.id === l.id));
  const withSupply = simulateFefo(lots, forecast.daily);
  // Expiry risk looks further ahead than the stockout horizon: a lot expiring in
  // 4 months can already be identified as surplus today.
  const expirySim = simulateFefo(lots, long.daily);
  const shelfOnly = simulateFefo(shelfLots, forecast.daily);

  const onHand = sum(batches.filter((b) => daysBetween(asOfDate, b.expiryDate) >= 0).map((b) => b.quantity));
  const expiredOnShelf = sum(
    batches.filter((b) => daysBetween(asOfDate, b.expiryDate) < 0).map((b) => b.quantity),
  );
  const inHorizon = incoming.filter(
    (o) => daysBetween(asOfDate, o.etaDate) + scenario.supplierDelayDays < horizon,
  );
  const etas = inHorizon.map((o) => addDays(o.etaDate, scenario.supplierDelayDays)).sort();

  const meanDaily = forecast.meanDaily;
  let daysOfCover: number | null = null;
  if (meanDaily > 0) {
    daysOfCover =
      shelfOnly.stockoutDay ??
      Math.max(horizon, (onHand - shelfOnly.expiredTotal + expiredOnShelf) / meanDaily);
  }
  const serviceLevel = effectiveServiceLevel(scenario.serviceLevel, medicine.ven);
  const ss = safetyStock(forecast.sigma, leadTimeDays, serviceLevel);

  const batchRisks: BatchRisk[] = batches.map((b) => {
    const daysToExpiry = daysBetween(asOfDate, b.expiryDate);
    const projectedExpired = daysToExpiry < 0 ? b.quantity : (expirySim.expiredByLot[b.id] ?? 0);
    const status: BatchStatus =
      daysToExpiry < 0
        ? "expired"
        : projectedExpired >= 0.5
          ? "at-risk"
          : daysToExpiry <= 90
            ? "watch"
            : "ok";
    return {
      batchId: b.id,
      batchNo: b.batchNo,
      facilityId: b.facilityId,
      medicineId: b.medicineId,
      quantity: b.quantity,
      expiryDate: b.expiryDate,
      daysToExpiry,
      projectedExpired: Math.round(projectedExpired),
      valueAtRiskInr: round(Math.round(projectedExpired) * medicine.unitCostInr),
      status,
    };
  });
  const expiryAtRisk = sum(batchRisks.filter((b) => b.status === "at-risk").map((b) => b.projectedExpired));

  return {
    key: `${facility.id}:${medicine.id}`,
    facilityId: facility.id,
    medicineId: medicine.id,
    onHand,
    expiredOnShelf,
    incomingQty: sum(inHorizon.map((o) => o.quantity)),
    nextIncomingDate: etas[0] ?? null,
    forecast,
    meanDaily,
    daysOfCover: daysOfCover === null ? null : round(daysOfCover, 1),
    stockoutDay: withSupply.stockoutDay,
    stockoutDate: withSupply.stockoutDay === null ? null : addDays(asOfDate, withSupply.stockoutDay),
    risk:
      meanDaily > 0
        ? classifyRisk(withSupply.stockoutDay, leadTimeDays, scenario.reviewPeriodDays, medicine.ven)
        : "low",
    leadTimeDays,
    serviceLevel,
    safetyStock: Math.ceil(ss),
    reorderPoint: Math.ceil(reorderPoint(meanDaily, leadTimeDays, ss)),
    expiryAtRisk,
    expiryAtRiskInr: round(expiryAtRisk * medicine.unitCostInr),
    batches: batchRisks,
    stockByDay: withSupply.stockByDay,
  };
}

/** Expected demand over `days`, extending the forecast with its mean beyond the horizon. */
export function demandOver(item: ItemAnalysis, days: number): number {
  const d = item.forecast.daily;
  if (days <= d.length) return sum(d.slice(0, Math.max(0, Math.ceil(days))));
  return sum(d) + (days - d.length) * item.meanDaily;
}
