import { buildExampleDataset } from "./example";
import { buildTumakuruDataset } from "./seed";
import type { Dataset } from "./types";

export const DATASET_IDS = ["tumakuru", "example"] as const;
export type DatasetId = (typeof DATASET_IDS)[number];

const cache = new Map<DatasetId, Dataset>();

/** Seeded datasets are generated once per process and reused (they are immutable). */
export function getDataset(id: DatasetId): Dataset {
  let d = cache.get(id);
  if (!d) {
    d = id === "example" ? buildExampleDataset() : buildTumakuruDataset();
    cache.set(id, d);
  }
  return d;
}

export const DATASET_LABELS: Record<DatasetId, string> = {
  tumakuru: "Tumakuru district (simulated)",
  example: "Problem-statement example (A/B/C)",
};
