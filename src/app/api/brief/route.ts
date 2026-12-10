import { generateBrief } from "@/lib/ai/brief";
import { buildGroundingContext, factIds } from "@/lib/ai/context";
import { BriefRequestSchema } from "@/lib/schemas";
import { runServerAnalysis } from "@/lib/server/analysis";
import { json, parseBody, rateLimit } from "@/lib/server/http";

/** AI decision brief: Gemini over engine facts, deterministic brief as fallback. */
export async function POST(req: Request) {
  const limited = rateLimit(req);
  if (limited) return limited;
  const body = await parseBody(req, BriefRequestSchema);
  if (!body.ok) return body.response;
  const { dataset, scoped } = runServerAnalysis(body.data);
  const ctx = buildGroundingContext(scoped, dataset, body.data.persona, body.data.focus);
  return json(await generateBrief(ctx, factIds(ctx)));
}
