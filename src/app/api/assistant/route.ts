import { answerQuestion } from "@/lib/ai/assistant";
import { buildGroundingContext, factIds } from "@/lib/ai/context";
import { ChatRequestSchema } from "@/lib/schemas";
import { runServerAnalysis } from "@/lib/server/analysis";
import { json, parseBody, rateLimit } from "@/lib/server/http";

/** "Ask MedSupply" chat endpoint, grounded only on the engine's computed facts. */
export async function POST(req: Request) {
  const limited = rateLimit(req);
  if (limited) return limited;
  const body = await parseBody(req, ChatRequestSchema);
  if (!body.ok) return body.response;
  const { dataset, scoped } = runServerAnalysis(body.data);
  const ctx = buildGroundingContext(scoped, dataset, body.data.persona);
  return json(await answerQuestion(body.data.question, body.data.history, ctx, factIds(ctx), dataset));
}
