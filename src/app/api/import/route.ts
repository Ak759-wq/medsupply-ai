import { getDataset } from "@/lib/data";
import { parseInventoryCsv } from "@/lib/engine/csv";
import { ImportRequestSchema } from "@/lib/schemas";
import { json, parseBody } from "@/lib/server/http";

/** Validate an inventory CSV server-side and return clean batches plus per-line errors. */
export async function POST(req: Request) {
  const body = await parseBody(req, ImportRequestSchema);
  if (!body.ok) return body.response;
  const result = parseInventoryCsv(body.data.csv, getDataset(body.data.datasetId));
  return json(result, { status: result.batches.length === 0 && result.errors.length > 0 ? 422 : 200 });
}
