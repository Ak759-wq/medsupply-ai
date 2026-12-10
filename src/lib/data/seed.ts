import { addDays, mulberry32, weekday } from "@/lib/engine/util";
import { FACILITIES, MEDICINES } from "./catalog";
import type { Batch, ConsumptionSeries, Dataset, IncomingOrder } from "./types";

export const AS_OF_DATE = "2026-12-09";
export const HISTORY_DAYS = 90;

/** District-hospital base demand (units/day) at the start of the history window. */
const BASE_DH: Record<string, number> = {
  PCM: 900,
  AMX: 300,
  ORS: 60,
  ZNC: 70,
  MET: 500,
  INS: 6,
  OXY: 12,
  IFA: 700,
  SAL: 8,
  ART: 30,
  ARV: 10,
  AML: 400,
  CTX: 25,
  MGS: 3,
};
/** Demand change over the 90-day window (winter asthma, dog-bite season, NCD growth…). */
const TREND_90D: Record<string, number> = {
  PCM: 0.1,
  AMX: 0.05,
  ORS: -0.05,
  ZNC: -0.05,
  MET: 0.08,
  INS: 0.06,
  OXY: 0,
  IFA: 0.02,
  SAL: 0.3,
  ART: -0.15,
  ARV: 0.18,
  AML: 0.06,
  CTX: 0.04,
  MGS: 0,
};
/** Emergency / labour-room medicines have flat weekday patterns; OPD medicines dip on Sunday. */
const FLAT_WEEK = new Set(["OXY", "MGS", "ARV", "INS"]);
const OPD_WEEK = [0.55, 1.25, 1.1, 1.05, 1.05, 1.0, 0.95];
const FACILITY_SCALE: Record<string, number> = {
  "DH-TMK": 1,
  "CHC-GBI": 0.45,
  "CHC-TPT": 0.5,
  "PHC-KRA": 0.18,
  "PHC-HBR": 0.16,
  "PHC-UDG": 0.14,
};

interface LotSpec {
  /** Share of total stock in this lot. */
  share: number;
  /** Days until expiry from the as-of date (negative = already expired). */
  expiresIn: number;
}
interface Story {
  /** Days of cover the shelf stock represents at current demand. */
  coverDays: number;
  lots: LotSpec[];
  incoming?: { inDays: number; coverDays: number } | null;
  /** Extra demand multiplier for this item only. */
  demandScale?: number;
}

/**
 * Hand-written situations so every feature has something real to act on.
 * Keys are `${facilityId}:${medicineId}`; everything else is generated.
 */
const STORIES: Record<string, Story> = {
  // Maternal emergency: PHC Kora almost out of oxytocin; CHC Gubbi over-stocked with a short-dated lot.
  "PHC-KRA:OXY": { coverDays: 4, lots: [{ share: 1, expiresIn: 200 }], incoming: null, demandScale: 1.6 },
  "CHC-GBI:OXY": {
    coverDays: 120,
    lots: [
      { share: 0.45, expiresIn: 40 },
      { share: 0.55, expiresIn: 400 },
    ],
    incoming: null,
  },
  // Diarrhoea cluster at Hebbur; DH holds ORS that will expire before it can use it.
  "PHC-HBR:ORS": { coverDays: 5, lots: [{ share: 1, expiresIn: 300 }], incoming: null, demandScale: 1.5 },
  "DH-TMK:ORS": {
    coverDays: 140,
    lots: [
      { share: 0.4, expiresIn: 35 },
      { share: 0.6, expiresIn: 500 },
    ],
    incoming: null,
  },
  // Rabies vaccine: Tiptur nearly out. DH is too far for the cold box; Gubbi can help.
  "CHC-TPT:ARV": {
    coverDays: 3,
    lots: [{ share: 1, expiresIn: 250 }],
    incoming: { inDays: 18, coverDays: 30 },
  },
  "DH-TMK:ARV": { coverDays: 90, lots: [{ share: 1, expiresIn: 300 }], incoming: null },
  "CHC-GBI:ARV": { coverDays: 110, lots: [{ share: 1, expiresIn: 280 }], incoming: null },
  // Insulin at a PHC whose ILR is down: transfer is blocked → emergency procurement / referral.
  "PHC-UDG:INS": { coverDays: 2, lots: [{ share: 1, expiresIn: 150 }], incoming: null },
  // Winter asthma surge at DH; Gubbi has spare inhalers.
  "DH-TMK:SAL": { coverDays: 12, lots: [{ share: 1, expiresIn: 365 }], incoming: null },
  "CHC-GBI:SAL": {
    coverDays: 160,
    lots: [
      { share: 0.5, expiresIn: 60 },
      { share: 0.5, expiresIn: 420 },
    ],
    incoming: null,
  },
  // Expired amoxicillin still on the shelf at Gubbi.
  "CHC-GBI:AMX": {
    coverDays: 45,
    lots: [
      { share: 0.25, expiresIn: -5 },
      { share: 0.75, expiresIn: 330 },
    ],
    incoming: null,
  },
  // Metformin at Kora: delivery coming but after stock runs out.
  "PHC-KRA:MET": {
    coverDays: 9,
    lots: [{ share: 1, expiresIn: 400 }],
    incoming: { inDays: 12, coverDays: 45 },
  },
  // IFA at Tiptur: large short-dated lot.
  "CHC-TPT:IFA": {
    coverDays: 100,
    lots: [
      { share: 0.5, expiresIn: 25 },
      { share: 0.5, expiresIn: 360 },
    ],
    incoming: null,
  },
  // Antimalarial over-stock at DH after a quiet season → return / swap.
  "DH-TMK:ART": {
    coverDays: 200,
    lots: [
      { share: 0.6, expiresIn: 75 },
      { share: 0.4, expiresIn: 600 },
    ],
    incoming: null,
  },
  // Magnesium sulphate low at Urdigere (no cold chain needed → transfer possible).
  "PHC-UDG:MGS": { coverDays: 6, lots: [{ share: 1, expiresIn: 300 }], incoming: null, demandScale: 2 },
  "DH-TMK:MGS": { coverDays: 150, lots: [{ share: 1, expiresIn: 320 }], incoming: null },
  // Ceftriaxone at Hebbur: medium risk.
  "PHC-HBR:CTX": { coverDays: 20, lots: [{ share: 1, expiresIn: 250 }], incoming: null },
};

