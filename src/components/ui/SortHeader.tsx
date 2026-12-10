"use client";

export type SortDir = "ascending" | "descending";

/** Column header whose sort is a real button, announced through aria-sort. */
export function SortHeader<K extends string>({
  label,
  column,
  sortKey,
  dir,
  onSort,
}: {
  label: string;
  column: K;
  sortKey: K;
  dir: SortDir;
  onSort: (k: K) => void;
}) {
  const active = column === sortKey;
  return (
    <th scope="col" aria-sort={active ? dir : "none"}>
      <button
        type="button"
        className="inline-flex min-h-10 items-center gap-1 font-medium"
        onClick={() => onSort(column)}
      >
        {label}
        <span aria-hidden="true" className="t-code text-muted">
          {active ? (dir === "ascending" ? "▲" : "▼") : "↕"}
        </span>
      </button>
    </th>
  );
}

/** Small hook-free helper to toggle sort state. */
export function nextSort<K>(current: { key: K; dir: SortDir }, k: K): { key: K; dir: SortDir } {
  return current.key === k
    ? { key: k, dir: current.dir === "ascending" ? "descending" : "ascending" }
    : { key: k, dir: "ascending" };
}
