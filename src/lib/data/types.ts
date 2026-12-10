/**
 * Domain types for MedSupply AI. Every value in the app is derived from a {@link Dataset}
 * (simulated inventory records) by the pure functions in `lib/engine`.
 */

/** Facility level in the Indian public health system. */
export type FacilityType = "DH" | "CHC" | "PHC";

/** NLEM / WHO VEN class: Vital, Essential, Non-essential. Drives service level. */
export type VenClass = "V" | "E" | "N";

export interface Facility {
  id: string;
  name: string;
  type: FacilityType;
  block: string;
  lat: number;
  lng: number;
  /** Has a working ice-lined refrigerator / cold room (2–8 °C). */
  coldChain: boolean;
}

export interface Medicine {
  id: string;
  name: string;
  strength: string;
  /** Dispensing unit, e.g. "tablet", "vial", "sachet". */
  unit: string;
  category: string;
  ven: VenClass;
  /** Needs 2–8 °C storage and transport. */
  coldChain: boolean;
  /** Unit cost in Indian rupees (simulated, indicative of state tender prices). */
  unitCostInr: number;
  /** Supplier (state warehouse) replenishment lead time in days. */
  leadTimeDays: number;
  /** Order quantities are rounded up to this pack size. */
  packSize: number;
}

export interface Batch {
  id: string;
  facilityId: string;
  medicineId: string;
  batchNo: string;
  quantity: number;
  /** ISO date (YYYY-MM-DD); stock is unusable after this day. */
  expiryDate: string;
}

export interface IncomingOrder {
  id: string;
  facilityId: string;
  medicineId: string;
  quantity: number;
  /** ISO date the supply is expected to arrive. */
  etaDate: string;
  /** Expiry of the incoming stock (ISO). */
  expiryDate: string;
}

export interface ConsumptionSeries {
  facilityId: string;
  medicineId: string;
  /** ISO date of `daily[0]`. The last element is the day before `asOfDate`. */
  startDate: string;
  daily: number[];
}

export interface Dataset {
  id: string;
  name: string;
  district: string;
  /** "Today" for the analysis (ISO date). */
  asOfDate: string;
  facilities: Facility[];
  medicines: Medicine[];
  batches: Batch[];
  incoming: IncomingOrder[];
  consumption: ConsumptionSeries[];
  /** Optional explicit road network; otherwise derived from coordinates. */
  routes?: Route[];
}

export interface Route {
  from: string;
  to: string;
  distanceKm: number;
  transitHours: number;
}

/** What-if levers. All analysis is recomputed from these. */
export interface Scenario {
  /** Extra demand in percent (e.g. 30 = +30 %) from an outbreak or campaign. */
  demandSurgePct: number;
  surgeMedicineId: string | "all";
  surgeFacilityId: string | "all";
  /** Days every pending supplier delivery slips, also added to lead time. */
  supplierDelayDays: number;
  /** Service level for Essential/Non-essential items; Vital items always use max(this, 0.99). */
  serviceLevel: number;
  /** Max road transit time allowed for an inter-facility transfer. */
  maxTransitHours: number;
  /** Max transit time for a cold-chain transfer (vaccine carrier hold time). */
  coldChainMaxHours: number;
  /** Periodic review interval for procurement. */
  reviewPeriodDays: number;
  /** Forecast and simulation horizon. */
  horizonDays: number;
}

export type Role = "district" | "pharmacist";

export interface Persona {
  role: Role;
  /** Facility the pharmacist works at (ignored for the district officer). */
  facilityId: string;
}
