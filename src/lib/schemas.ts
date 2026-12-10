import { z } from "zod";
import { DATASET_IDS } from "@/lib/data";
import { DEFAULT_SCENARIO } from "@/lib/engine/analyze";

const id = z
  .string()
  .trim()
  .min(1)
  .max(32)
  .regex(/^[A-Za-z0-9_-]+$/);

export const ScenarioSchema = z
  .object({
    demandSurgePct: z.number().min(-50).max(200),
    surgeMedicineId: z.union([z.literal("all"), id]),
    surgeFacilityId: z.union([z.literal("all"), id]),
    supplierDelayDays: z.number().int().min(0).max(60),
    serviceLevel: z.number().min(0.8).max(0.995),
    maxTransitHours: z.number().min(0.5).max(12),
    coldChainMaxHours: z.number().min(0.5).max(12),
    reviewPeriodDays: z.number().int().min(7).max(30),
    horizonDays: z.number().int().min(30).max(90),
  })
  .partial()
  .transform((s) => ({ ...DEFAULT_SCENARIO, ...s }));

export const PersonaSchema = z.object({
  role: z.enum(["district", "pharmacist"]),
  facilityId: id,
});

export const BatchSchema = z.object({
  id: id,
  facilityId: id,
  medicineId: id,
  batchNo: z.string().trim().min(1).max(40),
  quantity: z.number().int().min(0).max(10_000_000),
  expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const AnalysisRequestSchema = z.object({
  datasetId: z.enum(DATASET_IDS).default("tumakuru"),
  scenario: ScenarioSchema.default(DEFAULT_SCENARIO),
  persona: PersonaSchema.default({ role: "district", facilityId: "DH-TMK" }),
  rejectedTransferIds: z.array(z.string().max(80)).max(200).default([]),
  /** Stock imported from CSV replaces the seeded batches (validated, capped). */
  batchesOverride: z.array(BatchSchema).max(5000).optional(),
});

export const BriefRequestSchema = AnalysisRequestSchema.extend({
  focus: z.object({ facilityId: id.optional(), medicineId: id.optional() }).default({}),
});

export const ChatRequestSchema = AnalysisRequestSchema.extend({
  question: z.string().min(1).max(2000),
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(2000) }))
    .max(6)
    .default([]),
});

export const ImportRequestSchema = z.object({
  datasetId: z.enum(DATASET_IDS).default("tumakuru"),
  csv: z.string().max(512_000),
});

export type AnalysisRequest = z.infer<typeof AnalysisRequestSchema>;
export type BriefRequest = z.infer<typeof BriefRequestSchema>;
export type ChatRequest = z.infer<typeof ChatRequestSchema>;