function gaussian(rand: () => number): number {
  const u = Math.max(rand(), 1e-12);
  const v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function poisson(rand: () => number, lambda: number): number {
  if (lambda <= 0) return 0;
  if (lambda > 30) return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * gaussian(rand)));
  const L = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= rand();
  } while (p > L);
  return k - 1;
}

/**
 * Build the simulated Tumakuru district dataset: 90 days of daily consumption per
 * facility × medicine (trend + weekday seasonality + Poisson/extra noise), stock lots
 * with expiry dates and pending supplier deliveries. Fully deterministic (seeded PRNG).
 */
export function buildTumakuruDataset(seed = 20261209): Dataset {
  const rand = mulberry32(seed);
  const startDate = addDays(AS_OF_DATE, -HISTORY_DAYS);
  const consumption: ConsumptionSeries[] = [];
  const batches: Batch[] = [];
  const incoming: IncomingOrder[] = [];
  let lotSeq = 1;

  for (const f of FACILITIES) {
    for (const m of MEDICINES) {
      const key = `${f.id}:${m.id}`;
      const story = STORIES[key];
      if (m.coldChain && !f.coldChain && !story) continue; // no cold chain → item not stocked
      const scale = (FACILITY_SCALE[f.id] ?? 0.2) * (0.85 + rand() * 0.3) * (story?.demandScale ?? 1);
      const base = (BASE_DH[m.id] ?? 10) * scale;
      const trend = TREND_90D[m.id] ?? 0;
      const daily: number[] = [];
      for (let d = 0; d < HISTORY_DAYS; d++) {
        const wk = FLAT_WEEK.has(m.id) ? 1 : OPD_WEEK[weekday(addDays(startDate, d))]!;
        // Demand scale stories ramp up over the final three weeks (an emerging outbreak).
        const ramp = story?.demandScale && d < HISTORY_DAYS - 21 ? 1 / story.demandScale : 1;
        const mu = base * (1 + (trend * d) / HISTORY_DAYS) * wk * ramp;
        const noisy = poisson(rand, mu) * (1 + 0.08 * gaussian(rand));
        daily.push(Math.max(0, Math.round(noisy)));
      }
      consumption.push({ facilityId: f.id, medicineId: m.id, startDate, daily });

      const currentMean = base * (1 + trend);
      const cover = story?.coverDays ?? 10 + Math.floor(rand() * 70);
      const total = Math.max(1, Math.round(currentMean * cover));
      const lots: LotSpec[] = story?.lots ?? randomLots(rand);
      lots.forEach((l, idx) => {
        const qty =
          idx === lots.length - 1
            ? total - lots.slice(0, -1).reduce((s, x) => s + Math.round(total * x.share), 0)
            : Math.round(total * l.share);
        if (qty <= 0) return;
        batches.push({
          id: `B${String(lotSeq).padStart(4, "0")}`,
          facilityId: f.id,
          medicineId: m.id,
          batchNo: `KS26-${m.id}-${String(lotSeq++).padStart(4, "0")}`,
          quantity: qty,
          expiryDate: addDays(AS_OF_DATE, l.expiresIn),
        });
      });
      const inc = story
        ? story.incoming
        : rand() < 0.35
          ? { inDays: 3 + Math.floor(rand() * 18), coverDays: 30 }
          : null;
      if (inc) {
        incoming.push({
          id: `PO-${f.id}-${m.id}`,
          facilityId: f.id,
          medicineId: m.id,
          quantity: Math.max(m.packSize, Math.round((currentMean * inc.coverDays) / m.packSize) * m.packSize),
          etaDate: addDays(AS_OF_DATE, inc.inDays),
          expiryDate: addDays(AS_OF_DATE, inc.inDays + 540),
        });
      }
    }
  }
  return {
    id: "tumakuru",
    name: "Tumakuru district (simulated)",
    district: "Tumakuru district",
    asOfDate: AS_OF_DATE,
    facilities: FACILITIES,
    medicines: MEDICINES,
    batches,
    incoming,
    consumption,
  };
}

function randomLots(rand: () => number): LotSpec[] {
  const n = 1 + Math.floor(rand() * 2);
  if (n === 1) return [{ share: 1, expiresIn: 150 + Math.floor(rand() * 450) }];
  return [
    { share: 0.4, expiresIn: 90 + Math.floor(rand() * 120) },
    { share: 0.6, expiresIn: 250 + Math.floor(rand() * 350) },
  ];
}
