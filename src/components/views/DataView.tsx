"use client";

import { useId, useState } from "react";
import { useApp } from "@/components/state/AppState";
import { PageHeader, Section } from "@/components/ui/PageHeader";
import { DATASET_IDS, DATASET_LABELS, getDataset, type DatasetId } from "@/lib/data";
import type { Batch } from "@/lib/data/types";
import { inventoryToCsv, type CsvIssue } from "@/lib/engine/csv";
import { downloadText } from "./download";

export function DataView() {
  const { datasetId, setDatasetId, dataset, importBatches, clearImport, importedName } = useApp();
  const [csv, setCsv] = useState("");
  const [fileName, setFileName] = useState("pasted.csv");
  const [result, setResult] = useState<{ batches: Batch[]; errors: CsvIssue[]; rowCount: number } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const fileId = useId();
  const textId = useId();

  async function onFile(f: File | undefined) {
    if (!f) return;
    if (f.size > 512_000) {
      setMsg("That file is larger than 500 KB.");
      return;
    }
    setFileName(f.name.slice(0, 60));
    setCsv(await f.text());
    setResult(null);
  }

  async function validate() {
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch("/api/import", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ datasetId: "tumakuru", csv }),
      });
      const data = (await res.json()) as {
        batches: Batch[];
        errors: CsvIssue[];
        rowCount: number;
        error?: string;
      };
      if (data.error) throw new Error(data.error);
      setResult(data);
      setMsg(`${data.batches.length} valid row(s), ${data.errors.length} error(s).`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Validation failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader kicker="Bring your own stock" title="Data">
        Switch dataset, or import current stock from a CSV (validated on the server). Imported stock replaces
        the seeded batches for Tumakuru; consumption history stays simulated.
      </PageHeader>
      <Section title="Dataset" id="dataset">
        <fieldset className="flex flex-col gap-3">
          <legend className="sr-only">Choose dataset</legend>
          {DATASET_IDS.map((id) => (
            <label key={id} className="flex min-h-12 items-center gap-3">
              <input
                type="radio"
                name="dataset"
                className="h-6 w-6 accent-[#0443B5]"
                checked={datasetId === id}
                onChange={() => setDatasetId(id as DatasetId)}
              />
              <span>
                <span className="font-medium">{DATASET_LABELS[id as DatasetId]}</span>
                <span className="block text-base text-muted">
                  {getDataset(id as DatasetId).facilities.length} facilities ·{" "}
                  {getDataset(id as DatasetId).medicines.length} medicines
                  {id === "example"
                    ? " · the A/B/C worked example from the problem statement"
                    : " · 90 days of daily consumption"}
                </span>
              </span>
            </label>
          ))}
        </fieldset>
      </Section>

      <Section title="Import inventory CSV" id="import">
        <p className="text-base">
          Columns: <code className="t-code">facility_id, medicine_id, batch_no, quantity, expiry_date</code>{" "}
          (YYYY-MM-DD). Max 5,000 rows / 500 KB. Formula-like cells are neutralised on export.
        </p>
        <div className="flex flex-wrap gap-4">
          <button
            type="button"
            className="btn-secondary"
            onClick={() =>
              downloadText(
                "medsupply-stock-template.csv",
                inventoryToCsv(getDataset("tumakuru").batches),
                "text/csv",
              )
            }
          >
            Download current stock as template
          </button>
          {importedName ? (
            <button type="button" className="btn-danger" onClick={clearImport}>
              Remove imported stock ({importedName})
            </button>
          ) : null}
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor={fileId} className="t-label">
            Choose a CSV file
          </label>
          <input
            id={fileId}
            type="file"
            accept=".csv,text/csv"
            className="text-base"
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor={textId} className="t-label">
            …or paste CSV
          </label>
          <textarea
            id={textId}
            className="field font-mono"
            rows={6}
            value={csv}
            onChange={(e) => {
              setCsv(e.target.value);
              setFileName("pasted.csv");
              setResult(null);
            }}
          />
        </div>
        <div className="flex flex-wrap gap-4">
          <button
            type="button"
            className="btn-primary"
            disabled={busy || csv.trim() === ""}
            onClick={() => void validate()}
          >
            {busy ? "Validating…" : "Validate"}
          </button>
          {result && result.batches.length > 0 ? (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                importBatches(result.batches, fileName);
                setMsg(`Imported ${result.batches.length} batch rows. Every screen now uses this stock.`);
              }}
            >
              Use {result.batches.length} valid rows
            </button>
          ) : null}
        </div>
        <p aria-live="polite" className="text-base">
          {msg}
        </p>
        {result && result.errors.length ? (
          <div role="alert" className="card border-red p-4">
            <p className="t-label text-red">Rows with problems (skipped)</p>
            <ul className="mt-2 list-disc pl-6 text-base">
              {result.errors.slice(0, 20).map((e) => (
                <li key={`${e.line}-${e.message}`}>
                  Line {e.line}: {e.message}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </Section>

      <Section title="Reference: medicines and facilities" id="ref">
        <div className="table-wrap card" tabIndex={0} role="region" aria-label="Medicine catalogue">
          <table className="table">
            <caption className="sr-only">Medicine catalogue (NLEM 2022 items, simulated prices)</caption>
            <thead>
              <tr>
                <th scope="col">ID</th>
                <th scope="col">Medicine</th>
                <th scope="col">VEN</th>
                <th scope="col">Cold chain</th>
                <th scope="col">Lead time</th>
                <th scope="col">Unit cost</th>
              </tr>
            </thead>
            <tbody>
              {dataset.medicines.map((m) => (
                <tr key={m.id}>
                  <td className="t-code">{m.id}</td>
                  <th scope="row" className="font-normal">
                    {m.name} <span className="text-muted">{m.strength}</span>
                  </th>
                  <td>{m.ven === "V" ? "Vital" : m.ven === "E" ? "Essential" : "Non-essential"}</td>
                  <td>{m.coldChain ? "Yes, 2–8 °C" : "No"}</td>
                  <td className="t-code">{m.leadTimeDays} d</td>
                  <td className="t-code">₹{m.unitCostInr}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-base">
          Facility IDs:{" "}
          {dataset.facilities.map((f) => (
            <span key={f.id} className="mr-3 inline-block">
              <code className="t-code">{f.id}</code> {f.name}
            </span>
          ))}
        </p>
      </Section>
    </>
  );
}
