import { getDataset } from "@/lib/data";
import type { Dataset } from "@/lib/data/types";
import { analyzeNetwork, scopeToPersona, type NetworkAnalysis } from "@/lib/engine/analyze";
import type { AnalysisRequest } from "@/lib/schemas";
import { TtlCache } from "./cache";

const memo = new TtlCache<{ dataset: Dataset; full: NetworkAnalysis }>(50, 5 * 60_000);

export interface ServerAnalysis {
  dataset: Dataset;
  full: NetworkAnalysis;
  scoped: NetworkAnalysis;
}

/**
 * Recompute the analysis on the server from validated inputs only (dataset id,
 * scenario, rejected transfers, optional imported stock). Results are memoised so
 * repeated assistant questions don't redo the pipeline.
 */
export function runServerAnalysis(req: AnalysisRequest): ServerAnalysis {
  const key = JSON.stringify([
    req.datasetId,
    req.scenario,
    [...req.rejectedTransferIds].sort(),
    req.batchesOverride ?? null,
  ]);
  let hit = memo.get(key);
  if (!hit) {
    const base = getDataset(req.datasetId);
    const dataset: Dataset = req.batchesOverride ? { ...base, batches: req.batchesOverride } : base;
    hit = {
      dataset,
      full: analyzeNetwork(dataset, req.scenario, { rejectedTransferIds: req.rejectedTransferIds }),
    };
    memo.set(key, hit);
  }
  return { ...hit, scoped: scopeToPersona(hit.full, req.persona) };
}
