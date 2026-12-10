import "server-only";
import { createHash } from "node:crypto";
import type { z } from "zod";
import { TtlCache } from "@/lib/server/cache";

export const DEFAULT_MODEL = "gemini-2.5-flash-lite";
export const FALLBACK_MODEL = "gemini-flash-latest";
export const GEMINI_TIMEOUT_MS = 12_000;
const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";

export type GeminiResult<T> =
  | { ok: true; data: T; model: string; cached: boolean }
  | { ok: false; reason: "no-key" | "http" | "timeout" | "invalid-output" | "blocked"; detail: string };

export interface GeminiRequest<T> {
  system: string;
  user: string;
  /** OpenAPI-subset schema passed as `responseSchema` (structured output). */
  responseSchema: Record<string, unknown>;
  /** Zod schema the parsed output must satisfy. */
  validator: z.ZodType<T>;
  maxOutputTokens?: number;
}

export interface GeminiDeps {
  fetchImpl?: typeof fetch;
  apiKey?: string;
  model?: string;
  timeoutMs?: number;
}

const cache = new TtlCache<unknown>(200, 10 * 60_000);

/** For tests. */
export function clearGeminiCache(): void {
  cache.clear();
}

/** Whether the server has a Gemini key configured (never exposes the key itself). */
export function geminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY);
}

/**
 * Call Gemini's generateContent with structured JSON output, a hard timeout, a 404
 * fallback model and zod validation of the result. Identical prompts are served from
 * an in-memory cache for 10 minutes. Never throws; failures return `{ ok: false }` so
 * callers fall back to the deterministic engine.
 */
export async function generateStructured<T>(
  req: GeminiRequest<T>,
  deps: GeminiDeps = {},
): Promise<GeminiResult<T>> {
  const apiKey = deps.apiKey ?? process.env.GEMINI_API_KEY;
  if (!apiKey) return { ok: false, reason: "no-key", detail: "GEMINI_API_KEY not set" };
  const primary = deps.model ?? process.env.GEMINI_MODEL ?? DEFAULT_MODEL;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const key = createHash("sha256").update(`${primary}\n${req.system}\n${req.user}`).digest("hex");
  const hit = cache.get(key);
  if (hit !== undefined) return { ok: true, data: hit as T, model: primary, cached: true };

  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: req.system }] },
    contents: [{ role: "user", parts: [{ text: req.user }] }],
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: req.maxOutputTokens ?? 1500,
      responseMimeType: "application/json",
      responseSchema: req.responseSchema,
    },
  });

  const models = primary === FALLBACK_MODEL ? [primary] : [primary, FALLBACK_MODEL];
  for (const model of models) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? GEMINI_TIMEOUT_MS);
    try {
      const res = await fetchImpl(`${ENDPOINT}/${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
        body,
        signal: controller.signal,
      });
      if (res.status === 404 && model !== FALLBACK_MODEL) continue; // model retired → fallback
      if (!res.ok) return { ok: false, reason: "http", detail: `Gemini HTTP ${res.status}` };
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> }; finishReason?: string }>;
        promptFeedback?: { blockReason?: string };
      };
      if (json.promptFeedback?.blockReason)
        return { ok: false, reason: "blocked", detail: json.promptFeedback.blockReason };
      const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        return { ok: false, reason: "invalid-output", detail: "Model did not return JSON" };
      }
      const valid = req.validator.safeParse(parsed);
      if (!valid.success)
        return { ok: false, reason: "invalid-output", detail: "Model output failed validation" };
      cache.set(key, valid.data);
      return { ok: true, data: valid.data, model, cached: false };
    } catch (e) {
      const aborted = e instanceof Error && e.name === "AbortError";
      return {
        ok: false,
        reason: aborted ? "timeout" : "http",
        detail: aborted ? "Gemini timed out" : "Gemini request failed",
      };
    } finally {
      clearTimeout(timer);
    }
  }
  return { ok: false, reason: "http", detail: "No Gemini model available" };
}
