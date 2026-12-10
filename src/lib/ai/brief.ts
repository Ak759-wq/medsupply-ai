import { z } from "zod";
import type { GroundingContext } from "./context";
import { generateStructured, type GeminiDeps } from "./gemini";

export const BriefSchema = z.object({
  headline: z.string().min(1).max(200),
  situation: z.string().max(700),
  drivers: z.array(z.string().max(280)).max(5),
  actions: z
    .array(
      z.object({
        title: z.string().max(160),
        detail: z.string().max(360),
        impact: z.string().max(240),
        priority: z.enum(["now", "this week", "next review"]),
        factId: z.string().max(80),
      }),
    )
    .max(5),
  watchouts: z.array(z.string().max(240)).max(3),
});
export type Brief = z.infer<typeof BriefSchema>;

export interface BriefResponse {
  brief: Brief;
  source: "gemini" | "engine";
  model: string | null;
  note: string | null;
}

/** OpenAPI-subset schema for Gemini structured output (mirrors {@link BriefSchema}). */
export const BRIEF_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    headline: { type: "STRING" },
    situation: { type: "STRING" },
    drivers: { type: "ARRAY", items: { type: "STRING" } },
    actions: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          title: { type: "STRING" },
          detail: { type: "STRING" },
          impact: { type: "STRING" },
          priority: { type: "STRING", enum: ["now", "this week", "next review"] },
          factId: { type: "STRING" },
        },
        required: ["title", "detail", "impact", "priority", "factId"],
      },
    },
    watchouts: { type: "ARRAY", items: { type: "STRING" } },
  },
  required: ["headline", "situation", "drivers", "actions", "watchouts"],
};

export const BRIEF_SYSTEM = [
  "You are MedSupply AI, a decision-support analyst for public-health medicine supply in an Indian district.",
  "Write a short decision brief for the persona in CONTEXT.",
  "RULES: Use ONLY facts in the CONTEXT JSON. Never invent numbers, facilities, medicines or dates.",
  "Every action must cite the id of the fact it comes from in factId (e.g. 'R:PHC-KRA:OXY' or 'TR-...').",
  "Explain why each shortage may occur (demand trend, cover vs lead time, pending supply, constraints), which facilities are affected, and which action reduces the risk most.",
  "Prefer transfers that rescue expiring stock, then emergency indents for items that cannot wait for lead time, then routine orders.",
  "Transfers are proposals: authorised personnel must approve them. Data is simulated.",
  "Be concise, plain English, no markdown.",
].join("\n");

/**
 * Deterministic brief built from the same context — used when Gemini is not configured
 * or fails, so the feature is always usable.
 */
export function deterministicBrief(ctx: GroundingContext): Brief {
  const top = ctx.risks.slice(0, 3);
  const k = ctx.kpis;
  const scope = ctx.persona.facility ?? ctx.district;
  const actions: Brief["actions"] = [];
  for (const r of top) {
    const t = ctx.transfers.find(
      (x) => x.to === r.facility && String(r.medicine).startsWith(String(x.medicine)),
    );
    actions.push({
      title: String(r.engineAction ?? `Review ${r.medicine} at ${r.facility}`),
      detail: `${r.facility}: ${r.onHand} on hand, ~${r.forecastPerDay}/day, ${r.daysOfCover ?? "?"} days of cover vs ${r.leadTimeDays}-day lead time.`,
      impact: String(r.engineImpact ?? "Reduces stockout risk."),
      priority: r.risk === "critical" ? "now" : r.risk === "high" ? "this week" : "next review",
      factId: t ? String(t.id) : String(r.id),
    });
  }
  const exp = ctx.expiry[0];
  if (exp && actions.length < 5) {
    actions.push({
      title: `Act on ${exp.medicine} batch ${exp.batchNo} at ${exp.facility}`,
      detail: String(exp.detail),
      impact: `${exp.unitsAtRisk} units otherwise expire unused.`,
      priority: Number(exp.daysToExpiry) < 30 ? "now" : "this week",
      factId: String(exp.id),
    });
  }
  const drivers = top.map(
    (r) =>
      `${r.medicine} at ${r.facility}: ${r.daysOfCover ?? "?"} days of cover, lead time ${r.leadTimeDays} days${Number(r.trendPct30d) >= 5 ? `, demand up ${r.trendPct30d}%/month` : ""}.`,
  );
  const watchouts = ctx.blocked.slice(0, 2).map((b) => `${b.medicine} → ${b.to}: ${b.reason}`);
  return {
    headline:
      k.criticalItems && k.criticalItems > 0
        ? `${k.criticalItems} critical stockout risk${k.criticalItems === 1 ? "" : "s"} in ${scope}; ${k.stockouts7d} within 7 days`
        : `No critical stockouts predicted in ${scope}`,
    situation: `${k.facilitiesAtRisk} facility(ies) at high or critical risk, ${k.unitsAtExpiryRisk} units at expiry risk (₹${Math.round(k.valueAtExpiryRiskInr ?? 0).toLocaleString("en-IN")}), ${k.pendingTransfers} transfer proposal(s) awaiting approval.`,
    drivers,
    actions,
    watchouts,
  };
}

/** Gemini brief grounded on the context, with cited fact ids validated; engine brief as fallback. */
export async function generateBrief(
  ctx: GroundingContext,
  ids: Set<string>,
  deps?: GeminiDeps,
): Promise<BriefResponse> {
  const fallback = deterministicBrief(ctx);
  const res = await generateStructured(
    {
      system: BRIEF_SYSTEM,
      user: `CONTEXT (JSON, computed by the deterministic engine):\n${JSON.stringify(ctx)}\n\nWrite the brief.`,
      responseSchema: BRIEF_RESPONSE_SCHEMA,
      validator: BriefSchema,
    },
    deps,
  );
  if (!res.ok) {
    return {
      brief: fallback,
      source: "engine",
      model: null,
      note: res.reason === "no-key" ? null : res.detail,
    };
  }
  // Grounding check: drop actions that cite facts the engine never produced.
  const actions = res.data.actions.filter((a) => ids.has(a.factId));
  if (actions.length === 0 && res.data.actions.length > 0) {
    return {
      brief: fallback,
      source: "engine",
      model: null,
      note: "AI output cited unknown facts; showing engine brief.",
    };
  }
  return { brief: { ...res.data, actions }, source: "gemini", model: res.model, note: null };
}
