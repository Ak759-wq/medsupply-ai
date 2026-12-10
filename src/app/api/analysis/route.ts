import { AnalysisRequestSchema } from "@/lib/schemas";
import { runServerAnalysis } from "@/lib/server/analysis";
import { json, parseBody } from "@/lib/server/http";

/** Full deterministic analysis (scoped to the persona) for integrations and tests. */
export async function POST(req: Request) {
  const body = await parseBody(req, AnalysisRequestSchema);
  if (!body.ok) return body.response;
  const { scoped } = runServerAnalysis(body.data);
  return json(scoped);
}
