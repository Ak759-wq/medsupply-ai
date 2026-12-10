import { addDays } from "@/lib/engine/util";
import type { Dataset, Medicine } from "./types";

/**
 * The worked example from the problem statement, made concrete:
 *
 *   Medicine X: A = 5,  B = 100, C = 20
 *   Medicine Y: A = 80, B = 10,  C = 15
 *   Medicine Z: A = 20, B = 15,  C = 120
 *
 * Daily use is constant (no noise) so the outcome is exact: Facility A runs out of X in
 * 4 days, Facility B holds X it cannot use before part of it expires, so the engine
 * proposes B → A.
 */
export const EXAMPLE_AS_OF = "2026-12-09";

const RATES: Record<string, Record<string, number>> = {
  X: { A: 1.25, B: 2, C: 2 },
  Y: { A: 2, B: 2.5, C: 1 },
  Z: { A: 1, B: 1, C: 2 },
};

const STOCK: Record<string, Record<string, Array<[number, number]>>> = {
  // [quantity, expires in days]
  X: {
    A: [[5, 300]],
    B: [
      [60, 20],
      [40, 300],
    ],
    C: [[20, 300]],
  },
  Y: { A: [[80, 300]], B: [[10, 300]], C: [[15, 300]] },
  Z: { A: [[20, 300]], B: [[15, 300]], C: [[120, 300]] },
};

const MEDS: Medicine[] = ["X", "Y", "Z"].map((id) => ({
  id,
  name: `Medicine ${id}`,
  strength: "unit dose",
  unit: "unit",
  category: "Example",
  ven: "E",
  coldChain: false,
  unitCostInr: 100,
  leadTimeDays: 14,
  packSize: 1,
}));

export function buildExampleDataset(): Dataset {
  const history = 56;
  const startDate = addDays(EXAMPLE_AS_OF, -history);
  const facilities = (["A", "B", "C"] as const).map((id, i) => ({
    id,
    name: `Facility ${id}`,
    type: "PHC" as const,
    block: "Example",
    lat: 13.3 + i * 0.05,
    lng: 77.1 + i * 0.05,
    coldChain: true,
  }));
  let n = 1;
  return {
    id: "example",
    name: "Problem-statement example (A/B/C)",
    district: "Example district",
    asOfDate: EXAMPLE_AS_OF,
    facilities,
    medicines: MEDS,
    batches: MEDS.flatMap((m) =>
      facilities.flatMap((f) =>
        (STOCK[m.id]?.[f.id] ?? []).map(([quantity, days]) => ({
          id: `E${n}`,
          facilityId: f.id,
          medicineId: m.id,
          batchNo: `EX-${m.id}${f.id}-${n++}`,
          quantity,
          expiryDate: addDays(EXAMPLE_AS_OF, days),
        })),
      ),
    ),
    incoming: [],
    consumption: MEDS.flatMap((m) =>
      facilities.map((f) => ({
        facilityId: f.id,
        medicineId: m.id,
        startDate,
        daily: Array.from({ length: history }, () => RATES[m.id]?.[f.id] ?? 0),
      })),
    ),
    routes: [
      { from: "A", to: "B", distanceKm: 18, transitHours: 0.9 },
      { from: "A", to: "C", distanceKm: 25, transitHours: 1.2 },
      { from: "B", to: "C", distanceKm: 30, transitHours: 1.4 },
    ],
  };
}
