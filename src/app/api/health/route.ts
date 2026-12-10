import { geminiConfigured } from "@/lib/ai/gemini";
import { json } from "@/lib/server/http";

export const dynamic = "force-dynamic";

/** Liveness/readiness probe for Cloud Run. Never reveals secrets, only whether AI is enabled. */
export function GET() {
  return json({
    status: "ok",
    service: "medsupply-ai",
    ai: geminiConfigured() ? "gemini" : "engine-only",
    time: new Date().toISOString(),
  });
}
